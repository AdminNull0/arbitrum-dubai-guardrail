# Guardrail Technical Demo Video Script

Target: 70-85 seconds, 16:9, English narration. All UI footage is read-only and recorded from the public deployment.

## 01 — Live overview
This live overview reads Arbitrum Sepolia: one registered payee, 150 gUSD settled, and 100 gUSD recovered.

## 02 — Payee proof
Step one binds vendor.guardrail to its wallet in the vault. The transaction receipt is available for anyone to inspect.

## 03 — Proof walkthrough
The proof loop then records a 100 gUSD escrow refund, a capped agent payment, and a verified settlement with revocation.

## 04 — Audit ledger
The Audit Ledger reads GuardVault directly: 150 gUSD settled and 100 gUSD cancelled before settlement. The proof walkthrough provides their receipts.

## 05 — Escrow state machine
Escrow has three contract states: pending, settled, or cancelled. The payer can cancel during the review window or release early; after the window, settlement sends funds to the recorded recipient.

## 06 — Agent policy
Agent authority is bounded by an owner-set per-transaction cap and daily spending limit. The owner can require a registered payee handle and revoke the signer on-chain.

## 07 — Verification
Six contract tests pass, and all four Arbitrum Sepolia proof receipts have status one. Every transaction hash is verifiable on Arbiscan.

## 08 — Call to action
Explore the live app and source. Guardrail makes payment rules execute on-chain, before funds are out of your control.
