// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { IGUSD } from "./interfaces/IGUSD.sol";

/**
 * @title GuardVault
 * @notice Fail-closed gUSD payment guard on Arbitrum Sepolia (Chain ID 421614):
 *         1. On-chain Confirmation of Payee (CoP) handle registry.
 *         2. Time-locked cancellable gUSD escrow (human + EIP-3009 paths).
 *         3. Scoped AI agent authorization cards with per-tx + rolling 24h daily spend caps & kill switch.
 */
contract GuardVault {
    error ReentrancyBlocked();
    error InvalidAddress();
    error InvalidHandle();
    error InvalidAmount();
    error InvalidCancelWindow(uint64 provided);
    error InvalidPolicyParams();
    error InvalidQueryLimit(uint256 limit);
    error TokenTransferFailed();
    error HandleOwnedByOther(address currentOwner);
    error UnauthorizedCaller(address caller);
    error UnverifiedPayeeHandle(string handle);
    error PayeeVerificationMismatch(address registeredPayee, address expectedPayee);
    error PaymentNotFound(uint64 paymentId);
    error PaymentNotPending(uint64 paymentId, uint8 status);
    error CancelWindowExpired(uint64 cancelUntil, uint64 currentTimestamp);
    error SettlementLockedUntil(uint64 cancelUntil, uint64 currentTimestamp);
    error AgentRevoked(address treasury, address agent);
    error ExceedsAgentTxCap(uint256 requested, uint256 maxPerTx);
    error ExceedsAgentDailyCap(uint256 requested, uint256 remainingDaily);
    error InsufficientTreasuryBalance(uint256 requested, uint256 available);

    uint8 public constant STATUS_PENDING = 0;
    uint8 public constant STATUS_SETTLED = 1;
    uint8 public constant STATUS_CANCELLED = 2;

    uint64 public constant MAX_CANCEL_WINDOW = 7 days;
    uint256 public constant MAX_QUERY_LIMIT = 50;

    struct PayeeRecord {
        address payout;
        bytes32 metadataHash;
        uint64 updatedAt;
        bool active;
        string handle;
    }

    struct GuardedPayment {
        uint64 id;
        address payer;
        address recipient;
        bytes32 handleHash;
        string handle;
        uint256 amount;
        uint64 createdAt;
        uint64 cancelUntil;
        uint8 status;
        bool initiatedByAgent;
        address agent;
        string invoiceRef;
    }

    struct AgentPolicy {
        address treasury;
        address agent;
        string agentDid;
        uint256 maxPerTx;
        uint256 dailyLimit;
        uint256 spentInWindow;
        uint64 windowDay;
        uint64 defaultCancelWindow;
        bool requireCoP;
        bool active;
    }

    struct ProtocolStats {
        uint64 totalPayments;
        uint64 totalSettledCount;
        uint64 totalCancelledCount;
        uint64 totalAgentPayments;
        uint64 registeredPayeeCount;
        uint256 totalSettledVolume;
        uint256 totalProtectedVolume;
    }

    struct Eip3009Auth {
        uint256 validAfter;
        uint256 validBefore;
        bytes32 nonce;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    struct EscrowInput {
        address payer;
        address recipient;
        bytes32 handleHash;
        string handle;
        uint256 amount;
        uint64 cancelWindowSeconds;
        bool initiatedByAgent;
        address agent;
        string invoiceRef;
    }

    IGUSD public immutable gusd;
    uint8 public immutable tokenDecimals;

    uint256 private _locked = 1;

    uint64 public totalPayments;
    uint64 public totalSettledCount;
    uint64 public totalCancelledCount;
    uint64 public totalAgentPayments;
    uint64 public registeredPayeeCount;
    uint256 public totalSettledVolume;
    uint256 public totalProtectedVolume;

    mapping(bytes32 => PayeeRecord) private _payees;
    mapping(uint64 => GuardedPayment) private _payments;
    mapping(address => uint256) public treasuryBalances;
    mapping(address => mapping(address => AgentPolicy)) private _agentPolicies;

    event PayeeRegistered(
        bytes32 indexed handleHash,
        string handle,
        address indexed payout,
        bytes32 metadataHash
    );
    event PayeeDeactivated(bytes32 indexed handleHash, address indexed payout);

    event TreasuryDeposited(address indexed treasury, uint256 amount, uint256 newBalance);
    event TreasuryWithdrawn(address indexed treasury, uint256 amount, uint256 newBalance);

    event AgentPolicyConfigured(
        address indexed treasury,
        address indexed agent,
        string agentDid,
        uint256 maxPerTx,
        uint256 dailyLimit,
        uint64 defaultCancelWindow,
        bool requireCoP,
        bool active
    );
    event AgentRevokedEvent(address indexed treasury, address indexed agent);

    event PaymentEscrowed(
        uint64 indexed paymentId,
        address indexed payer,
        address indexed recipient,
        string handle,
        uint256 amount,
        uint64 cancelUntil,
        bool initiatedByAgent,
        address agent,
        string invoiceRef
    );
    event PaymentSettled(uint64 indexed paymentId, address indexed recipient, uint256 amount);
    event PaymentCancelled(uint64 indexed paymentId, address indexed payer, uint256 amount);

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrancyBlocked();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address gusd_) {
        if (gusd_ == address(0)) revert InvalidAddress();
        gusd = IGUSD(gusd_);
        tokenDecimals = IGUSD(gusd_).decimals();
    }

    // -------------------------------------------------------------------------
    // Confirmation of Payee (CoP) Registry
    // -------------------------------------------------------------------------

    function registerPayee(string calldata handle, bytes32 metadataHash) external {
        bytes32 h = _normalizeAndHash(handle);
        PayeeRecord storage existing = _payees[h];
        if (existing.payout != address(0) && existing.payout != msg.sender && existing.active) {
            revert HandleOwnedByOther(existing.payout);
        }
        bool isNew = existing.payout == address(0);
        existing.payout = msg.sender;
        existing.metadataHash = metadataHash;
        existing.updatedAt = uint64(block.timestamp);
        existing.active = true;
        existing.handle = handle;
        if (isNew) {
            registeredPayeeCount += 1;
        }
        emit PayeeRegistered(h, handle, msg.sender, metadataHash);
    }

    function deactivatePayee(string calldata handle) external {
        bytes32 h = _normalizeAndHash(handle);
        PayeeRecord storage rec = _payees[h];
        if (rec.payout != msg.sender) revert UnauthorizedCaller(msg.sender);
        rec.active = false;
        rec.updatedAt = uint64(block.timestamp);
        emit PayeeDeactivated(h, msg.sender);
    }

    function verifyPayee(
        string calldata handle,
        address expectedPayee
    ) public view returns (bool matched, bool registered, address registeredAddress) {
        bytes32 h = _normalizeAndHash(handle);
        PayeeRecord storage rec = _payees[h];
        registered = rec.active;
        registeredAddress = rec.payout;
        matched = rec.active && rec.payout == expectedPayee;
    }

    function getPayeeByHandle(string calldata handle) external view returns (PayeeRecord memory) {
        return _payees[_normalizeAndHash(handle)];
    }

    // -------------------------------------------------------------------------
    // Human Time-Locked Cancellable Escrow
    // -------------------------------------------------------------------------

    function createGuardedPayment(
        string calldata handle,
        address expectedPayee,
        uint256 amount,
        uint64 cancelWindowSeconds,
        string calldata invoiceRef
    ) external nonReentrant returns (uint64 paymentId) {
        if (expectedPayee == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (cancelWindowSeconds > MAX_CANCEL_WINDOW) revert InvalidCancelWindow(cancelWindowSeconds);

        bytes32 handleHash = _assertCoP(handle, expectedPayee, true);
        _safePull(msg.sender, amount);

        paymentId = _recordEscrow(
            EscrowInput({
                payer: msg.sender,
                recipient: expectedPayee,
                handleHash: handleHash,
                handle: handle,
                amount: amount,
                cancelWindowSeconds: cancelWindowSeconds,
                initiatedByAgent: false,
                agent: address(0),
                invoiceRef: invoiceRef
            })
        );
    }

    function createGuardedPaymentWithAuth(
        string calldata handle,
        address expectedPayee,
        uint256 amount,
        uint64 cancelWindowSeconds,
        string calldata invoiceRef,
        Eip3009Auth calldata auth
    ) external nonReentrant returns (uint64 paymentId) {
        if (expectedPayee == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (cancelWindowSeconds > MAX_CANCEL_WINDOW) revert InvalidCancelWindow(cancelWindowSeconds);

        bytes32 handleHash = _assertCoP(handle, expectedPayee, true);

        uint256 beforeBal = gusd.balanceOf(address(this));
        gusd.transferWithAuthorization(
            msg.sender,
            address(this),
            amount,
            auth.validAfter,
            auth.validBefore,
            auth.nonce,
            auth.v,
            auth.r,
            auth.s
        );
        uint256 afterBal = gusd.balanceOf(address(this));
        if (afterBal < beforeBal + amount) revert TokenTransferFailed();

        paymentId = _recordEscrow(
            EscrowInput({
                payer: msg.sender,
                recipient: expectedPayee,
                handleHash: handleHash,
                handle: handle,
                amount: amount,
                cancelWindowSeconds: cancelWindowSeconds,
                initiatedByAgent: false,
                agent: address(0),
                invoiceRef: invoiceRef
            })
        );
    }

    function cancelPayment(uint64 paymentId) external nonReentrant {
        GuardedPayment storage p = _payments[paymentId];
        if (p.id == 0) revert PaymentNotFound(paymentId);
        if (p.status != STATUS_PENDING) revert PaymentNotPending(paymentId, p.status);
        if (msg.sender != p.payer) revert UnauthorizedCaller(msg.sender);
        if (block.timestamp > p.cancelUntil) {
            revert CancelWindowExpired(p.cancelUntil, uint64(block.timestamp));
        }

        p.status = STATUS_CANCELLED;
        totalCancelledCount += 1;
        totalProtectedVolume += p.amount;

        _safePush(p.payer, p.amount);
        emit PaymentCancelled(paymentId, p.payer, p.amount);
    }

    function releaseNow(uint64 paymentId) external nonReentrant {
        GuardedPayment storage p = _payments[paymentId];
        if (p.id == 0) revert PaymentNotFound(paymentId);
        if (p.status != STATUS_PENDING) revert PaymentNotPending(paymentId, p.status);
        if (msg.sender != p.payer) revert UnauthorizedCaller(msg.sender);

        _finalizeSettle(paymentId, p);
    }

    function settlePayment(uint64 paymentId) external nonReentrant {
        GuardedPayment storage p = _payments[paymentId];
        if (p.id == 0) revert PaymentNotFound(paymentId);
        if (p.status != STATUS_PENDING) revert PaymentNotPending(paymentId, p.status);
        if (block.timestamp <= p.cancelUntil) {
            revert SettlementLockedUntil(p.cancelUntil, uint64(block.timestamp));
        }

        _finalizeSettle(paymentId, p);
    }

    // -------------------------------------------------------------------------
    // Treasury & Scoped AI Agent Authorization Cards
    // -------------------------------------------------------------------------

    function depositTreasury(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        _safePull(msg.sender, amount);
        treasuryBalances[msg.sender] += amount;
        emit TreasuryDeposited(msg.sender, amount, treasuryBalances[msg.sender]);
    }

    function withdrawTreasury(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        uint256 avail = treasuryBalances[msg.sender];
        if (amount > avail) revert InsufficientTreasuryBalance(amount, avail);
        treasuryBalances[msg.sender] = avail - amount;
        _safePush(msg.sender, amount);
        emit TreasuryWithdrawn(msg.sender, amount, treasuryBalances[msg.sender]);
    }

    function configureAgentPolicy(
        address agent,
        string calldata agentDid,
        uint256 maxPerTx,
        uint256 dailyLimit,
        uint64 defaultCancelWindow,
        bool requireCoP,
        bool active
    ) external {
        if (agent == address(0)) revert InvalidAddress();
        if (maxPerTx == 0 || dailyLimit < maxPerTx || defaultCancelWindow > MAX_CANCEL_WINDOW) {
            revert InvalidPolicyParams();
        }
        AgentPolicy storage pol = _agentPolicies[msg.sender][agent];
        uint64 dayNow = uint64(block.timestamp / 1 days);
        if (pol.windowDay != dayNow) {
            pol.windowDay = dayNow;
            pol.spentInWindow = 0;
        }
        pol.treasury = msg.sender;
        pol.agent = agent;
        pol.agentDid = agentDid;
        pol.maxPerTx = maxPerTx;
        pol.dailyLimit = dailyLimit;
        pol.defaultCancelWindow = defaultCancelWindow;
        pol.requireCoP = requireCoP;
        pol.active = active;

        emit AgentPolicyConfigured(
            msg.sender,
            agent,
            agentDid,
            maxPerTx,
            dailyLimit,
            defaultCancelWindow,
            requireCoP,
            active
        );
    }

    function revokeAgent(address agent) external {
        if (agent == address(0)) revert InvalidAddress();
        _agentPolicies[msg.sender][agent].active = false;
        emit AgentRevokedEvent(msg.sender, agent);
    }

    function agentPay(
        address treasury,
        string calldata handle,
        address expectedPayee,
        uint256 amount,
        string calldata invoiceRef
    ) external nonReentrant returns (uint64 paymentId) {
        if (treasury == address(0) || expectedPayee == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();

        AgentPolicy storage pol = _agentPolicies[treasury][msg.sender];
        if (!pol.active) revert AgentRevoked(treasury, msg.sender);
        if (amount > pol.maxPerTx) revert ExceedsAgentTxCap(amount, pol.maxPerTx);

        uint64 dayNow = uint64(block.timestamp / 1 days);
        if (dayNow > pol.windowDay) {
            pol.windowDay = dayNow;
            pol.spentInWindow = 0;
        }
        uint256 remainingDaily = pol.dailyLimit - pol.spentInWindow;
        if (amount > remainingDaily) revert ExceedsAgentDailyCap(amount, remainingDaily);

        uint256 avail = treasuryBalances[treasury];
        if (amount > avail) revert InsufficientTreasuryBalance(amount, avail);

        bytes32 handleHash = _assertCoP(handle, expectedPayee, pol.requireCoP);

        pol.spentInWindow += amount;
        treasuryBalances[treasury] = avail - amount;
        totalAgentPayments += 1;

        paymentId = _recordEscrow(
            EscrowInput({
                payer: treasury,
                recipient: expectedPayee,
                handleHash: handleHash,
                handle: handle,
                amount: amount,
                cancelWindowSeconds: pol.defaultCancelWindow,
                initiatedByAgent: true,
                agent: msg.sender,
                invoiceRef: invoiceRef
            })
        );
    }

    // -------------------------------------------------------------------------
    // Bounded Read Views
    // -------------------------------------------------------------------------

    function getAgentPolicy(address treasury, address agent) external view returns (AgentPolicy memory) {
        return _agentPolicies[treasury][agent];
    }

    function getPayment(uint64 paymentId) external view returns (GuardedPayment memory) {
        return _payments[paymentId];
    }

    function getRecentPayments(uint256 limit) external view returns (GuardedPayment[] memory items) {
        if (limit == 0 || limit > MAX_QUERY_LIMIT) revert InvalidQueryLimit(limit);
        uint256 total = uint256(totalPayments);
        uint256 count = limit < total ? limit : total;
        items = new GuardedPayment[](count);
        for (uint256 i = 0; i < count; i++) {
            items[i] = _payments[uint64(total - i)];
        }
    }

    function getProtocolStats() external view returns (ProtocolStats memory) {
        return ProtocolStats({
            totalPayments: totalPayments,
            totalSettledCount: totalSettledCount,
            totalCancelledCount: totalCancelledCount,
            totalAgentPayments: totalAgentPayments,
            registeredPayeeCount: registeredPayeeCount,
            totalSettledVolume: totalSettledVolume,
            totalProtectedVolume: totalProtectedVolume
        });
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _finalizeSettle(uint64 paymentId, GuardedPayment storage p) internal {
        p.status = STATUS_SETTLED;
        totalSettledCount += 1;
        totalSettledVolume += p.amount;
        _safePush(p.recipient, p.amount);
        emit PaymentSettled(paymentId, p.recipient, p.amount);
    }

    function _recordEscrow(EscrowInput memory inp) internal returns (uint64 paymentId) {
        totalPayments += 1;
        paymentId = totalPayments;
        uint64 cancelUntil = uint64(block.timestamp) + inp.cancelWindowSeconds;

        _payments[paymentId] = GuardedPayment({
            id: paymentId,
            payer: inp.payer,
            recipient: inp.recipient,
            handleHash: inp.handleHash,
            handle: inp.handle,
            amount: inp.amount,
            createdAt: uint64(block.timestamp),
            cancelUntil: cancelUntil,
            status: STATUS_PENDING,
            initiatedByAgent: inp.initiatedByAgent,
            agent: inp.agent,
            invoiceRef: inp.invoiceRef
        });

        emit PaymentEscrowed(
            paymentId,
            inp.payer,
            inp.recipient,
            inp.handle,
            inp.amount,
            cancelUntil,
            inp.initiatedByAgent,
            inp.agent,
            inp.invoiceRef
        );
    }

    function _assertCoP(
        string calldata handle,
        address expectedPayee,
        bool strictRequired
    ) internal view returns (bytes32 handleHash) {
        handleHash = _normalizeAndHash(handle);
        PayeeRecord storage rec = _payees[handleHash];
        if (rec.active) {
            if (rec.payout != expectedPayee) {
                revert PayeeVerificationMismatch(rec.payout, expectedPayee);
            }
        } else if (strictRequired) {
            revert UnverifiedPayeeHandle(handle);
        }
    }

    function _normalizeAndHash(string calldata handle) internal pure returns (bytes32) {
        bytes calldata raw = bytes(handle);
        uint256 len = raw.length;
        if (len < 3 || len > 48) revert InvalidHandle();
        bytes memory lowered = new bytes(len);
        for (uint256 i = 0; i < len; i++) {
            bytes1 c = raw[i];
            if (c >= 0x41 && c <= 0x5A) {
                lowered[i] = bytes1(uint8(c) + 32);
            } else {
                lowered[i] = c;
            }
        }
        return keccak256(lowered);
    }

    function _safePull(address from, uint256 amount) internal {
        bool ok = gusd.transferFrom(from, address(this), amount);
        if (!ok) revert TokenTransferFailed();
    }

    function _safePush(address to, uint256 amount) internal {
        bool ok = gusd.transfer(to, amount);
        if (!ok) revert TokenTransferFailed();
    }
}
