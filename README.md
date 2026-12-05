# Guardrail — Programmable gUSD Escrow on Arbitrum

**On-chain payments that can't run away.** Guardrail is a Solidity vault that wraps ERC-20 transfers with verifiable guardrails: Certificate-of-Payee (CoP) registration, cancellable escrow with 1-click refund, and scoped AI agent payment cards with per-agent caps and a kill-switch.

Deployed and proven on **Arbitrum Sepolia** (chainId `421614`).

---

## Contract Addresses

| Contract | Address | Explorer |
|---|---|---|
| **GuardUSD (gUSD)** | `0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5` | [Arbiscan](https://sepolia.arbiscan.io/address/0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5) |
| **GuardVault** | `0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9` | [Arbiscan](https://sepolia.arbiscan.io/address/0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9) |

### Verified on-chain proofs

| Step | Action | Tx |
|---|---|---|
| 1 | Register Verified Payee (CoP) — `vendor.guardrail` | [`0x169a...9b2f`](https://sepolia.arbiscan.io/tx/0x169a2cf6711697df8fd3f4c255d3ce92ae56adb722d9fbd9f5d9a368bb029b2f) |
| 2 | Cancellable Escrow + 1-Click Refund (100 gUSD) | [`0x6e85...c388`](https://sepolia.arbiscan.io/tx/0x6e85e6f5b31c57647bc289328e8cc05b321bb15c80f652bb9443118c6920c388) |
| 3 | Scoped AI Agent Payment (150 gUSD) | [`0xd03d...07d2`](https://sepolia.arbiscan.io/tx/0xd03d89c79c05cb573f2fbd8a3405fb17c7cdb448b2df755cba159b16956207d2) |
| 4 | Verified Settlement + Agent Kill-Switch | [`0x6059...80b2`](https://sepolia.arbiscan.io/tx/0x605910bb843ccc4c70dcb1437bae1da7cbd5239db0dd1f2800f993af3b6580b2) |

---

## What it does

Three primitives, all enforced inside `GuardVault`:

1. **Certificate of Payee (CoP)** — a payee binds a human-readable handle (`vendor.guardrail`) on-chain. Payers resolve the handle to an address, eliminating address-typo theft.
2. **Cancellable Escrow** — funds move into escrow, not directly to the payee. The payer can cancel and recover funds until the payee settles (with an optional lock window).
3. **Scoped AI Agent Cards** — an agent gets a capped allowance (amount + recipient allowlist). The owner can revoke the card at any time (kill-switch), and the agent can never move funds outside its policy.

## Architecture

```
┌──────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Web Console │────▶│  Cloudflare      │────▶│  Arbitrum       │
│  (React)     │     │  Worker (BFF)    │     │  Sepolia        │
└──────┬───────┘     │  risk preflight  │     │  GuardVault.sol │
       │             └──────────────────┘     │  GuardUSD.sol   │
       │ read proofs                          └─────────────────┘
       ▼
  deployments/arbitrum-sepolia.json
```

- **`app/contracts`** — Hardhat + Solidity (`GuardVault`, `GuardUSD`), 6/6 tests passing.
- **`app/web`** — Vite + React dashboard (Overview, Guard Console, Agent Cards, Audit Ledger).
- **`app/worker`** — Cloudflare Worker stub for off-chain risk preflight (fail-closed).

## Tech stack

- **Solidity 0.8.x** + Hardhat
- **Arbitrum Sepolia** (chainId 421614)
- **React 18** + Vite + TypeScript
- **viem** + **wagmi** for on-chain reads/writes
- **W3C DTCG design tokens** (OKLCH, Display-P3) + Tailwind CSS v4
- **Cloudflare Workers** (off-chain risk preflight)

## Local setup

```bash
# Contracts
cd app/contracts
npm install
cp .env.example .env   # set DEPLOYER_PRIVATE_KEY
npx hardhat compile
npx hardhat test

# Deploy + prove on Arbitrum Sepolia
npm run deploy:arbitrum
npm run prove:arbitrum

# Web console
cd ../web
npm install
npm run dev   # http://localhost:5173
```

## Tests

```
  GuardVault
    ✔ registers a payee handle (CoP)
    ✔ creates cancellable escrow and refunds on cancel
    ✔ enforces agent card caps
    ✔ supports EIP-3009 transferWithAuthorization
    ✔ settles payment to verified payee
    ✔ paginates the ledger

  6 passing
```

## License

MIT
