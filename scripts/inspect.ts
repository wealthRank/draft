import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import type { InterfaceAbi } from "ethers";
import { network } from "hardhat";
import { readCampaignSnapshot } from "./lib/campaign-snapshot.js";

const connection = await network.create();
try {
  const config = JSON.parse(await readFile("deployments/localhost.json", "utf8")) as {
    schemaVersion: number; chainId: number; creator: string; abi: InterfaceAbi;
    contracts: Record<string, { address: string; blockNumber: number }>;
  };
  assert.equal(config.schemaVersion, 1);
  const chain = await connection.ethers.provider.getNetwork();
  assert.equal(chain.chainId, 31337n, "Only local development chain is supported");
  assert.equal(chain.chainId, BigInt(config.chainId), "Deployment chain ID mismatch");
  const campaigns = [];
  for (const [label, info] of Object.entries(config.contracts)) {
    const snapshot = await readCampaignSnapshot(connection.ethers.provider, info.address, config.abi, config.creator, info.blockNumber);
    campaigns.push({ label, ...snapshot });
    console.log(`${label}: ${snapshot.state}, raised=${snapshot.raisedWei} wei, paid=${snapshot.paidOutWei} wei, refunded=${snapshot.totalRefundedWei} wei, outstanding=${snapshot.unclaimedRefundWei} wei`);
  }
  await mkdir("results", { recursive: true });
  await writeFile("results/stage4-local-inspection.json", JSON.stringify({
    verifiedAt: new Date().toISOString(), chainId: Number(chain.chainId), campaigns,
  }, null, 2) + "\n");
} finally { await connection.close(); }
