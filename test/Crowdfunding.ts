import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { scenario, sent, rejected, received } from "./helpers.js";

describe("Core crowdfunding", function () {
  it("T02/T03 accumulates deposits and rejects zero, creator and excess contributions", scenario(0, async f => {
    await sent(f.as(f.a).contribute({ value: f.ethers.parseEther("2") }));
    await sent(f.as(f.a).contribute({ value: f.ethers.parseEther("3") }));
    assert.equal(await f.campaign.raised(), f.ethers.parseEther("5"));
    assert.equal(await f.campaign.contributions(f.a.address), f.ethers.parseEther("5"));
    await rejected(f.as(f.b).contribute.staticCall({ value: 0 }), "ZeroContribution");
    await rejected(f.campaign.contribute.staticCall({ value: 1 }), "Unauthorized");
    await rejected(f.as(f.b).contribute.staticCall({ value: f.ethers.parseEther("6") }), "GoalExceeded");
    assert.equal(await f.balance(), f.ethers.parseEther("5"));
    await f.accounting();
  }));
  it("T04 blocks early settlement and contributions exactly at D0", scenario(0, async f => {
    await rejected(f.campaign.finalizeFunding.staticCall(), "TooEarly");
    await f.at(f.d0);
    await rejected(f.as(f.a).contribute.staticCall({ value: 1 }), "WindowClosed");
    await sent(f.as(f.observer).finalizeFunding());
    await rejected(f.campaign.finalizeFunding.staticCall(), "WrongState");
  }));
  it("T04 a mined transaction at D0 rejects the contribution without changing raised", scenario(0, async f => {
    await f.connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [f.d0] });
    await rejected(f.as(f.a).contribute({ value: 1, gasLimit: 300000 }), "WindowClosed");
    assert.equal(await f.campaign.raised(), 0n);
    assert.equal(await f.balance(), 0n);
    await sent(f.campaign.finalizeFunding());
  }));
  for (const mode of [0, 1]) {
    it(`T05/T19/T26 mode=${mode} failed funding returns exact principal once`, scenario(mode, async f => {
      await sent(f.as(f.a).contribute({ value: f.ethers.parseEther("2") }));
      await sent(f.as(f.b).contribute({ value: f.ethers.parseEther("1") }));
      assert.equal(await f.campaign.quoteRefund(f.a.address), 0n);
      await rejected(f.as(f.a).claimRefund.staticCall(), "WrongState");
      await rejected(f.campaign.withdrawFinal.staticCall(), "WrongState");
      await f.at(f.d0);
      await sent(f.campaign.finalizeFunding());
      assert.equal(await f.campaign.state(), 3n);
      assert.equal(await f.campaign.refundPool(), f.ethers.parseEther("3"));
      await rejected(f.as(f.observer).claimRefund.staticCall(), "NoContribution");
      await received(f, f.a.address, f.ethers.parseEther("2"), () => f.as(f.a).claimRefund());
      await rejected(f.as(f.a).claimRefund.staticCall(), "AlreadyClaimed");
      assert.equal(await f.campaign.quoteRefund(f.a.address), 0n);
      await received(f, f.b.address, f.ethers.parseEther("1"), () => f.as(f.b).claimRefund());
      assert.equal(await f.balance(), 0n);
      assert.equal(await f.campaign.totalRefunded(), f.ethers.parseEther("3"));
      assert.equal(await f.campaign.refundClaimCount(), 2n);
      await f.accounting();
    }));
  }
  it("T06 handles an empty failed campaign without division by zero", scenario(0, async f => {
    await f.at(f.d0);
    await sent(f.campaign.finalizeFunding());
    assert.equal(await f.campaign.quoteRefund(f.a.address), 0n);
    assert.equal(await f.campaign.refundPool(), 0n);
    await f.accounting();
  }));
  it("T07/T08/T26 A pays the creator exactly once only after deadline", scenario(0, async f => {
    await f.fund();
    await rejected(f.campaign.finalizeFunding.staticCall(), "TooEarly");
    await f.at(f.d0);
    await sent(f.as(f.observer).finalizeFunding());
    assert.equal(await f.campaign.state(), 2n);
    await rejected(f.as(f.a).withdrawFinal.staticCall(), "Unauthorized");
    await received(f, f.creator.address, f.ethers.parseEther("10"), () => f.campaign.withdrawFinal());
    assert.equal(await f.campaign.state(), 4n);
    assert.equal(await f.campaign.paidOut(), f.ethers.parseEther("10"));
    await rejected(f.campaign.withdrawFinal.staticCall(), "WrongState");
    await rejected(f.as(f.a).claimRefund.staticCall(), "WrongState");
    await f.accounting();
  }));
});

