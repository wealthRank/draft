import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { network } from "hardhat";

describe("Stage 2 deployment", function () {
  it("deploys a staged campaign with separate submission and review deadlines", async function () {
    const connection = await network.create();
    try {
      const { ethers } = connection;
      const [creator] = await ethers.getSigners();
      const block = await ethers.provider.getBlock("latest");
      assert.ok(block);
      const d0 = block.timestamp + 86400;
      const factory = await ethers.getContractFactory("Crowdfunding");
      const campaign = await factory.deploy(creator.address, ethers.parseEther("10"), d0, d0 + 259200, d0 + 604800, 1);
      await campaign.waitForDeployment();
      assert.equal(await campaign.mode(), 1n);
      assert.equal(await campaign.state(), 0n);
      assert.equal(await campaign.fundingDeadline(), BigInt(d0));
      assert.equal(await campaign.submissionDeadline(), BigInt(d0 + 259200));
      assert.equal(await campaign.reviewDeadline(), BigInt(d0 + 604800));
    } finally {
      await connection.close();
    }
  });

  // Each case catches removal or weakening of a constructor rule.
  const invalidCases = [
    "zero creator", "zero goal", "past funding deadline", "funding deadline equals deployment time",
    "single mode with submission deadline", "single mode with review deadline",
    "staged submission before funding deadline", "staged submission equals funding deadline",
    "staged review before submission", "staged review equals submission", "invalid mode",
  ];
  for (const label of invalidCases) {
    it(`rejects ${label}`, async function () {
      const connection = await network.create();
      try {
        const { ethers } = connection;
        const [creator] = await ethers.getSigners();
        const block = await ethers.provider.getBlock("latest");
        assert.ok(block);
        const timestamp = block.timestamp + 100;
        await connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [timestamp] });
        let address = creator.address;
        let goal = ethers.parseEther("10");
        let d0 = timestamp + 86400;
        let d1 = d0 + 259200;
        let d2 = d0 + 604800;
        let mode = 1;
        switch (label) {
          case "zero creator": address = ethers.ZeroAddress; break;
          case "zero goal": goal = 0n; break;
          case "past funding deadline": d0 = timestamp - 1; break;
          case "funding deadline equals deployment time": d0 = timestamp; break;
          case "single mode with submission deadline": mode = 0; d2 = 0; break;
          case "single mode with review deadline": mode = 0; d1 = 0; break;
          case "staged submission before funding deadline": d1 = d0 - 1; break;
          case "staged submission equals funding deadline": d1 = d0; break;
          case "staged review before submission": d2 = d1 - 1; break;
          case "staged review equals submission": d2 = d1; break;
          case "invalid mode": mode = 2; break;
        }
        const factory = await ethers.getContractFactory("Crowdfunding");
        await assert.rejects(async () => {
          const campaign = await factory.deploy(address, goal, d0, d1, d2, mode, { gasLimit: 3000000 });
          await campaign.waitForDeployment();
        }, /revert|execution reverted/i);
      } finally {
        await connection.close();
      }
    });
  }

  it("deploys a single-payment campaign in Funding with the specified parameters", async function () {
    const connection = await network.create();
    try {
      const { ethers } = connection;
      const [creator] = await ethers.getSigners();
      const block = await ethers.provider.getBlock("latest");
      assert.ok(block);
      const deadline = block.timestamp + 86400;
      const factory = await ethers.getContractFactory("Crowdfunding");
      const campaign = await factory.deploy(creator.address, ethers.parseEther("10"), deadline, 0, 0, 0);
      await campaign.waitForDeployment();
      assert.equal(await campaign.creator(), creator.address);
      assert.equal(await campaign.goal(), 10000000000000000000n);
      assert.equal(await campaign.mode(), 0n);
      assert.equal(await campaign.state(), 0n);
      assert.equal(await campaign.fundingDeadline(), BigInt(deadline));
      assert.equal(await campaign.submissionDeadline(), 0n);
      assert.equal(await campaign.reviewDeadline(), 0n);
      assert.equal(await ethers.provider.getBalance(await campaign.getAddress()), 0n);
    } finally {
      await connection.close();
    }
  });
});
