import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { network } from "hardhat";
import type { InterfaceAbi } from "ethers";

interface Deployment {
  schemaVersion: number;
  chainId: number;
  creator: string;
  goalWei: string;
  fundingDeadline: number;
  abi: InterfaceAbi;
  contracts: Record<"A" | "B", {
    address: string; mode: number; submissionDeadline: number; reviewDeadline: number;
    transactionHash: string; blockNumber: number; deploymentGasUsed: string;
  }>;
}

const connection = await network.create();
try {
  const deployment = JSON.parse(await readFile("deployments/localhost.json", "utf8")) as Deployment;
  assert.equal(deployment.schemaVersion, 1, "Unsupported deployment file schema");
  const { ethers } = connection;
  const chain = await ethers.provider.getNetwork();
  assert.equal(chain.chainId, 31337n, "Reader is restricted to the local chain");
  assert.equal(BigInt(deployment.chainId), chain.chainId, "Deployment file has the wrong chain ID");
  const campaigns = [];
  for (const [label, expectedMode] of [["A", 0], ["B", 1]] as const) {
    const saved = deployment.contracts[label];
    assert.equal(saved.mode, expectedMode, `${label}: unexpected mode in deployment file`);
    assert.notEqual(await ethers.provider.getCode(saved.address), "0x", `${label}: no contract code; redeploy after restarting the node`);
    const contract = new ethers.Contract(saved.address, deployment.abi, ethers.provider);
    const [creator, goal, mode, state, d0, d1, d2, balance] = await Promise.all([
      contract.creator(), contract.goal(), contract.mode(), contract.state(),
      contract.fundingDeadline(), contract.submissionDeadline(), contract.reviewDeadline(),
      ethers.provider.getBalance(saved.address),
    ]);
    assert.equal(creator, deployment.creator);
    assert.equal(goal, BigInt(deployment.goalWei));
    assert.equal(mode, BigInt(expectedMode));
    assert.equal(state, 0n, "Fresh deployment must be in Funding; redeploy before this deployment check");
    assert.equal(d0, BigInt(deployment.fundingDeadline));
    assert.equal(d1, BigInt(saved.submissionDeadline));
    assert.equal(d2, BigInt(saved.reviewDeadline));
    assert.equal(balance, 0n);
    const receipt = await ethers.provider.getTransactionReceipt(saved.transactionHash);
    assert.ok(receipt && receipt.status === 1, "Deployment transaction missing; deployment file may be stale");
    assert.equal(receipt.contractAddress, saved.address);
    assert.equal(receipt.blockNumber, saved.blockNumber);
    assert.equal(receipt.gasUsed.toString(), saved.deploymentGasUsed);
    campaigns.push({
      label, address: saved.address, creator, goalWei: goal.toString(), goalETH: ethers.formatEther(goal),
      mode: Number(mode), state: "Funding", fundingDeadline: Number(d0),
      submissionDeadline: Number(d1), reviewDeadline: Number(d2), balanceWei: balance.toString(),
      deploymentTransaction: saved.transactionHash, deploymentGasUsed: receipt.gasUsed.toString(),
    });
    console.log(`${label}: independent chain read verified | ${saved.address} | ${ethers.formatEther(goal)} ETH | Funding | balance=0`);
  }
  const report = { verifiedAt: new Date().toISOString(), chainId: Number(chain.chainId), campaigns };
  await mkdir("results", { recursive: true });
  await writeFile("results/local-chain-read.json", JSON.stringify(report, null, 2) + "\n");
  console.log("Saved results/local-chain-read.json");
} finally {
  await connection.close();
}
