# Guardrail App

This directory contains the deployed Guardrail prototype: the Solidity contracts, a browser console, and source for an optional risk-advisory worker.

## Components

| Path | Purpose |
|---|---|
| `contracts/contracts/GuardVault.sol` | Payee-handle registration and verification, ERC-20 escrow, cancellation and settlement, treasury balances, and agent spending policies. |
| `contracts/contracts/GuardUSD.sol` | 18-decimal ERC-20 test token with EIP-3009-style `transferWithAuthorization`. Its `mint` function is public; it is not a production stablecoin. |
| `contracts/test/` | Six local Hardhat tests for the contract behaviors. |
| `contracts/scripts/` | Testnet deployment and proof-sequence scripts. |
| `contracts/deployments/arbitrum-sepolia.json` | Public deployment coordinates and proof transaction hashes. |
| `web/` | React/TypeScript console. It reads the deployment manifest and Arbitrum Sepolia state using `viem`; writes are signed by the user's EIP-1193 wallet. |
| `worker/` | Optional AI risk advisory endpoint. It is not configured in the public web deployment and is not part of contract enforcement. |

## Run locally

Requirements: Node.js and npm.

### Contract compile and tests

```bash
cd contracts
npm ci
npm run compile
npm test
```

The six tests cover handle/address matching, escrow cancellation and settlement, agent per-transaction and daily caps, agent revocation, EIP-3009 authorization replay protection, and bounded payment-history queries.

The daily cap is calculated by UTC day number (`block.timestamp / 1 days`). It resets at the UTC day boundary, so it is not a rolling 24-hour limit.

### Web console

In another terminal:

```bash
cd web
npm ci
npm run dev
```

Vite serves the app at `http://localhost:5173`. The checked-in public manifest points to the Arbitrum Sepolia deployment. A wallet is required for write actions; reading the proof walkthrough does not require one.

## Existing Arbitrum Sepolia deployment

| Contract | Address |
|---|---|
| `GuardVault` | `0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9` |
| `GuardUSD` (`gUSD`) | `0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5` |

The `contracts/scripts/prove-arbitrum.mjs` script exercises payee registration, escrow refund, an agent payment, settlement, and revocation. Running it sends testnet transactions and updates both deployment manifests.

## Deploy a separate test instance

Only use a disposable Arbitrum Sepolia wallet. From `contracts/`:

```bash
npm ci
npm run gen:deployer
npm run deploy:arbitrum
npm run prove:arbitrum
```

Fund the generated wallet with Arbitrum Sepolia ETH before deploying. The private key is written to the ignored local `.env`; do not share it, commit it, or use a mainnet key.

## Scope and limitations

- Testnet prototype only; no mainnet deployment is included.
- `GuardUSD` is publicly mintable test currency.
- Agent policies enforce a per-transaction limit, a per-day limit, optional payee-handle verification, and revocation. The current contract has no recipient allowlist.
- The optional AI advisory worker is not connected to the public deployment. On-chain payment checks do not depend on it.
- No independent security audit is claimed.
