import fs from "node:fs";
import path from "node:path";
import { Wallet, JsonRpcProvider, formatEther } from "ethers";
import dotenv from "dotenv";

const ENV_PATH = path.resolve(import.meta.dirname, "../.env");
const RPC_URL = "https://sepolia-rollup.arbitrum.io/rpc";
const CHAIN_ID = 421614;

if (fs.existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH });
}

let pk = process.env.DEPLOYER_PRIVATE_KEY?.trim();
let addr;

if (!pk) {
  const wallet = Wallet.createRandom();
  pk = wallet.privateKey;
  addr = wallet.address;
  const content = [
    `ARBITRUM_SEPOLIA_RPC_URL=${RPC_URL}`,
    `DEPLOYER_PRIVATE_KEY=${pk}`,
    "",
  ].join("\n");
  fs.writeFileSync(ENV_PATH, content, { encoding: "utf-8", mode: 0o600 });
  console.log("Generated new gitignored throwaway Arbitrum Sepolia deployer in contracts/.env");
} else {
  addr = new Wallet(pk).address;
}

const provider = new JsonRpcProvider(RPC_URL, CHAIN_ID);

const [block, bal] = await Promise.all([
  provider.getBlockNumber(),
  provider.getBalance(addr),
]);

console.log(`Arbitrum Sepolia Block: #${block}`);
console.log(`Deployer Public Address: ${addr}`);
console.log(`ETH Gas Balance: ${formatEther(bal)} ETH`);
console.log("");
console.log(`If balance is 0, fund at: https://faucet.quicknode.com/arbitrum/sepolia`);
