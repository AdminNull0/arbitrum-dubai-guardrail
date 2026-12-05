# Demo Script — Guardrail (90s)

> Target: 90–120s. Opens on working software, not a logo. No "Hello, we are..."

## Scene 1 · Hook (0:00–0:07)
- **narration:** "On-chain payments are final. One typo, one malicious agent, and the funds are gone."
- **onScreenText:** "Payments that can't run away"
- **visual:** Overview dashboard on screen, vault live badge green, KPIs showing gUSD escrowed.
- **focus:** `{ target: ".kpi-row", scale: 1.6 }` on the escrowed gUSD value.
- **privacyBlur:** any wallet address in the top bar.

## Scene 2 · Problem + Trust Beat (0:07–0:14)
- **narration:** "Guardrail wraps every transfer in a Solidity vault on Arbitrum — with three enforceable guardrails."
- **onScreenText:** "CoP · Cancellable Escrow · Agent Cards"
- **visual:** quick cut between the three nav items (Guard Console, Agent Cards, Audit Ledger).
- **focus:** `{ target: ".sidebar nav", scale: 1.4 }`.

## Scene 3 · Single E2E Flow (0:14–0:45)
> One user job: pay a vendor safely via CoP + escrow.

**Step 1/3 — Register payee (CoP)** (0:14–0:24)
- **narration:** "First, the vendor binds a handle on-chain — `vendor.guardrail`. No more copying 42-character addresses."
- **onScreenText:** "Step 1/3 · Register handle"
- **stepBadge:** `{ current: 1, total: 3 }`
- **visual:** Guard Console → Register Payee form, handle field, submit.
- **focus:** `{ target: "#registerPayee", scale: 1.5 }`.

**Step 2/3 — Fund escrow** (0:24–0:34)
- **narration:** "The payer funds 100 gUSD into escrow. It's not sent to the vendor yet — it's locked in the vault."
- **onScreenText:** "Step 2/3 · 100 gUSD escrowed"
- **stepBadge:** `{ current: 2, total: 3 }`
- **visual:** Create Escrow form → Approve & Escrow → notice "Escrow created".
- **focus:** `{ target: ".notice--ok", scale: 1.5 }`.

**Step 3/3 — Settle or cancel** (0:34–0:45)
- **narration:** "The vendor settles and the gUSD is released. Or — if something's wrong — the payer cancels and recovers every cent."
- **onScreenText:** "Step 3/3 · Settle or refund"
- **stepBadge:** `{ current: 3, total: 3 }`
- **visual:** Audit Ledger row showing Payment #1, action buttons Settle / Cancel.
- **focus:** `{ target: ".table.data tr:first-child", scale: 1.4 }`.

## Scene 4 · Technical Trade-off (0:45–1:05)
- **narration:** "We modeled escrow as a state machine inside GuardVault — escrowed, settled, or cancelled. No off-chain oracle, no custodian. The contract itself is the source of truth."
- **onScreenText:** "State machine: escrowed → settled | cancelled"
- **visual:** Proof Walkthrough tab showing the 4 on-chain proofs with Arbiscan links.
- **focus:** `{ target: ".proof-item", scale: 1.5 }`.

## Scene 5 · Verification (1:05–1:20)
- **narration:** "Six tests passing, four live on-chain proofs on Arbitrum Sepolia, all receipts status one. Every guardrail is verifiable on Arbiscan."
- **onScreenText:** "6/6 tests · 4 on-chain proofs"
- **visual:** terminal showing `npx hardhat test` output, then cut to Arbiscan tx list.
- **focus:** `{ target: "terminal", scale: 1.4 }` (hold 3s).

## Scene 6 · Single CTA (1:20–1:30)
- **narration:** "Guardrail — payments un-ruggable. Repo and live addresses in the description."
- **onScreenText:** "github.com/AdminNull0/arbitrum-dubai-guardrail"
- **visual:** Repository URL + GuardVault Arbiscan address on screen.
- **focus:** `{ target: ".repo-url", scale: 1.6 }`.
