import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { Contract, type ContractTransactionResponse } from "ethers";
import { network } from "hardhat";

// Independent, disposable chain. Does not change the deployed localhost instances.
const connection = await network.create({ network: "default" });
try {
  const { ethers } = connection;
  const [creator, a, b, c] = await ethers.getSigners();
  const summaries = [];
  for (const label of ["A-completed", "B-approved", "B-no-progress-refunded"]) {
    const txs: { operation: string; hash: string; gasUsed: string }[] = [];
    const transact = async (operation: string, promise: Promise<ContractTransactionResponse>) => {
      const tx = await promise;
      const receipt = await tx.wait();
      assert.ok(receipt && receipt.status === 1);
      txs.push({ operation, hash: tx.hash, gasUsed: receipt.gasUsed.toString() });
      return receipt;
    };
    const block = await ethers.provider.getBlock("latest"); assert.ok(block);
    const d0 = block.timestamp + 1000, d1 = d0 + 300, d2 = d0 + 700;
    const mode = label.startsWith("A") ? 0 : 1;
    const deployed = await ethers.deployContract("Crowdfunding", [creator.address, ethers.parseEther("10"), d0, mode ? d1 : 0, mode ? d2 : 0, mode]);
    await deployed.waitForDeployment();
    const address = await deployed.getAddress();
    const campaign = new Contract(address, deployed.interface, creator);
    const as = (signer: typeof a) => new Contract(address, deployed.interface, signer);
    const at = async (timestamp: number) => {
      await connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [timestamp] });
      await connection.provider.request({ method: "evm_mine", params: [] });
    };
    for (const [signer, value] of [[a, "5"], [b, "3"], [c, "2"]] as const) {
      await transact("contribute", as(signer).contribute({ value: ethers.parseEther(value) }));
    }
    await at(d0);
    await transact("finalizeFunding", campaign.finalizeFunding());
    if (mode) {
      await transact("withdrawStartup", campaign.withdrawStartup());
      if (label === "B-approved") {
        await transact("submitProgress", campaign.submitProgress("local-demo: prototype milestone completed"));
        await transact("voteYes", as(a).vote(true));
        await transact("voteNo", as(b).vote(false));
        await transact("voteYes", as(c).vote(true));
      }
      await at(d2);
      await transact("finalizeReview", campaign.finalizeReview());
    }
    const refunds = [];
    if (label === "B-no-progress-refunded") {
      for (const [signer, expected] of [[a, "3.5"], [b, "2.1"], [c, "1.4"]] as const) {
        const quote = await campaign.quoteRefund(signer.address);
        assert.equal(quote, ethers.parseEther(expected));
        await transact("claimRefund", as(signer).claimRefund());
        refunds.push({ account: signer.address, amountWei: quote.toString() });
      }
    } else await transact("withdrawFinal", campaign.withdrawFinal());
    const paidOut = await campaign.paidOut();
    const totalRefunded = await campaign.totalRefunded();
    const balance = BigInt(await connection.provider.request({ method: "eth_getBalance", params: [address, "latest"] }) as string);
    const refunded = label === "B-no-progress-refunded";
    assert.equal(paidOut, ethers.parseEther(refunded ? "3" : "10"));
    assert.equal(totalRefunded, ethers.parseEther(refunded ? "7" : "0"));
    assert.equal(balance, 0n);
    assert.equal(await campaign.state(), refunded ? 3n : 4n);
    assert.equal(await campaign.raised(), paidOut + totalRefunded + balance);
    summaries.push({
      scenario: label, contractAddress: address, mode,
      state: refunded ? "Refundable" : "Completed", raisedWei: (await campaign.raised()).toString(),
      paidOutWei: paidOut.toString(), refundPoolWei: (await campaign.refundPool()).toString(),
      totalRefundedWei: totalRefunded.toString(), balanceWei: balance.toString(), refunds, transactions: txs,
    });
    console.log(`${label}: paid=${ethers.formatEther(paidOut)} ETH, refunded=${ethers.formatEther(totalRefunded)} ETH, balance=0`);
  }
  await mkdir("results", { recursive: true });
  await writeFile("results/stage3-smoke.json", JSON.stringify({
    verifiedAt: new Date().toISOString(), environment: "isolated Hardhat simulated network",
    purpose: "functional smoke evidence; not the stage 6 controlled cost experiment", scenarios: summaries,
  }, null, 2) + "\n");
} finally { await connection.close(); }
