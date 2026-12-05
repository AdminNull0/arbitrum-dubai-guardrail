import fs from "node:fs";
import path from "node:path";
import { Contract, JsonRpcProvider, Wallet, formatUnits, keccak256, parseUnits, toUtf8Bytes } from "ethers";
import dotenv from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env") });

const DEPLOY_FILE = path.join(ROOT, "deployments/arbitrum-sepolia.json");
const WEB_DEPLOY_FILE = path.resolve(ROOT, "../web/public/deployments/arbitrum-sepolia.json");

async function main() {
  const manifest = JSON.parse(fs.readFileSync(DEPLOY_FILE, "utf-8"));
  const PK = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (!PK) throw new Error("Missing DEPLOYER_PRIVATE_KEY");

  const provider = new JsonRpcProvider(manifest.chain.rpcUrl, 421614);
  const treasury = new Wallet(PK, provider);
  const vendor = Wallet.createRandom().connect(provider);
  const agent = Wallet.createRandom().connect(provider);

  const gusd = new Contract(
    manifest.contracts.gusd,
    [
      "function balanceOf(address) view returns (uint256)",
      "function approve(address,uint256) returns (bool)",
      "function transfer(address,uint256) returns (bool)",
    ],
    treasury
  );
  const vaultArt = JSON.parse(
    fs.readFileSync(path.join(ROOT, "artifacts/contracts/GuardVault.sol/GuardVault.json"), "utf-8")
  );
  const vault = new Contract(manifest.contracts.vault, vaultArt.abi, treasury);

  const dec = manifest.contracts.gusdDecimals;
  const u = (n) => parseUnits(String(n), dec);
  const gusdBal = await gusd.balanceOf(treasury.address);
  if (gusdBal < u("200")) {
    throw new Error(`Treasury ${treasury.address} needs at least 200 gUSD (has ${formatUnits(gusdBal, dec)}).`);
  }
  console.log(`Treasury ${treasury.address} | ${formatUnits(gusdBal, dec)} gUSD`);

  // Fund vendor & agent gas on Arbitrum Sepolia
  const gasStipend = parseUnits("0.001", 18);
  await (await treasury.sendTransaction({ to: vendor.address, value: gasStipend })).wait();
  await (await treasury.sendTransaction({ to: agent.address, value: gasStipend })).wait();

  const proofs = [];

  // Step 1: Register verified CoP Payee handle (vendor.guardrail)
  const metaHash = keccak256(toUtf8Bytes("Guardrail Merchant Services · KYB Verified"));
  const txReg = await vault.connect(vendor).registerPayee("vendor.guardrail", metaHash);
  await txReg.wait();
  proofs.push({ step: 1, label: "Register Verified Payee (CoP)", txHash: txReg.hash, detail: "vendor.guardrail bound on-chain" });
  console.log(`[1/4] Registered vendor.guardrail — ${txReg.hash}`);

  // Step 2: Approve & escrow 100 gUSD with 120s cancel window, then 1-click cancel & recover
  await (await gusd.approve(manifest.contracts.vault, u("500"))).wait();
  const txEscrow = await vault.createGuardedPayment("vendor.guardrail", vendor.address, u("100"), 120, "INV-COP-101");
  const rEscrow = await txEscrow.wait();
  const payId1 = rEscrow.logs
    .map((l) => { try { return vault.interface.parseLog(l); } catch { return null; } })
    .find((p) => p?.name === "PaymentEscrowed")?.args?.paymentId;

  const txCancel = await vault.cancelPayment(payId1);
  await txCancel.wait();
  proofs.push({ step: 2, label: "Cancellable Escrow + 1-Click Refund", txHash: txCancel.hash, escrowTxHash: txEscrow.hash, detail: `Payment #${payId1} cancelled; 100 gUSD recovered` });
  console.log(`[2/4] Escrow #${payId1} cancelled — ${txCancel.hash}`);

  // Step 3: Fund treasury (200 gUSD) & configure scoped AI agent card, execute 150 gUSD agentPay
  await (await vault.depositTreasury(u("200"))).wait();
  const txPolicy = await vault.configureAgentPolicy(agent.address, "erc8004:guardrail:agent-alpha", u("150"), u("200"), 120, true, true);
  await txPolicy.wait();
  const txAgentPay = await vault.connect(agent).agentPay(treasury.address, "vendor.guardrail", vendor.address, u("150"), "AI-INVOICE-202");
  const rAgent = await txAgentPay.wait();
  const payId2 = rAgent.logs
    .map((l) => { try { return vault.interface.parseLog(l); } catch { return null; } })
    .find((p) => p?.name === "PaymentEscrowed")?.args?.paymentId;
  proofs.push({ step: 3, label: "Scoped AI Agent Payment", txHash: txAgentPay.hash, policyTxHash: txPolicy.hash, detail: `Agent escrowed 150 gUSD as Payment #${payId2}` });
  console.log(`[3/4] Agent payment #${payId2} — ${txAgentPay.hash}`);

  // Step 4: Settle verified Payment #2 to vendor & revoke agent card kill-switch
  const txSettle = await vault.releaseNow(payId2);
  await txSettle.wait();
  const txRevoke = await vault.revokeAgent(agent.address);
  await txRevoke.wait();
  proofs.push({ step: 4, label: "Verified Settlement + Agent Kill-Switch", txHash: txSettle.hash, revokeTxHash: txRevoke.hash, detail: `Vendor settled 150 gUSD; agent card revoked` });
  console.log(`[4/4] Settled #${payId2} & revoked agent — ${txSettle.hash}`);

  manifest.proofs = proofs;
  manifest.provedAt = new Date().toISOString();
  fs.writeFileSync(DEPLOY_FILE, JSON.stringify(manifest, null, 2));
  fs.writeFileSync(WEB_DEPLOY_FILE, JSON.stringify(manifest, null, 2));
  console.log("Recorded 4 live Arbitrum Sepolia proofs ->", DEPLOY_FILE);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
