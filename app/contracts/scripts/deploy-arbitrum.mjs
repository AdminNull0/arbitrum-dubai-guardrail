import fs from "node:fs";
import path from "node:path";
import { Contract, ContractFactory, JsonRpcProvider, Wallet, formatEther, formatUnits } from "ethers";
import dotenv from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env") });

const RPC_URL = process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc";
const CHAIN_ID = 421614;
const PK = process.env.DEPLOYER_PRIVATE_KEY?.trim();

if (!PK) {
  throw new Error("Missing DEPLOYER_PRIVATE_KEY in contracts/.env — run `npm run gen:deployer` first.");
}

function loadArtifact(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf-8"));
}

async function main() {
  const provider = new JsonRpcProvider(RPC_URL, CHAIN_ID);
  const wallet = new Wallet(PK, provider);
  const bal = await provider.getBalance(wallet.address);
  if (bal === 0n) {
    throw new Error(
      `Deployer ${wallet.address} has 0 ETH on Arbitrum Sepolia (421614). Fund it at https://faucet.quicknode.com/arbitrum/sepolia first.`
    );
  }
  console.log(`Deployer ${wallet.address} | ${formatEther(bal)} ETH`);

  // 1. Deploy gUSD (GuardUSD)
  const gusdArtifact = loadArtifact("artifacts/contracts/GuardUSD.sol/GuardUSD.json");
  const gusdFactory = new ContractFactory(gusdArtifact.abi, gusdArtifact.bytecode, wallet);
  console.log("Deploying GuardUSD (gUSD)...");
  const gusd = await gusdFactory.deploy();
  await gusd.waitForDeployment();
  const gusdAddr = await gusd.getAddress();
  const gusdTx = gusd.deploymentTransaction();
  const dec = Number(await gusd.decimals());
  console.log(`GuardUSD deployed at ${gusdAddr} (${dec} decimals) — tx: ${gusdTx.hash}`);

  // 2. Mint gUSD to deployer for the prove loop
  const mintAmount = 1_000_000n * 10n ** BigInt(dec); // 1M gUSD
  const mintTx = await gusd.mint(wallet.address, mintAmount);
  await mintTx.wait();
  console.log(`Minted ${formatUnits(mintAmount, dec)} gUSD to deployer — tx: ${mintTx.hash}`);

  // 3. Deploy GuardVault pointing at gUSD
  const vaultArtifact = loadArtifact("artifacts/contracts/GuardVault.sol/GuardVault.json");
  const vaultFactory = new ContractFactory(vaultArtifact.abi, vaultArtifact.bytecode, wallet);
  console.log("Deploying GuardVault...");
  const vault = await vaultFactory.deploy(gusdAddr);
  await vault.waitForDeployment();
  const vaultAddr = await vault.getAddress();
  const vaultTx = vault.deploymentTransaction();
  console.log(`GuardVault deployed at ${vaultAddr} — tx: ${vaultTx.hash}`);

  const manifest = {
    mode: "testnet",
    deployedAt: new Date().toISOString(),
    chain: {
      chainId: CHAIN_ID,
      name: "Arbitrum Sepolia",
      rpcUrl: RPC_URL,
      explorerUrl: "https://sepolia.arbiscan.io",
      faucetUrl: "https://faucet.quicknode.com/arbitrum/sepolia",
      nativeSymbol: "ETH",
    },
    contracts: {
      gusd: gusdAddr,
      gusdDecimals: dec,
      vault: vaultAddr,
      deployTxHash: vaultTx.hash,
    },
    proofs: [],
  };

  fs.mkdirSync(path.join(ROOT, "deployments"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "deployments/arbitrum-sepolia.json"), JSON.stringify(manifest, null, 2));
  const webDeployDir = path.resolve(ROOT, "../web/public/deployments");
  fs.mkdirSync(webDeployDir, { recursive: true });
  fs.writeFileSync(path.join(webDeployDir, "arbitrum-sepolia.json"), JSON.stringify(manifest, null, 2));
  console.log("Wrote deployments/arbitrum-sepolia.json and web/public/deployments/arbitrum-sepolia.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
