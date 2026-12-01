import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { artifacts, network } from 'hardhat';

const connection = await network.create();
try {
  const { ethers } = connection;
  assert.equal((await ethers.provider.getNetwork()).chainId, 31337n);
  const accounts = await ethers.getSigners();
  const block = await ethers.provider.getBlock('latest'); assert.ok(block);
  const fundingDeadline = block.timestamp + 100000;
  const contracts: Record<string, object> = {};
  for (const [label, mode] of [['A',0],['B',1]] as const) {
    const submissionDeadline = mode ? fundingDeadline + 100000 : 0;
    const reviewDeadline = mode ? fundingDeadline + 200000 : 0;
    const campaign = await ethers.deployContract('Crowdfunding', [accounts[0].address, ethers.parseEther('10'), fundingDeadline, submissionDeadline, reviewDeadline, mode]);
    await campaign.waitForDeployment();
    const receipt = await campaign.deploymentTransaction()?.wait(); assert.ok(receipt);
    contracts[label] = { address: await campaign.getAddress(), mode, submissionDeadline, reviewDeadline, blockNumber: receipt.blockNumber };
  }
  const config = { schemaVersion: 1, chainId: 31337, creator: accounts[0].address, goalWei: ethers.parseEther('10').toString(), fundingDeadline, contracts, abi: (await artifacts.readArtifact('Crowdfunding')).abi };
  await mkdir('results', { recursive: true });
  await writeFile('results/stage5-ui-fixture.json', JSON.stringify({ config, accounts: accounts.slice(0,4).map(a => a.address) }, null, 2));
} finally { await connection.close(); }
