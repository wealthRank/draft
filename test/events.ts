import assert from "node:assert/strict";
import type { ContractTransactionReceipt } from "ethers";
import { describe, it } from "mocha";
import { scenario, sent, type Fixture } from "./helpers.js";

function check(f: Fixture, receipt: ContractTransactionReceipt, name: string, expected: readonly unknown[]) {
  const events = receipt.logs.flatMap(log => {
    if (log.address !== f.address) return [];
    const parsed = f.campaign.interface.parseLog(log);
    return parsed?.name === name ? [parsed] : [];
  });
  assert.equal(events.length, 1, `Expected one ${name} event`);
  assert.deepEqual([...events[0].args], expected);
}

describe("Consumer-visible transaction events", function () {
  it("reports the exact actors and amounts throughout approved staged payout", scenario(1, async f => {
    const receipt = await sent(f.as(f.a).contribute({ value: f.ethers.parseEther("10") }));
    check(f, receipt, "Contributed", [f.a.address, f.ethers.parseEther("10")]);
    await f.at(f.d0);
    check(f, await sent(f.campaign.finalizeFunding()), "FundingFinalized", [1n, f.ethers.parseEther("10")]);
    check(f, await sent(f.campaign.withdrawStartup()), "StartupWithdrawn", [f.creator.address, f.ethers.parseEther("3")]);
    check(f, await sent(f.campaign.submitProgress("proof")), "ProgressSubmitted", ["proof"]);
    check(f, await sent(f.as(f.a).vote(true)), "Voted", [f.a.address, true, f.ethers.parseEther("10")]);
    await f.at(f.d2);
    check(f, await sent(f.campaign.finalizeReview()), "ReviewFinalized", [true, 0n]);
    check(f, await sent(f.campaign.withdrawFinal()), "FinalWithdrawn", [f.creator.address, f.ethers.parseEther("7")]);
    await f.accounting();
  }));
  it("reports rejected review and actual refund amount", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await sent(f.campaign.withdrawStartup()); await f.at(f.d2);
    check(f, await sent(f.campaign.finalizeReview()), "ReviewFinalized", [false, f.ethers.parseEther("7")]);
    check(f, await sent(f.as(f.a).claimRefund()), "RefundClaimed", [f.a.address, f.ethers.parseEther("3.5")]);
    await f.accounting();
  }));
});
