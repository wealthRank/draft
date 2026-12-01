import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { artifacts, network } from "hardhat";

const connection = await network.create();
try {
  const { ethers } = connection;
  const chain = await ethers.provider.getNetwork();
  assert.equal(chain.chainId, 31337n, "Deployment is restricted to the local development chain");
  const [creator] = await ethers.getSigners();
  const latest = await ethers.provider.getBlock("latest");
  assert.ok(latest);
  const fundingDeadline = latest.timestamp + 86400;
  const goal = ethers.parseEther("10");
  const factory = await ethers.getContractFactory("Crowdfunding");
  const contracts: Record<string, {
    address: string; mode: number; submissionDeadline: number; reviewDeadline: number;
    transactionHash: string; blockNumber: number; deploymentGasUsed: string;
  }> = {};

  for (const [label, mode] of [["A", 0], ["B", 1]] as const) {
    const submissionDeadline = mode === 0 ? 0 : fundingDeadline + 259200;
    const reviewDeadline = mode === 0 ? 0 : fundingDeadline + 604800;
    const campaign = await factory.deploy(creator.address, goal, fundingDeadline, submissionDeadline, reviewDeadline, mode);
    await campaign.waitForDeployment();
    const tx = campaign.deploymentTransaction();
    assert.ok(tx);
    const receipt = await tx.wait();
    assert.ok(receipt && receipt.status === 1);
    assert.equal(await campaign.creator(), creator.address);
    assert.equal(await campaign.goal(), goal);
    assert.equal(await campaign.mode(), BigInt(mode));
    assert.equal(await campaign.state(), 0n);
    assert.equal(await campaign.fundingDeadline(), BigInt(fundingDeadline));
    assert.equal(await campaign.submissionDeadline(), BigInt(submissionDeadline));
    assert.equal(await campaign.reviewDeadline(), BigInt(reviewDeadline));
    contracts[label] = {
      address: await campaign.getAddress(), mode, submissionDeadline, reviewDeadline,
      transactionHash: tx.hash, blockNumber: receipt.blockNumber,
      deploymentGasUsed: receipt.gasUsed.toString(),
    };
    console.log(`${label}: ${contracts[label].address} | mode=${mode} | goal=10 ETH | state=Funding | deploymentGas=${receipt.gasUsed}`);
  }

  const artifact = await artifacts.readArtifact("Crowdfunding");
  const output = {
    schemaVersion: 1, generatedAt: new Date().toISOString(),
    chainId: Number(chain.chainId), creator: creator.address,
    goalWei: goal.toString(), fundingDeadline, contracts, abi: artifact.abi,
  };
  const json = JSON.stringify(output, null, 2) + "\n";
  await mkdir("deployments", { recursive: true });
  await mkdir("web/public", { recursive: true });
  await writeFile("deployments/localhost.json", json);
  await writeFile("web/public/deployment.json", json);
  console.log("Exported deployments/localhost.json and web/public/deployment.json (ABI + addresses, no private keys).");
} finally {
  await connection.close();
}
