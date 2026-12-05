import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Command,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  Lock,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  keccak256,
  parseUnits,
  toHex,
  type Address,
  type EIP1193Provider,
} from "viem";
import { BrandMark } from "./components/BrandMark";
import { CommandPalette, type PaletteAction } from "./components/CommandPalette";
import { ProofWalkthrough } from "./components/ProofWalkthrough";
import {
  ARBITRUM_SEPOLIA,
  ERC20_ABI,
  VAULT_ABI,
  fetchTelemetry,
  formatToken,
  isValidAddress,
  paymentStatusLabel,
  shortAddress,
  type LiveTelemetry,
} from "./lib/guard";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

type View = "overview" | "console" | "agents" | "ledger";

const NAV: { id: View; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", hint: "Posture & AI pre-flight", icon: LayoutDashboard },
  { id: "console", label: "Guard Console", hint: "Confirmation of Payee + escrow", icon: ShieldCheck },
  { id: "agents", label: "Agent Cards", hint: "Treasury caps & kill-switch", icon: Bot },
  { id: "ledger", label: "Audit Ledger", hint: "On-chain payment records", icon: ListChecks },
];

const DEFAULTS = {
  gusd: "",
  vault: "",
  explorer: ARBITRUM_SEPOLIA.blockExplorers.default.url,
  rpc: ARBITRUM_SEPOLIA.rpcUrls.default.http[0],
  faucet: "https://faucet.quicknode.com/arbitrum/sepolia",
};

interface AiAdvisory {
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  recommendedCancelWindowSec: number;
  rationale: string;
  flags: string[];
  model?: string;
}

function statusTone(status: "PENDING" | "SETTLED" | "CANCELLED"): string {
  if (status === "SETTLED") return "badge badge--ok";
  if (status === "CANCELLED") return "badge badge--warn";
  return "badge badge--accent";
}

