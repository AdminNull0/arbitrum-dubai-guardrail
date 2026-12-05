const { expect } = require("chai");
const { ethers } = require("hardhat");

async function expectCustomError(txPromise, contract, errorName) {
  let failed = false;
  try {
    const tx = await txPromise;
    if (tx && typeof tx.wait === "function") {
      await tx.wait();
    }
  } catch (err) {
    failed = true;
    const raw = err?.data || err?.error?.data?.data || err?.info?.error?.data;
    if (raw && typeof raw === "string" && raw.startsWith("0x")) {
      const parsed = contract.interface.parseError(raw);
      if (parsed?.name === "Error") {
        expect(String(parsed.args?.[0] ?? "")).to.include(errorName);
        return;
      }
      if (parsed) {
        expect(parsed.name).to.equal(errorName);
        return;
      }
    }
    expect(String(err.message)).to.include(errorName);
  }
  expect(failed, `Expected revert with ${errorName}`).to.equal(true);
}

describe("GuardVault End-to-End Suite (6-decimal tUSD8)", function () {
  async function deployFixture() {
    const [payer, vendor, attacker, agent] = await ethers.getSigners();
    const GuardUSD = await ethers.getContractFactory("GuardUSD");
    const gusd = await GuardUSD.deploy();
    await gusd.waitForDeployment();

    const Vault = await ethers.getContractFactory("GuardVault");
    const vault = await Vault.deploy(await gusd.getAddress());
    await vault.waitForDeployment();

    const u = (n) => ethers.parseUnits(String(n), 18);
    await gusd.mint(payer.address, u(5000));
    return { gusd, vault, payer, vendor, attacker, agent, u };
  }

  it("enforces Confirmation of Payee (CoP) case-insensitive handle binding & blocks address spoofing", async function () {
    const { gusd, vault, payer, vendor, attacker, u } = await deployFixture();

    const metaHash = ethers.keccak256(ethers.toUtf8Bytes("Acme Cloud Ltd | KYB #42"));
    await vault.connect(vendor).registerPayee("Acme.Aevum", metaHash);

    const [matchedGood, regGood, addrGood] = await vault.verifyPayee("acme.aevum", vendor.address);
    expect(matchedGood).to.equal(true);
    expect(regGood).to.equal(true);
    expect(addrGood).to.equal(vendor.address);

    await gusd.connect(payer).approve(await vault.getAddress(), u(200));

    // Spoofed/mistyped address must revert with PayeeVerificationMismatch
    await expectCustomError(
      vault.connect(payer).createGuardedPayment("acme.aevum", attacker.address, u(100), 60, "INV-01"),
      vault,
      "PayeeVerificationMismatch"
    );

    // Unregistered handle must revert
    await expectCustomError(
      vault.connect(payer).createGuardedPayment("ghost.aevum", vendor.address, u(100), 60, "INV-02"),
      vault,
      "UnverifiedPayeeHandle"
    );
  });

  it("locks tUSD8 in cancellable escrow, blocks premature settlePayment, and settles cleanly after cancelWindow", async function () {
    const { gusd, vault, payer, vendor, u } = await deployFixture();
    await vault.connect(vendor).registerPayee("cloud.aevum", ethers.ZeroHash);

    await gusd.connect(payer).approve(await vault.getAddress(), u(250));
    await vault.connect(payer).createGuardedPayment("cloud.aevum", vendor.address, u(250), 120, "INV-100");

    expect(await gusd.balanceOf(vendor.address)).to.equal(0n);

    // Premature settlement blocked
    await expectCustomError(vault.connect(vendor).settlePayment(1), vault, "SettlementLockedUntil");

    // Advance chain time past 120s cancel window
    await ethers.provider.send("evm_increaseTime", [125]);
    await ethers.provider.send("evm_mine", []);

    await vault.connect(vendor).settlePayment(1);
    expect(await gusd.balanceOf(vendor.address)).to.equal(u(250));

    const stats = await vault.getProtocolStats();
    expect(stats.totalSettledCount).to.equal(1n);
    expect(stats.totalSettledVolume).to.equal(u(250));
  });

  it("recovers 100% of escrowed tUSD8 via 1-click cancelPayment inside window and blocks attacker/expired cancels", async function () {
    const { gusd, vault, payer, vendor, attacker, u } = await deployFixture();
    await vault.connect(vendor).registerPayee("studio.aevum", ethers.ZeroHash);

    const startBal = await gusd.balanceOf(payer.address);
    await gusd.connect(payer).approve(await vault.getAddress(), u(300));
    await vault.connect(payer).createGuardedPayment("studio.aevum", vendor.address, u(300), 90, "INV-202");

    // Attacker cannot cancel someone else's payment
    await expectCustomError(vault.connect(attacker).cancelPayment(1), vault, "UnauthorizedCaller");

    // Payer cancels mid-window and gets full 300 tUSD8 back
    await vault.connect(payer).cancelPayment(1);
    expect(await gusd.balanceOf(payer.address)).to.equal(startBal);

    const stats = await vault.getProtocolStats();
    expect(stats.totalCancelledCount).to.equal(1n);
    expect(stats.totalProtectedVolume).to.equal(u(300));

    // Create #2 and expire window -> cancel must revert with CancelWindowExpired
    await gusd.connect(payer).approve(await vault.getAddress(), u(50));
    await vault.connect(payer).createGuardedPayment("studio.aevum", vendor.address, u(50), 30, "INV-203");
    await ethers.provider.send("evm_increaseTime", [45]);
    await ethers.provider.send("evm_mine", []);
    await expectCustomError(vault.connect(payer).cancelPayment(2), vault, "CancelWindowExpired");
  });

  it("enforces AI agent per-tx cap, rolling 24h daily cap, instant kill-switch, and human cancellation of agent escrow", async function () {
    const { gusd, vault, payer, vendor, agent, u } = await deployFixture();
    await vault.connect(vendor).registerPayee("api.aevum", ethers.ZeroHash);

    // Treasury funds 500 tUSD8
    await gusd.connect(payer).approve(await vault.getAddress(), u(500));
    await vault.connect(payer).depositTreasury(u(500));

    // Scope AI agent: max 50 tUSD8/tx, 80 tUSD8/day, 180s human review cancel window, CoP mandatory
    await vault.connect(payer).configureAgentPolicy(
      agent.address,
      "erc8004:aevum:procurement-bot-1",
      u(50),
      u(80),
      180,
      true,
      true
    );

    // Over per-tx limit fails deterministically
    await expectCustomError(
      vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(60), "AI-JOB-1"),
      vault,
      "ExceedsAgentTxCap"
    );

    // First valid 50 tUSD8 agent payment succeeds into cancellable escrow
    await vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(50), "AI-JOB-2");
    expect(await vault.treasuryBalances(payer.address)).to.equal(u(450));

    // Human owner can still cancel an agent-initiated payment mid-window!
    await vault.connect(payer).cancelPayment(1);
    expect(await gusd.balanceOf(payer.address)).to.equal(u(4550)); // 4500 wallet + 50 refunded

    // Second payment of 40 tUSD8 exceeds remaining daily allowance (50 + 40 > 80)
    await expectCustomError(
      vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(40), "AI-JOB-3"),
      vault,
      "ExceedsAgentDailyCap"
    );

    // 30 tUSD8 fits inside remaining daily allowance (50 + 30 == 80)
    await vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(30), "AI-JOB-4");

    // Advance 1 day -> daily window resets!
    await ethers.provider.send("evm_increaseTime", [86405]);
    await ethers.provider.send("evm_mine", []);
    await vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(45), "AI-JOB-5");

    // Instant revoke kill-switch blocks further agent spends
    await vault.connect(payer).revokeAgent(agent.address);
    await expectCustomError(
      vault.connect(agent).agentPay(payer.address, "api.aevum", vendor.address, u(10), "AI-JOB-6"),
      vault,
      "AgentRevoked"
    );
  });

  it("supports EIP-3009 transferWithAuthorization guarded escrow and rejects nonce replay", async function () {
    const { gusd, vault, payer, vendor, u } = await deployFixture();
    await vault.connect(vendor).registerPayee("eip3009.aevum", ethers.ZeroHash);

    const net = await ethers.provider.getNetwork();
    const block = await ethers.provider.getBlock("latest");
    const validAfter = 0;
    const validBefore = block.timestamp + 3600;
    const nonce = ethers.keccak256(ethers.toUtf8Bytes("auth-nonce-1"));
    const vaultAddr = await vault.getAddress();
    const gusdAddr = await gusd.getAddress();

    const sig = await payer.signTypedData(
      { name: "Guard USD", version: "1", chainId: net.chainId, verifyingContract: gusdAddr },
      {
        TransferWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
        ],
      },
      {
        from: payer.address,
        to: vaultAddr,
        value: u(125),
        validAfter,
        validBefore,
        nonce,
      }
    );
    const { v, r, s } = ethers.Signature.from(sig);

    await vault.connect(payer).createGuardedPaymentWithAuth(
      "eip3009.aevum",
      vendor.address,
      u(125),
      60,
      "INV-3009",
      { validAfter, validBefore, nonce, v, r, s }
    );

    const p = await vault.getPayment(1);
    expect(p.amount).to.equal(u(125));
    expect(p.payer).to.equal(payer.address);

    // Replay of the same nonce must revert
    await expectCustomError(
      vault.connect(payer).createGuardedPaymentWithAuth(
        "eip3009.aevum",
        vendor.address,
        u(125),
        60,
        "INV-3009-REPLAY",
        { validAfter, validBefore, nonce, v, r, s }
      ),
      vault,
      "AUTH_ALREADY_USED"
    );
  });

  it("enforces bounded pagination cap (<= 50) in getRecentPayments", async function () {
    const { vault } = await deployFixture();
    await expectCustomError(vault.getRecentPayments(0), vault, "InvalidQueryLimit");
    await expectCustomError(vault.getRecentPayments(51), vault, "InvalidQueryLimit");
    const empty = await vault.getRecentPayments(10);
    expect(empty.length).to.equal(0);
  });
});
