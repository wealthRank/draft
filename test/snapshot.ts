import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { readCampaignSnapshot } from "../scripts/lib/campaign-snapshot.js";
import { scenario, sent } from "./helpers.js";

describe("Stage 4 consumer snapshot", function () {
  it("reads consistent chain time and aggregated deposits without assuming an untouched instance", scenario(1, async f => {
    await sent(f.as(f.a).contribute({ value: 2 })); await sent(f.as(f.a).contribute({ value: 3 }));
    const block = await f.ethers.provider.getBlock("latest"); assert.ok(block);
    const snapshot = await readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.observer.address, 0);
    assert.equal(snapshot.blockNumber, block.number);
    assert.equal(snapshot.chainTimestamp, block.timestamp);
    assert.equal(snapshot.state, "Funding");
    assert.equal(snapshot.raisedWei, "5");
    assert.equal(snapshot.supporters.length, 1);
    assert.equal(snapshot.supporters[0].contributionWei, "5");
    assert.equal(snapshot.account.contributionWei, "0");
    assert.equal(snapshot.account.refundClaimed, false);
    assert.equal(snapshot.unclaimedRefundWei, "0");
    assert.equal(snapshot.roundingResidueWei, null);
  }));
  it("distinguishes claimed, outstanding refunds and final rounding residue", scenario(1, async f => {
    for (const [signer, value] of [[f.a, 34n], [f.b, 34n], [f.c, 33n]] as const) await sent(f.as(signer).contribute({ value }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    await sent(f.as(f.a).claimRefund());
    const partial = await readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.a.address, 0);
    assert.equal(partial.balanceWei, "48");
    assert.equal(partial.refundPoolWei, "71");
    assert.equal(partial.totalRefundedWei, "23");
    assert.equal(partial.unclaimedRefundWei, "46");
    assert.equal(partial.account.refundClaimed, true);
    assert.equal(partial.account.refundWei, "0");
    assert.equal(partial.roundingResidueWei, null);
    for (const signer of [f.b, f.c]) await sent(f.as(signer).claimRefund());
    const complete = await readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.c.address, 0);
    assert.equal(complete.unclaimedRefundWei, "0");
    assert.equal(complete.roundingResidueWei, "2");
    assert.equal(complete.extraBalanceWei, "0");
  }, 101n));
  it("zero-wei refunds remain claimable by flag and external deposits stay separate", scenario(1, async f => {
    await sent(f.as(f.a).contribute({ value: 1 })); await sent(f.as(f.b).contribute({ value: 3 }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    const forced = await f.ethers.deployContract("ForceEther", [f.address], { value: 17 }); await forced.waitForDeployment();
    const snapshot = await readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.a.address, 0);
    assert.equal(snapshot.account.contributionWei, "1");
    assert.equal(snapshot.account.refundWei, "0");
    assert.equal(snapshot.account.refundClaimed, false);
    assert.equal(snapshot.extraBalanceWei, "17");
    assert.equal(snapshot.unclaimedRefundWei, "2");
    assert.equal(snapshot.roundingResidueWei, null);
  }, 4n));
  it("reads a completed project and zero refundable amount", scenario(0, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawFinal());
    const snapshot = await readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.creator.address, 0);
    assert.equal(snapshot.state, "Completed");
    assert.equal(snapshot.paidOutWei, "10000000000000000000");
    assert.equal(snapshot.unclaimedRefundWei, "0");
    assert.equal(snapshot.balanceWei, "0");
  }));
  it("rejects truncated event history instead of underreporting liabilities", scenario(0, async f => {
    await sent(f.as(f.a).contribute({ value: 100 }));
    const receipt = await sent(f.as(f.b).contribute({ value: 200 }));
    await assert.rejects(readCampaignSnapshot(f.ethers.provider, f.address, f.campaign.interface, f.a.address, receipt.blockNumber), /Event start block omits contributions/);
  }));
  it("rejects an address without contract code", scenario(0, async f => {
    await assert.rejects(readCampaignSnapshot(f.ethers.provider, f.observer.address, f.campaign.interface, f.a.address, 0), /No contract/);
  }));
});
