# Guardrail

**Programmable safeguards for on-chain payments.** Guardrail is a Solidity payment vault deployed on **Arbitrum Sepolia**. It binds a payee handle to a payout address, checks the pair on-chain, holds ERC-20 payments in cancellable escrow, and lets treasury owners authorize and revoke agent signers under spending limits.

> **Testnet prototype:** `gUSD` is a publicly mintable test token, not a production stablecoin. This deployment is not on Arbitrum One and must not be used to store real value.

## Try Guardrail

- **Live console:** [guardrail.expo.app](https://guardrail.expo.app)
- **Repository:** [AdminNull0/arbitrum-dubai-guardrail](https://github.com/AdminNull0/arbitrum-dubai-guardrail)
- **Network:** Arbitrum Sepolia, chain ID `421614`

The console reads public contract state from Arbitrum Sepolia and requests wallet signatures for write actions. The proof walkthrough is readable without connecting a wallet.

## What the contracts enforce

### Payee handle verification

A payee registers a 3–48 character handle and payout address in `GuardVault`. Before escrow is created, the contract checks that the handle is active and bound to the expected address. Handle hashing normalizes ASCII uppercase letters.

This is an on-chain handle-to-address binding, not identity verification or a name resolver. The payer still provides the expected address, which the contract checks against the registered handle. The registry does not prove that a payee is a real-world business.

### Cancellable escrow

`createGuardedPayment` transfers gUSD to the vault and records a pending payment. The payer can cancel within the configured window and recover the full amount, or release the payment early. After the window expires, `settlePayment` sends the funds to the recorded recipient. Cancellation windows are capped at seven days.

### Agent spending policy

A treasury owner deposits gUSD and configures an agent signer with a per-transaction cap, a daily spend limit, a default cancellation window, and an option to require a verified payee handle. The daily limit resets at the UTC day boundary; it is **not** a rolling 24-hour limit. The owner can revoke the signer to block subsequent agent payments.

Agent payments enter the same escrow lifecycle. The current contract does **not** implement a recipient allowlist; when payee verification is required, each payment must match an active registered handle and address.

### Signed token authorization

`GuardUSD` supports EIP-3009-style `transferWithAuthorization`, which the vault can use to create an escrow without a separate token approval. The current web-console escrow flow uses `approve` followed by `createGuardedPayment`.

## Deployed contracts

| Contract | Address | Explorer |
|---|---|---|
| `GuardVault` | `0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9` | [View contract](https://sepolia.arbiscan.io/address/0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9) |
| `GuardUSD` (`gUSD`) | `0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5` | [View token](https://sepolia.arbiscan.io/address/0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5) |

The test token reports `name = Guard USD`, `symbol = gUSD`, and `decimals = 18`. Deployment transaction: [view on Arbiscan](https://sepolia.arbiscan.io/tx/0x992b1d4510ddcda1a4dca2ec6c25fbacecaf3368764567eea97f8c221a0bada7).

## On-chain proof

The deployment manifest records the full proof sequence; these are the four primary proof transactions:

| Proof | Result | Transaction |
|---|---|---|
| Register `vendor.guardrail` | Handle registered on-chain | [View transaction](https://sepolia.arbiscan.io/tx/0x169a2cf6711697df8fd3f4c255d3ce92ae56adb722d9fbd9f5d9a368bb029b2f) |
| Cancel escrow | 100 gUSD returned to payer | [View transaction](https://sepolia.arbiscan.io/tx/0x6e85e6f5b31c57647bc289328e8cc05b321bb15c80f652bb9443118c6920c388) |
| Agent payment | 150 gUSD escrowed under configured policy | [View transaction](https://sepolia.arbiscan.io/tx/0xd03d89c79c05cb573f2fbd8a3405fb17c7cdb448b2df755cba159b16956207d2) |
| Settle and revoke agent | Payment settled; signer revoked | [View transaction](https://sepolia.arbiscan.io/tx/0x605910bb843ccc4c70dcb1437bae1da7cbd5239db0dd1f2800f993af3b6580b2) |

The sequence also contains the escrow funding, agent-policy configuration, and revocation transactions. See [`app/contracts/deployments/arbitrum-sepolia.json`](app/contracts/deployments/arbitrum-sepolia.json) for all hashes.

## Architecture

```mermaid
flowchart LR
    User[User and wallet] --> Web[React web console]
    Web -->|Read state through viem| RPC[Arbitrum Sepolia RPC]
    Web -->|Wallet-signed writes| Vault[GuardVault]
    Vault --> Token[GuardUSD test token]
    Web --> Manifest[Public deployment manifest]
    Worker[Optional AI advisory worker] -. not configured in public deployment .-> Web
```

- **`app/contracts`** — Solidity contracts, Hardhat tests, deployment and proof scripts.
- **`app/web`** — React 19, TypeScript, Vite, viem, and Tailwind CSS; includes Overview, Guard Console, Agent Cards, and Audit Ledger views.
- **`app/worker`** — optional AI risk-advisory source. It is not configured in the public deployment and is not part of the on-chain enforcement path.

## Technology

- Solidity `0.8.28`
- Hardhat `2.x` and ethers `6` for contract development and scripts
- React `19`, TypeScript `5`, Vite `6`
- viem `2` for EVM reads and wallet transactions
- Tailwind CSS `4`
- Arbitrum Sepolia, chain ID `421614`

## Run locally

Requirements: Node.js and npm.

### Contract tests

```bash
cd app/contracts
npm ci
npm run compile
npm test
```

The six Hardhat tests cover handle/address binding, escrow settlement and cancellation, agent per-transaction and daily caps, agent revocation, EIP-3009 authorization replay protection, and bounded ledger pagination. The daily cap resets at a UTC day boundary; it is not a rolling 24-hour limit.

### Web console

In a second terminal:

```bash
cd app/web
npm ci
npm run dev
```

Open `http://localhost:5173`. The app loads the public manifest from `app/web/public/deployments/arbitrum-sepolia.json` and reads contract state through the Arbitrum Sepolia RPC. A browser wallet is required for write actions.

### Optional testnet redeployment

The checked-in manifest already points to the live testnet contracts. To deploy a separate test instance, use a disposable Arbitrum Sepolia wallet:

```bash
cd app/contracts
npm ci
npm run gen:deployer
# Fund the generated wallet with Arbitrum Sepolia ETH.
npm run deploy:arbitrum
npm run prove:arbitrum
```

The scripts update both deployment manifests. Never use a mainnet wallet or commit `app/contracts/.env`.

## Current verification and limitations

- `npm test` in `app/contracts`: **6 passing**.
- `npm run build` in `app/web`: succeeds. Vite reports a main JavaScript bundle over 500 kB; this is a size warning, not a build failure.
- The public deployment is a testnet prototype, not an audited production payment service.
- `GuardUSD` is publicly mintable test currency.
- Agent policies do not have a recipient allowlist.
- The optional AI advisory worker is not connected to the public app.

For field-by-field HackQuest copy, see [`SUBMISSION_COPY.md`](SUBMISSION_COPY.md). For component-level setup and implementation notes, see [`app/README.md`](app/README.md).
