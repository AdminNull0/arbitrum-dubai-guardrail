import { useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, ShieldCheck } from "lucide-react";
import { shortAddress, type VaultManifest } from "../lib/guard";

interface ProofWalkthroughProps {
  manifest?: VaultManifest;
}

export function ProofWalkthrough({ manifest }: ProofWalkthroughProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const proofs = manifest?.proofs ?? [];
  const explorerUrl = manifest?.chain.explorerUrl ?? "https://sepolia.arbiscan.io";
  const vault = manifest?.contracts.vault ?? "";

  return (
    <section data-tour="walkthrough" aria-label="On-chain Guardrail lifecycle proof walkthrough" className="panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">
            <ShieldCheck aria-hidden="true" /> Verified on-chain lifecycle proofs
          </h2>
          <p className="panel-desc">
            Inspect real Arbitrum Sepolia proof transactions recorded by <span className="mono">GuardVault</span> —
            no connected wallet required.
          </p>
        </div>

        {proofs.length > 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--ui-s2)" }}>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft aria-hidden="true" />
              Prev
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={activeIdx >= proofs.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(proofs.length - 1, i + 1))}
            >
              Next
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="panel-body">
        {proofs.length === 0 ? (
          <div className="notice notice--info" style={{ display: "block" }}>
            <strong style={{ display: "block", marginBlockEnd: "var(--ui-s2)" }}>
              Awaiting live Arbitrum Sepolia deployment &amp; proof loop
            </strong>
            <span className="muted" style={{ fontSize: "var(--ui-fs-sm)" }}>
              Run <code className="mono" style={{ color: "var(--ui-text-1)" }}>npm run deploy:arbitrum</code> and{" "}
              <code className="mono" style={{ color: "var(--ui-text-1)" }}>npm run prove:arbitrum</code> to populate
              verifiable Arbiscan transactions here. Vault:{" "}
              <span className="mono">{vault ? shortAddress(vault) : "pending"}</span>
            </span>
          </div>
        ) : (
          <div className="stack">
            <div className="grid-kpi" role="tablist" aria-label="Guardrail proof steps">
              {proofs.map((p, idx) => {
                const selected = idx === activeIdx;
                return (
                  <button
                    key={p.step}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveIdx(idx)}
                    className="nav-item"
                    style={
                      selected
                        ? {
                            background: "var(--ui-surface-3)",
                            color: "var(--ui-text-1)",
                          }
                        : { background: "var(--ui-surface-2)" }
                    }
                  >
                    <span
                      className="mono"
                      style={{ fontWeight: 600, color: "var(--ui-text-3)" }}
                    >
                      Step #{p.step}
                    </span>
                    <span style={{ fontWeight: 600 }}>{p.label}</span>
                  </button>
                );
              })}
            </div>

            {proofs[activeIdx] ? (
              <div
                className="panel"
                style={{ background: "var(--ui-surface-2)", padding: "var(--ui-s4)" }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "var(--ui-s2)",
                    flexWrap: "wrap",
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: "var(--ui-fs-base)", fontWeight: 600 }}>
                    Step #{proofs[activeIdx].step} · {proofs[activeIdx].label}
                  </h3>
                  <a
                    className="btn btn--outline btn--sm mono"
                    href={`${explorerUrl}/tx/${proofs[activeIdx].txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Tx {shortAddress(proofs[activeIdx].txHash)}
                    <ExternalLink aria-hidden="true" />
                  </a>
                </div>
                <p style={{ marginBlock: "var(--ui-s3) 0", color: "var(--ui-text-2)", fontSize: "var(--ui-fs-sm)" }}>
                  {proofs[activeIdx].detail}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