describe("Staged governance", function () {
  it("T08 A rejects all staged-only operations", scenario(0, async f => {
    for (const call of [
      () => f.campaign.withdrawStartup.staticCall(), () => f.campaign.submitProgress.staticCall("proof"),
      () => f.as(f.a).vote.staticCall(true), () => f.campaign.finalizeReview.staticCall(),
    ]) await rejected(call(), "WrongMode");
  }));
  it("T09/T10/T11 guards startup, progress and voting permissions and duplicate calls", scenario(1, async f => {
    await rejected(f.campaign.withdrawStartup.staticCall(), "WrongState");
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await rejected(f.campaign.submitProgress.staticCall("proof"), "StartupNotClaimed");
    await rejected(f.as(f.a).vote.staticCall(true), "NoProgress");
    await rejected(f.as(f.a).withdrawStartup.staticCall(), "Unauthorized");
    await received(f, f.creator.address, f.ethers.parseEther("3"), () => f.campaign.withdrawStartup());
    assert.equal(await f.campaign.startupClaimed(), true);
    await rejected(f.campaign.withdrawStartup.staticCall(), "AlreadyClaimed");
    await rejected(f.as(f.a).submitProgress.staticCall("proof"), "Unauthorized");
    for (const text of ["", "x".repeat(513), "中".repeat(171)]) {
      await rejected(f.campaign.submitProgress.staticCall(text), "InvalidProgress");
    }
    const proof = "x".repeat(512);
    await sent(f.campaign.submitProgress(proof));
    assert.equal(await f.campaign.progressRef(), proof);
    await rejected(f.campaign.submitProgress.staticCall("changed"), "AlreadySubmitted");
    await rejected(f.as(f.observer).vote.staticCall(true), "NoContribution");
    await sent(f.as(f.a).vote(false));
    await rejected(f.as(f.a).vote.staticCall(true), "AlreadyVoted");
    assert.equal(await f.campaign.yesWeight(), 0n);
    assert.equal(await f.campaign.noWeight(), f.ethers.parseEther("5"));
    await f.accounting();
  }));
  it("T12 exactly 50% approval fails and refunds the remaining seven", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await sent(f.campaign.withdrawStartup()); await sent(f.campaign.submitProgress("proof"));
    await sent(f.as(f.a).vote(true));
    await f.at(f.d2); await sent(f.as(f.observer).finalizeReview());
    assert.equal(await f.campaign.state(), 3n);
    assert.equal(await f.campaign.refundPool(), f.ethers.parseEther("7"));
    await rejected(f.campaign.withdrawFinal.staticCall(), "WrongState");
    await f.accounting();
  }));
  it("T13/T17/T26 70% approval pays seven only after D2", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await sent(f.campaign.withdrawStartup()); await sent(f.campaign.submitProgress("proof"));
    await sent(f.as(f.a).vote(true)); await sent(f.as(f.b).vote(false)); await sent(f.as(f.c).vote(true));
    assert.equal(await f.campaign.yesWeight(), f.ethers.parseEther("7"));
    assert.equal(await f.campaign.noWeight(), f.ethers.parseEther("3"));
    await rejected(f.campaign.finalizeReview.staticCall(), "TooEarly");
    await rejected(f.campaign.withdrawFinal.staticCall(), "WrongState");
    await f.at(f.d2); await sent(f.as(f.observer).finalizeReview());
    assert.equal(await f.campaign.state(), 2n);
    await rejected(f.campaign.finalizeReview.staticCall(), "WrongState");
    await rejected(f.as(f.a).withdrawFinal.staticCall(), "Unauthorized");
    await received(f, f.creator.address, f.ethers.parseEther("7"), () => f.campaign.withdrawFinal());
    assert.equal(await f.campaign.paidOut(), f.ethers.parseEther("10"));
    assert.equal(await f.campaign.state(), 4n);
    await rejected(f.campaign.withdrawFinal.staticCall(), "WrongState");
    await f.accounting();
  }));
  for (const proof of [false, true]) {
    it(`T14/T20/T26 no votes, progress=${proof}: fixed pro-rata refunds in reverse order`, scenario(1, async f => {
      await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
      await sent(f.campaign.withdrawStartup());
      if (proof) await sent(f.campaign.submitProgress("proof"));
      await f.at(f.d2); await sent(f.campaign.finalizeReview());
      for (const [signer, expected] of [[f.c, "1.4"], [f.a, "3.5"], [f.b, "2.1"]] as const) {
        assert.equal(await f.campaign.quoteRefund(signer.address), f.ethers.parseEther(expected));
        await received(f, signer.address, f.ethers.parseEther(expected), () => f.as(signer).claimRefund());
        assert.equal(await f.campaign.hasRefunded(signer.address), true);
        await f.accounting();
      }
      assert.equal(await f.campaign.totalRefunded(), f.ethers.parseEther("7"));
      assert.equal(await f.balance(), 0n);
    }));
  }
  for (const late of [false, true]) {
    it(`T15/T18 unclaimed startup refunds all ten, late funding settlement=${late}`, scenario(1, async f => {
      await f.fund(); await f.at(late ? f.d2 : f.d0);
      await sent(f.as(f.observer).finalizeFunding());
      if (!late) await f.at(f.d2);
      await sent(f.as(f.observer).finalizeReview());
      assert.equal(await f.campaign.refundPool(), f.ethers.parseEther("10"));
      for (const [signer, expected] of [[f.a, "5"], [f.b, "3"], [f.c, "2"]] as const) {
        await received(f, signer.address, f.ethers.parseEther(expected), () => f.as(signer).claimRefund());
      }
      assert.equal(await f.balance(), 0n); await f.accounting();
    }));
  }
  it("T16 closes startup and submission at D1 and voting at D2", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    const snapshot = await f.connection.provider.request({ method: "evm_snapshot", params: [] });
    await f.at(f.d1);
    await rejected(f.campaign.withdrawStartup.staticCall(), "WindowClosed");
    await f.connection.provider.request({ method: "evm_revert", params: [snapshot] });
    await sent(f.campaign.withdrawStartup());
    const second = await f.connection.provider.request({ method: "evm_snapshot", params: [] });
    await f.at(f.d1);
    await rejected(f.campaign.submitProgress.staticCall("proof"), "WindowClosed");
    await f.connection.provider.request({ method: "evm_revert", params: [second] });
    await sent(f.campaign.submitProgress("proof"));
    await f.at(f.d2);
    await rejected(f.as(f.a).vote.staticCall(true), "WindowClosed");
    await sent(f.campaign.finalizeReview());
  }));
  it("T21 exposes two wei rounding residue without changing any share", scenario(1, async f => {
    for (const [signer, amount] of [[f.a, 34n], [f.b, 34n], [f.c, 33n]] as const) await sent(f.as(signer).contribute({ value: amount }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    assert.equal(await f.campaign.paidOut(), 30n);
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    assert.equal(await f.campaign.refundPool(), 71n);
    for (const signer of [f.a, f.b, f.c]) {
      assert.equal(await f.campaign.quoteRefund(signer.address), 23n);
      await received(f, signer.address, 23n, () => f.as(signer).claimRefund());
    }
    assert.equal(await f.campaign.totalRefunded(), 69n);
    assert.equal(await f.balance(), 2n); await f.accounting();
  }, 101n));
  it("T22 records a zero startup and still allows review", scenario(1, async f => {
    await sent(f.as(f.a).contribute({ value: 1 }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    assert.equal(await f.campaign.startupClaimed(), true);
    assert.equal(await f.campaign.paidOut(), 0n);
    await sent(f.campaign.submitProgress("proof")); await sent(f.as(f.a).vote(true));
    await f.at(f.d2); await sent(f.campaign.finalizeReview()); await sent(f.campaign.withdrawFinal());
    assert.equal(await f.campaign.paidOut(), 1n); await f.accounting();
  }, 1n));
});
