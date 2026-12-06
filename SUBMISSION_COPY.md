# HackQuest Submission Copy

This file is organized by form field. Copy only the text inside the relevant field section; the notes at the end are for preparing the submission, not for pasting into the project description.

> **Video warning:** the current `pitch_video.mp4` and `demo_video.mp4` have not been regenerated from the corrected scripts. Their narration still claims recipient allowlisting and automatic handle resolution, which the deployed app does not provide. Regenerate and review both files before uploading; see [`USER_TODO.md`](USER_TODO.md).

## Project Name

Guardrail

## Tagline

Programmable safeguards for on-chain payments.

## Description

Guardrail is a payment vault deployed on Arbitrum Sepolia (chain ID `421614`). It binds a payee handle to a payout address, checks that pair on-chain, and places ERC-20 payments in escrow. The payer can cancel during the configured review window and recover the funds, or release them early. After the window, the payment can be settled to the recorded recipient.

Treasury owners can authorize agent signers with a per-payment cap and a per-day spending limit, require a registered payee handle, and revoke an agent on-chain. The daily limit resets at the UTC day boundary; it is not a rolling 24-hour cap.

**Deployed contracts**

- `GuardVault`: [`0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9`](https://sepolia.arbiscan.io/address/0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9)
- `GuardUSD (gUSD)`: [`0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5`](https://sepolia.arbiscan.io/address/0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5)

**On-chain proof**

- Payee handle registration: [Arbiscan transaction](https://sepolia.arbiscan.io/tx/0x169a2cf6711697df8fd3f4c255d3ce92ae56adb722d9fbd9f5d9a368bb029b2f)
- Escrow cancellation and 100 gUSD recovery: [Arbiscan transaction](https://sepolia.arbiscan.io/tx/0x6e85e6f5b31c57647bc289328e8cc05b321bb15c80f652bb9443118c6920c388)
- Agent payment of 150 gUSD: [Arbiscan transaction](https://sepolia.arbiscan.io/tx/0xd03d89c79c05cb573f2fbd8a3405fb17c7cdb448b2df755cba159b16956207d2)
- Settlement: [Arbiscan transaction](https://sepolia.arbiscan.io/tx/0x605910bb843ccc4c70dcb1437bae1da7cbd5239db0dd1f2800f993af3b6580b2)

This is a testnet prototype. `gUSD` is a publicly mintable test token, not a production stablecoin. The optional AI risk-advisory worker is not connected to the public app; the payment controls described above are enforced by the contracts.

## Progress During Buildathon

We started from a reusable vault scaffold and adapted it into Guardrail for the Arbitrum Open House Dubai buildathon. The work focused on the product-specific payment flow: payee-handle verification, cancellable gUSD escrow, agent signer policies, and a deployment manifest that connects the contracts to the web console.

We deployed `GuardUSD` and `GuardVault` to Arbitrum Sepolia, then ran an end-to-end proof sequence: register a payee, escrow and recover 100 gUSD, execute a 150 gUSD agent payment under its configured limits, settle the payment, and revoke the agent. The resulting transactions are linked above and in the public console.

The React/TypeScript console reads live Sepolia contract state and supports wallet-signed interactions across Overview, Guard Console, Agent Cards, and Audit Ledger. Verification completed with **6 passing Hardhat tests** and a successful production web build.

## Tech Stack

Select the closest available tags: `Solidity`, `Hardhat`, `React`, `TypeScript`, `Vite`, `Web3`, `viem`, `Tailwind CSS`.

## Product Category

Recommended: `DeFi` and `Infra`. Add `AI` only if the category includes agent-payment infrastructure; the deployed product enforces agent permissions on-chain but does not run an AI model in the public app.

## Fundraising Status

Enter the project's actual funding status. Use the following only if accurate:

> Bootstrapped; no external funding raised to date.

## Project Links

- Live console: https://guardrail.expo.app
- Repository: https://github.com/AdminNull0/arbitrum-dubai-guardrail
- GuardVault on Arbiscan: https://sepolia.arbiscan.io/address/0x4aAC2779946F14AF67Dd1088ac3F07f07a9681A9
- gUSD on Arbiscan: https://sepolia.arbiscan.io/address/0xd7ACCC1e7bD02bC7e007f23F00D21C7427bAa2A5

## Upload Checklist

- Pitch: upload the regenerated `pitch_video.mp4` only after reviewing narration and subtitles.
- Product demo: upload the regenerated `demo_video.mp4` only after reviewing narration and subtitles.
- Project thumbnail: [`thumbnail.png`](thumbnail.png)
- Connect the project owner's wallet in HackQuest. Never paste a private key or seed phrase.