export default function App() {
  const [view, setView] = useState<View>("overview");
  const [telemetry, setTelemetry] = useState<LiveTelemetry | null>(null);
  const [loading, setLoading] = useState(true);
  const [walletAddress, setWalletAddress] = useState<Address | null>(null);
  const [txNotice, setTxNotice] = useState<{ kind: "idle" | "pending" | "ok" | "error"; message: string }>({
    kind: "idle",
    message: "",
  });
  const [density, setDensity] = useState<"compact" | "standard">("compact");
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [copHandle, setCopHandle] = useState("vendor.guard");
  const [copAddress, setCopAddress] = useState("");
  const [copMetaNote, setCopMetaNote] = useState("Northwind Trading FZE · KYB verified");
  const [copLookup, setCopLookup] = useState<{
    checked: boolean;
    matched: boolean;
    registered: boolean;
    registeredAddress: string;
  } | null>(null);

  const [escrowHandle, setEscrowHandle] = useState("vendor.guard");
  const [escrowRecipient, setEscrowRecipient] = useState("");
  const [escrowAmount, setEscrowAmount] = useState("5.00");
  const [cancelWindowSec, setCancelWindowSec] = useState("120");
  const [invoiceRef, setInvoiceRef] = useState("INV-2026-101");

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiAdvisory | null>(null);

  const [treasuryAmount, setTreasuryAmount] = useState("25.00");
  const [agentAddr, setAgentAddr] = useState("");
  const [agentDid, setAgentDid] = useState("erc8004:arbitrum:procurement-bot-1");
  const [agentMaxTx, setAgentMaxTx] = useState("10.00");
  const [agentDailyLimit, setAgentDailyLimit] = useState("40.00");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setTelemetry(await fetchTelemetry(walletAddress));
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const manifest = telemetry?.manifest;
  const chain = manifest?.chain;
  const vaultAddr = manifest?.contracts.vault ?? "";
  const hasVault = isValidAddress(vaultAddr);
  const tokenAddr = manifest?.contracts.gusd || DEFAULTS.gusd;
  const dec = manifest?.contracts.gusdDecimals ?? 6;
  const explorer = chain?.explorerUrl ?? DEFAULTS.explorer;
  const rpcUrl = chain?.rpcUrl ?? DEFAULTS.rpc;
  const faucetUrl = chain?.faucetUrl ?? DEFAULTS.faucet;

  async function addArbitrumNetwork() {
    if (!window.ethereum) {
      setTxNotice({ kind: "error", message: "No EIP-1193 wallet detected. Install MetaMask or Rabby." });
      return;
    }
    try {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: `0x${ARBITRUM_SEPOLIA.id.toString(16)}`,
            chainName: ARBITRUM_SEPOLIA.name,
            nativeCurrency: ARBITRUM_SEPOLIA.nativeCurrency,
            rpcUrls: [ARBITRUM_SEPOLIA.rpcUrls.default.http[0]],
            blockExplorerUrls: [ARBITRUM_SEPOLIA.blockExplorers.default.url],
          },
        ],
      });
      setTxNotice({ kind: "ok", message: "Arbitrum Sepolia added to wallet." });
    } catch (err) {
      setTxNotice({ kind: "error", message: err instanceof Error ? err.message : "Failed to add network." });
    }
  }

  async function connectWallet() {
    if (!window.ethereum) {
      setTxNotice({ kind: "error", message: "No EIP-1193 wallet detected. Install MetaMask or Rabby." });
      return;
    }
    try {
      const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as Address[];
      if (accounts[0]) {
        setWalletAddress(accounts[0]);
        setTxNotice({ kind: "ok", message: `Connected ${shortAddress(accounts[0])}` });
      }
    } catch (err) {
      setTxNotice({ kind: "error", message: err instanceof Error ? err.message : "Wallet connection rejected." });
    }
  }

  async function runWalletTx(action: () => Promise<`0x${string}`>, label: string) {
    if (!window.ethereum || !walletAddress) {
      setTxNotice({ kind: "error", message: "Connect an EIP-1193 wallet first." });
      return;
    }
    setTxNotice({ kind: "pending", message: `Submitting ${label}…` });
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: `0x${ARBITRUM_SEPOLIA.id.toString(16)}` }],
      });
      const hash = await action();
      setTxNotice({ kind: "ok", message: `${label} → ${hash}` });
      await refresh();
    } catch (err) {
      setTxNotice({ kind: "error", message: err instanceof Error ? err.message : `${label} failed.` });
    }
  }

  function walletClient() {
    return createWalletClient({
      account: walletAddress!,
      chain: ARBITRUM_SEPOLIA,
      transport: custom(window.ethereum!),
    });
  }

  async function handleVerifyCoP() {
    if (!hasVault || !isValidAddress(copAddress)) {
      setTxNotice({
        kind: "error",
        message: hasVault ? "Enter a valid 0x payee address." : "Deploy GuardVault to Arbitrum Sepolia first.",
      });
      return;
    }
    try {
      const client = createPublicClient({ chain: ARBITRUM_SEPOLIA, transport: http(rpcUrl) });
      const [matched, registered, registeredAddress] = await client.readContract({
        address: vaultAddr as Address,
        abi: VAULT_ABI,
        functionName: "verifyPayee",
        args: [copHandle.trim(), copAddress as Address],
      });
      setCopLookup({ checked: true, matched, registered, registeredAddress });
    } catch (err) {
      setTxNotice({ kind: "error", message: err instanceof Error ? err.message : "CoP lookup failed." });
    }
  }

  async function handleRegisterPayee() {
    if (!hasVault) return;
    await runWalletTx(
      () =>
        walletClient().writeContract({
          address: vaultAddr as Address,
          abi: VAULT_ABI,
          functionName: "registerPayee",
          args: [copHandle.trim(), keccak256(toHex(copMetaNote.trim()))],
        }),
      `Register “${copHandle.trim()}”`
    );
  }

  async function handleCreateEscrow() {
    if (!hasVault || !isValidAddress(escrowRecipient) || !isValidAddress(tokenAddr)) {
      setTxNotice({ kind: "error", message: "Enter a valid recipient and ensure the vault is deployed." });
      return;
    }
    const amt = parseUnits(escrowAmount || "0", dec);
    const win = BigInt(cancelWindowSec || "120");
    await runWalletTx(async () => {
      const client = walletClient();
      await client.writeContract({
        address: tokenAddr as Address,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [vaultAddr as Address, amt],
      });
      return client.writeContract({
        address: vaultAddr as Address,
        abi: VAULT_ABI,
        functionName: "createGuardedPayment",
        args: [escrowHandle.trim(), escrowRecipient as Address, amt, win, invoiceRef.trim()],
      });
    }, `Escrow ${escrowAmount} gUSD`);
  }

  async function handlePaymentAction(kind: "cancel" | "release" | "settle", id: bigint) {
    if (!hasVault) return;
    await runWalletTx(
      () => {
        const fn = kind === "cancel" ? "cancelPayment" : kind === "release" ? "releaseNow" : "settlePayment";
        return walletClient().writeContract({ address: vaultAddr as Address, abi: VAULT_ABI, functionName: fn, args: [id] });
      },
      `${kind} payment #${id.toString()}`
    );
  }

  async function handleDepositTreasury() {
    if (!hasVault || !isValidAddress(tokenAddr)) return;
    const amt = parseUnits(treasuryAmount || "0", dec);
    await runWalletTx(async () => {
      const client = walletClient();
      await client.writeContract({
        address: tokenAddr as Address,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [vaultAddr as Address, amt],
      });
      return client.writeContract({ address: vaultAddr as Address, abi: VAULT_ABI, functionName: "depositTreasury", args: [amt] });
    }, `Deposit ${treasuryAmount} gUSD`);
  }

  async function handleConfigureAgent() {
    if (!hasVault || !isValidAddress(agentAddr)) {
      setTxNotice({ kind: "error", message: "Enter a valid 0x agent signer address." });
      return;
    }
    await runWalletTx(
      () =>
        walletClient().writeContract({
          address: vaultAddr as Address,
          abi: VAULT_ABI,
          functionName: "configureAgentPolicy",
          args: [
            agentAddr as Address,
            agentDid.trim(),
            parseUnits(agentMaxTx || "10", dec),
            parseUnits(agentDailyLimit || "40", dec),
            180n,
            true,
            true,
          ],
        }),
      `Authorize agent ${shortAddress(agentAddr)}`
    );
  }

  async function handleRunAiPreFlight() {
    setAiError(null);
    setAiResult(null);
    const endpoint = import.meta.env.VITE_RISK_API_URL?.trim();
    if (!endpoint) {
      setAiError("Fail-closed: VITE_RISK_API_URL is not configured. On-chain CoP and spend caps stay active.");
      return;
    }
    setAiLoading(true);
    try {
      const res = await fetch(`${endpoint.replace(/\/$/, "")}/api/risk-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: escrowHandle.trim(),
          expectedPayee: isValidAddress(escrowRecipient) ? escrowRecipient : tokenAddr,
          amount: Number(escrowAmount || "1"),
          memo: invoiceRef.trim(),
          senderType: "human",
          copRegistered: Boolean(copLookup?.registered),
          copMatched: Boolean(copLookup?.matched),
        }),
      });
      const json = (await res.json()) as AiAdvisory & { message?: string; error?: string };
      if (!res.ok) {
        setAiError(json.message || json.error || `Risk worker returned HTTP ${res.status}`);
        return;
      }
      setAiResult(json);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed to reach the AI risk worker.");
    } finally {
      setAiLoading(false);
    }
  }

  const paletteActions = useMemo<PaletteAction[]>(
    () => [
      { id: "nav-overview", group: "Go to", label: "Overview", hint: "posture", onSelect: () => setView("overview") },
      { id: "nav-console", group: "Go to", label: "Guard Console", hint: "CoP + escrow", onSelect: () => setView("console") },
      { id: "nav-agents", group: "Go to", label: "Agent Cards", hint: "caps", onSelect: () => setView("agents") },
      { id: "nav-ledger", group: "Go to", label: "Audit Ledger", hint: "payments", onSelect: () => setView("ledger") },
      { id: "add-network", group: "Wallet", label: "Add Arbitrum Sepolia to wallet", hint: "0x66EEE", onSelect: () => void addArbitrumNetwork() },
      { id: "exp-explorer", group: "Explorer", label: "Open Arbiscan Sepolia", hint: "sepolia.arbiscan.io", href: explorer },
      { id: "exp-faucet", group: "Faucet", label: "Open Arbitrum Sepolia faucet", hint: "faucet", href: faucetUrl },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [explorer, faucetUrl]
  );

  const activeNav = NAV.find((n) => n.id === view) ?? NAV[0];
  const stats = telemetry?.stats ?? null;

  return (
    <div className="app-shell">
      {/* ---------------------------------------------------------------- */}
      <aside className="sidebar">
        <BrandMark />

        <nav className="nav" aria-label="Primary">
          <span className="nav-label">Workspace</span>
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                aria-current={view === item.id ? "page" : undefined}
                onClick={() => setView(item.id)}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="panel" style={{ padding: "var(--ui-s3)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--ui-s2)" }}>
              <span className="muted" style={{ fontSize: "var(--ui-fs-2xs)", fontWeight: 600, letterSpacing: "var(--ui-ls-wide)", textTransform: "uppercase" }}>
                Network
              </span>
              <span className={`dot ${telemetry?.rpcOnline ? "dot--ok" : "dot--danger"}`} aria-hidden="true" />
            </div>
            <div style={{ marginTop: "var(--ui-s2)", fontSize: "var(--ui-fs-sm)", fontWeight: 600 }}>Arbitrum Sepolia</div>
            <div className="mono muted" style={{ marginTop: "var(--ui-s1)", fontSize: "var(--ui-fs-2xs)" }}>
              {telemetry?.rpcOnline && telemetry.blockNumber !== null
                ? `block #${telemetry.blockNumber.toString()} · ${telemetry.rttMs ?? 0}ms`
                : "RPC offline"}
            </div>
          </div>
          <a className="btn btn--ghost btn--sm" href={explorer} target="_blank" rel="noopener noreferrer" style={{ justifyContent: "flex-start" }}>
            <ExternalLink aria-hidden="true" /> Arbiscan
          </a>
        </div>
      </aside>

      {/* ---------------------------------------------------------------- */}
      <div style={{ minInlineSize: 0 }}>
        <header className="topbar">
          <div className="topbar-crumb">
            <span>Guardrail</span>
            <span aria-hidden="true">/</span>
            <strong>{activeNav.label}</strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "var(--ui-s2)" }}>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void addArbitrumNetwork()}>
              <PlusCircle aria-hidden="true" /> Add network
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPaletteOpen(true)}>
              <Command aria-hidden="true" /> ⌘K
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              style={{ inlineSize: "1.875rem", paddingInline: 0 }}
              aria-label="Refresh telemetry"
              onClick={() => void refresh()}
            >
              <RefreshCw className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => void connectWallet()}>
              <Wallet aria-hidden="true" />
              {walletAddress ? shortAddress(walletAddress) : "Connect wallet"}
            </button>
          </div>
        </header>

        <main className="main">
          <div className="main-inner">
            {txNotice.kind !== "idle" ? (
              <div
                role="status"
                aria-live="polite"
                className={`notice ${
                  txNotice.kind === "error" ? "notice--error" : txNotice.kind === "ok" ? "notice--ok" : "notice--info"
                }`}
              >
                <span className="mono" style={{ wordBreak: "break-all" }}>{txNotice.message}</span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setTxNotice({ kind: "idle", message: "" })}
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {!hasVault ? (
              <div className="notice notice--info">
                <span style={{ display: "flex", alignItems: "center", gap: "var(--ui-s2)" }}>
                  <ShieldAlert aria-hidden="true" style={{ inlineSize: "1rem", blockSize: "1rem", color: "var(--ui-text-3)" }} />
                  <span>
                    Vault not deployed on Arbitrum Sepolia yet — the console will come alive the moment the deployer script lands.
                  </span>
                </span>
                <a className="btn btn--outline btn--sm" href={faucetUrl} target="_blank" rel="noopener noreferrer">
                  Get test ETH
                </a>
              </div>
            ) : null}

            {/* ============================================================ */}
            {view === "overview" ? (
              <>
                <section className="page-head">
                  <div>
                    <h1 className="page-title">Programmable payment protection for on-chain treasuries</h1>
                  </div>
                  <span className={hasVault ? "badge badge--ok" : "badge badge--warn"}>
                    {hasVault ? "Vault live" : "Awaiting deploy"}
                  </span>
                </section>

                <section className="grid-kpi" aria-label="Protocol posture">
                  <Kpi label="Registered payees" value={stats ? stats.registeredPayeeCount.toString() : "—"} foot="CoP handles on-chain" />
                  <Kpi label="Settled volume" value={stats ? `${formatToken(stats.totalSettledVolume, dec)}` : "—"} foot="gUSD released" tone="ok" />
                  <Kpi label="Recovered" value={stats ? `${formatToken(stats.totalProtectedVolume, dec)}` : "—"} foot="cancelled before settle" tone="accent" />
                  <Kpi
                    label="Wallet / treasury"
                    value={
                      telemetry?.walletToken !== null && telemetry?.walletToken !== undefined
                        ? `${formatToken(telemetry.walletToken, dec)} / ${formatToken(telemetry.walletTreasury ?? 0n, dec)}`
                        : "—"
                    }
                    foot="gUSD balance / escrow treasury"
                  />
                </section>

                <section className="grid-2">
                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <ShieldAlert aria-hidden="true" /> AI risk pre-flight
                        </h2>
                        <p className="panel-desc">
                          Advisory-only screen before signing. Hard limits still live on-chain — the vault enforces CoP
                          and spend caps even if this service is offline.
                        </p>
                      </div>
                      <button type="button" className="btn btn--sm" disabled={aiLoading} onClick={() => void handleRunAiPreFlight()}>
                        {aiLoading ? "Analyzing…" : "Run screen"}
                      </button>
                    </div>
                    <div className="panel-body">
                      {aiError ? (
                        <div className="notice notice--error" style={{ display: "block" }}>{aiError}</div>
                      ) : aiResult ? (
                        <div className="stack stack--sm">
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--ui-s2)" }}>
                            <span className={`badge ${aiResult.riskLevel === "LOW" ? "badge--ok" : aiResult.riskLevel === "HIGH" ? "badge--danger" : "badge--warn"}`}>
                              <AlertTriangle aria-hidden="true" style={{ inlineSize: "0.75rem", blockSize: "0.75rem" }} /> Risk {aiResult.riskLevel}
                            </span>
                            <span className="muted" style={{ fontSize: "var(--ui-fs-xs)" }}>
                              Suggested window {aiResult.recommendedCancelWindowSec}s
                            </span>
                          </div>
                          <p style={{ color: "var(--ui-text-2)", margin: 0 }}>{aiResult.rationale}</p>
                          {aiResult.model ? <span className="mono muted" style={{ fontSize: "var(--ui-fs-2xs)" }}>{aiResult.model}</span> : null}
                        </div>
                      ) : (
                        <div className="empty">
                          <ShieldCheck aria-hidden="true" />
                          <span>Run the screen after filling the escrow form to inspect live pre-flight signals.</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <ExternalLink aria-hidden="true" /> System
                        </h2>
                        <p className="panel-desc">Live deployment coordinates on Arbitrum Sepolia.</p>
                      </div>
                    </div>
                    <div className="panel-body">
                      <dl className="stack stack--sm" style={{ margin: 0 }}>
                        <Row label="Chain" value={`${chain?.name ?? ARBITRUM_SEPOLIA.name} · ${chain?.chainId ?? 421614}`} />
                        <Row label="Vault" value={hasVault ? shortAddress(vaultAddr) : "pending deploy"} mono link={hasVault ? `${explorer}/address/${vaultAddr}` : undefined} />
                        <Row label="gUSD token" value={isValidAddress(tokenAddr) ? shortAddress(tokenAddr) : "pending"} mono link={isValidAddress(tokenAddr) ? `${explorer}/address/${tokenAddr}` : undefined} />
                        <Row label="RPC" value={rpcUrl.replace(/^https?:\/\//, "")} mono />
                        <Row label="Supply" value={telemetry?.tokenSupply != null ? `${formatToken(telemetry.tokenSupply, dec)} gUSD` : "—"} />
                      </dl>
                      <div style={{ display: "flex", gap: "var(--ui-s2)", marginTop: "var(--ui-s4)" }}>
                        <a className="btn btn--outline btn--sm" href={explorer} target="_blank" rel="noopener noreferrer">
                          <ExternalLink aria-hidden="true" /> Explorer
                        </a>
                        <a className="btn btn--outline btn--sm" href={faucetUrl} target="_blank" rel="noopener noreferrer">
                          Faucet
                        </a>
                      </div>
                    </div>
                  </div>
                </section>

                <ProofWalkthrough manifest={manifest ?? undefined} />
              </>
            ) : null}

            {/* ============================================================ */}
            {view === "console" ? (
              <>
                <section className="page-head">
                  <div>
                    <h1 className="page-title page-title--sm">Guard Console</h1>
                    <p className="page-sub">
                      Bind a verified payee handle, then push funds into a cancellable escrow with a review window.
                    </p>
                  </div>
                </section>

                <section className="grid-2">
                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <span className="badge badge--accent">Step 1</span> Confirmation of Payee
                        </h2>
                        <p className="panel-desc">Bind a human-readable handle to a payout address.</p>
                      </div>
                    </div>
                    <div className="panel-body stack">
                      <label className="field">
                        <span className="field-label">Payee handle</span>
                        <input className="input input--mono" value={copHandle} onChange={(e) => setCopHandle(e.target.value)} />
                      </label>
                      <label className="field">
                        <span className="field-label">Expected payout address</span>
                        <input className="input input--mono" placeholder="0x…" value={copAddress} onChange={(e) => setCopAddress(e.target.value)} />
                      </label>
                      <label className="field">
                        <span className="field-label">KYB / invoice metadata note</span>
                        <input className="input" value={copMetaNote} onChange={(e) => setCopMetaNote(e.target.value)} />
                      </label>

                      {copLookup ? (
                        <div className={`notice ${copLookup.matched ? "notice--ok" : copLookup.registered ? "notice--error" : "notice--info"}`}>
                          <span>
                            {copLookup.matched
                              ? `Matched registered payee ${shortAddress(copLookup.registeredAddress)}`
                              : copLookup.registered
                              ? `Mismatch — handle belongs to ${shortAddress(copLookup.registeredAddress)}`
                              : "Handle not registered yet."}
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <div className="panel-foot">
                      <button type="button" className="btn btn--outline" style={{ flex: 1 }} disabled={!hasVault} onClick={() => void handleVerifyCoP()}>
                        Verify handle
                      </button>
                      <button type="button" className="btn btn--primary" style={{ flex: 1 }} disabled={!hasVault || !walletAddress} onClick={() => void handleRegisterPayee()}>
                        Register self
                      </button>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <span className="badge badge--accent">Step 2</span> Cancellable escrow
                        </h2>
                        <p className="panel-desc">Funds stay recoverable until the review window elapses.</p>
                      </div>
                    </div>
                    <div className="panel-body stack">
                      <label className="field">
                        <span className="field-label">Verified handle</span>
                        <input className="input input--mono" value={escrowHandle} onChange={(e) => setEscrowHandle(e.target.value)} />
                      </label>
                      <label className="field">
                        <span className="field-label">Recipient address</span>
                        <input className="input input--mono" placeholder="0x…" value={escrowRecipient} onChange={(e) => setEscrowRecipient(e.target.value)} />
                      </label>
                      <div className="grid-2" style={{ gridTemplateColumns: "1fr 1fr", gap: "var(--ui-s3)" }}>
                        <label className="field">
                          <span className="field-label">Amount (gUSD)</span>
                          <input type="number" min="0.01" step="0.5" className="input" value={escrowAmount} onChange={(e) => setEscrowAmount(e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">Cancel window (s)</span>
                          <input type="number" min="0" max="604800" className="input" value={cancelWindowSec} onChange={(e) => setCancelWindowSec(e.target.value)} />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">Invoice reference</span>
                        <input className="input input--mono" value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} />
                      </label>
                    </div>
                    <div className="panel-foot">
                      <button type="button" className="btn btn--ghost" onClick={() => void handleRunAiPreFlight()} disabled={aiLoading}>
                        <ShieldAlert aria-hidden="true" /> Screen
                      </button>
                      <button type="button" className="btn btn--primary" style={{ flex: 1 }} disabled={!hasVault || !walletAddress} onClick={() => void handleCreateEscrow()}>
                        <Undo2 aria-hidden="true" /> Approve &amp; escrow
                      </button>
                    </div>
                  </div>
                </section>
              </>
            ) : null}

            {/* ============================================================ */}
            {view === "agents" ? (
              <>
                <section className="page-head">
                  <div>
                    <h1 className="page-title page-title--sm">Agent Cards</h1>
                    <p className="page-sub">
                      Give an autonomous agent a bounded budget: per-transaction and rolling daily caps, a default
                      cancel window, and a one-call kill-switch.
                    </p>
                  </div>
                </section>

                <section className="grid-2">
                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <Lock aria-hidden="true" /> Fund treasury
                        </h2>
                        <p className="panel-desc">Deposit gUSD the agent is allowed to spend under policy.</p>
                      </div>
                    </div>
                    <div className="panel-body stack">
                      <label className="field">
                        <span className="field-label">Deposit amount (gUSD)</span>
                        <input type="number" min="0.1" step="1" className="input" value={treasuryAmount} onChange={(e) => setTreasuryAmount(e.target.value)} />
                      </label>
                      <div className="kpi">
                        <span className="kpi-label">Current treasury (you)</span>
                        <div className="kpi-value">
                          {telemetry?.walletTreasury != null ? `${formatToken(telemetry.walletTreasury, dec)} gUSD` : "—"}
                        </div>
                      </div>
                    </div>
                    <div className="panel-foot">
                      <button type="button" className="btn btn--primary" style={{ flex: 1 }} disabled={!hasVault || !walletAddress} onClick={() => void handleDepositTreasury()}>
                        <PlusCircle aria-hidden="true" /> Deposit
                      </button>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <h2 className="panel-title">
                          <Bot aria-hidden="true" /> Authorize agent
                        </h2>
                        <p className="panel-desc">Scope spend limits and required confirmations for one signer.</p>
                      </div>
                    </div>
                    <div className="panel-body stack">
                      <label className="field">
                        <span className="field-label">Agent signer address</span>
                        <input className="input input--mono" placeholder="0x…" value={agentAddr} onChange={(e) => setAgentAddr(e.target.value)} />
                      </label>
                      <label className="field">
                        <span className="field-label">Agent DID (ERC-8004)</span>
                        <input className="input input--mono" value={agentDid} onChange={(e) => setAgentDid(e.target.value)} />
                      </label>
                      <div className="grid-2" style={{ gridTemplateColumns: "1fr 1fr", gap: "var(--ui-s3)" }}>
                        <label className="field">
                          <span className="field-label">Max / tx (gUSD)</span>
                          <input type="number" min="0.01" className="input" value={agentMaxTx} onChange={(e) => setAgentMaxTx(e.target.value)} />
                        </label>
                        <label className="field">
                          <span className="field-label">Daily cap (gUSD)</span>
                          <input type="number" min="0.01" className="input" value={agentDailyLimit} onChange={(e) => setAgentDailyLimit(e.target.value)} />
                        </label>
                      </div>
                    </div>
                    <div className="panel-foot">
                      <button type="button" className="btn btn--primary" style={{ flex: 1 }} disabled={!hasVault || !walletAddress} onClick={() => void handleConfigureAgent()}>
                        <ArrowRight aria-hidden="true" /> Authorize card
                      </button>
                    </div>
                  </div>
                </section>
              </>
            ) : null}

            {/* ============================================================ */}
            {view === "ledger" ? (
              <>
                <section className="page-head">
                  <div>
                    <h1 className="page-title page-title--sm">Audit Ledger</h1>
                    <p className="page-sub">
                      Direct on-chain state from <span className="mono">GuardVault.getRecentPayments(25)</span> on Arbitrum Sepolia.
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--ui-s2)" }}>
                    <div className="panel" style={{ display: "flex", padding: "0.125rem" }}>
                      <button
                        type="button"
                        className={`btn btn--sm ${density === "compact" ? "" : "btn--ghost"}`}
                        aria-pressed={density === "compact"}
                        onClick={() => setDensity("compact")}
                      >
                        Compact
                      </button>
                      <button
                        type="button"
                        className={`btn btn--sm ${density === "standard" ? "" : "btn--ghost"}`}
                        aria-pressed={density === "standard"}
                        onClick={() => setDensity("standard")}
                      >
                        Standard
                      </button>
                    </div>
                  </div>
                </section>

                <section className={`panel panel--flush ${density === "compact" ? "dense-compact" : "dense-standard"}`}>
                  <div className="table-wrap">
                    <table className="data">
                      <thead>
                        <tr>
                          <th scope="col">ID</th>
                          <th scope="col">Handle</th>
                          <th scope="col">Source</th>
                          <th scope="col">Recipient</th>
                          <th scope="col" className="num">Amount</th>
                          <th scope="col">Status</th>
                          <th scope="col" className="num">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading && !telemetry ? (
                          Array.from({ length: 4 }).map((_, i) => (
                            <tr key={i}>
                              <td colSpan={7}>
                                <div className="skeleton" style={{ blockSize: "1.25rem", inlineSize: "100%" }} />
                              </td>
                            </tr>
                          ))
                        ) : telemetry && telemetry.recentPayments.length > 0 ? (
                          telemetry.recentPayments.map((row) => {
                            const label = paymentStatusLabel(row.status);
                            return (
                              <tr key={row.id.toString()}>
                                <td className="mono">#{row.id.toString()}</td>
                                <td className="mono">{row.handle}</td>
                                <td>{row.initiatedByAgent ? "AI agent" : "Human"}</td>
                                <td className="mono muted">{shortAddress(row.recipient)}</td>
                                <td className="num">{formatToken(row.amount, dec)} gUSD</td>
                                <td>
                                  <span className={statusTone(label)}>{label}</span>
                                </td>
                                <td className="num">
                                  {label === "PENDING" && walletAddress ? (
                                    <div style={{ display: "inline-flex", gap: "var(--ui-s2)" }}>
                                      <button type="button" className="btn btn--danger btn--sm" onClick={() => void handlePaymentAction("cancel", row.id)}>
                                        Cancel
                                      </button>
                                      <button type="button" className="btn btn--sm" onClick={() => void handlePaymentAction("release", row.id)}>
                                        Release
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="mono muted">{row.invoiceRef}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={7}>
                              <div className="empty">
                                <ListChecks aria-hidden="true" />
                                <strong>No payments recorded yet</strong>
                                <span>
                                  {hasVault
                                    ? "Run your first escrow from the Guard Console."
                                    : "Deploy the vault on Arbitrum Sepolia to start recording guarded payments."}
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />
    </div>
  );
}

function Kpi({ label, value, foot, tone }: { label: string; value: string; foot?: string; tone?: "ok" | "accent" }) {
  // monochrome values — status colour is reserved for the nav rail only
  void tone;
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <div className="kpi-value">{value}</div>
      {foot ? <div className="kpi-foot">{foot}</div> : null}
    </div>
  );
}

function Row({ label, value, mono, link }: { label: string; value: string; mono?: boolean; link?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "var(--ui-s3)" }}>
      <dt className="muted" style={{ fontSize: "var(--ui-fs-xs)" }}>{label}</dt>
      <dd style={{ margin: 0, textAlign: "end" }} className={mono ? "mono" : undefined}>
        {link ? (
          <a className="link" href={link} target="_blank" rel="noopener noreferrer">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
