# Submission Copy — HackQuest · Arbitrum Open House Dubai

## Tagline (≤60 chars)
Guardrail — programmable escrow that makes on-chain payments un-ruggable.

## Project name
Guardrail

## Description (short)
A Solidity vault on Arbitrum Sepolia that wraps ERC-20 transfers with three enforceable guardrails: Certificate-of-Payee handle resolution, cancellable escrow with 1-click refund, and scoped AI agent payment cards with per-agent caps and an owner kill-switch.

## Inspiration
On-chain payments are final. A typo in an address, a malicious agent, or a vendor that ghosts means funds are gone. We wanted a primitive that makes payments *programmably safe* without a third-party custodian — so escrow, identity, and agent scoping live inside one verified contract on Arbitrum.

## What it does
- **CoP (Certificate of Payee):** payees register a human-readable handle (`vendor.guardrail`) on-chain. Payers resolve the handle to an address — no more address-typo theft.
- **Cancellable Escrow:** funds go into escrow, not directly to the payee. The payer can cancel and recover gUSD until settlement (with an optional lock window).
- **Scoped AI Agent Cards:** an agent receives a capped allowance bound to a recipient allowlist. The owner can revoke the card at any time; the agent can never move funds outside its policy.

## How we built it
- **Solidity 0.8 + Hardhat** — `GuardVault` enforces state transitions; `GuardUSD` is a mintable ERC-20 (18 decimals).
- **Arbitrum Sepolia** (chainId 421614) — deployed gUSD + GuardVault, then ran a 4-step proof loop (CoP → escrow+refund → agent payment → settlement+revoke). All txs verified on Arbiscan.
- **React + Vite + viem/wagmi** — dashboard with Overview, Guard Console, Agent Cards, and Audit Ledger, reading the live on-chain manifest.
- **Design tokens (W3C DTCG / OKLCH)** — industrial fintech identity, color used only for state and CTAs.
- **Cloudflare Worker stub** — off-chain risk preflight, fail-closed on error.

## Challenges we ran into
- Arbitrum Sepolia faucets require CAPTCHA/Twitter — resolved by using a funded deployer wallet directly.
- Reusing a prior scaffold (Aevum) meant stripping identity, token, and chain assumptions end-to-end while keeping the vault logic intact.

## Accomplishments that we're proud of
- A full on-chain proof loop in one shot: 4 txs that exercise every guardrail, all with receipts `status: 1`.
- CoP handle resolution, cancellable escrow, and agent kill-switch all enforced at the contract level — no off-chain trust.

## What we learned
- Escrow + identity + agent scoping compose cleanly inside a single vault contract; the key is modeling state transitions (escrowed → settled → cancelled) as a state machine.
- "Working software" beats polish — the Arbitrum rubrica weights real on-chain deployments above deck quality.

## What's next
- Deploy to Arbitrum One mainnet with a real ERC-20 (USDC).
- Add EIP-712 meta-transactions so payees can settle without gas.
- Expand agent policies to time-boxed windows and spending velocity caps.

## Built With
Solidity, Hardhat, Arbitrum Sepolia, React, Vite, TypeScript, viem, wagmi, Tailwind CSS v4, Cloudflare Workers, ERC-20, EIP-3009.

## Links
- **Repo:** https://github.com/AdminNull0/arbitrum-dubai-guardrail
- **GuardVault:** https://sepolia.arbiscan.io/address/0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9
- **gUSD:** https://sepolia.arbiscan.io/address/0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5
