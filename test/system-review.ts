import assert from "node:assert/strict";
import { Contract } from "ethers";
import { describe, it } from "mocha";
import { scenario, sent, rejected, received } from "./helpers.js";

describe("Stage 4 system review", function () {
  for (const [approval, expectedState] of [[50n, 3n], [51n, 2n]] as const) {
    it(`odd total 101: ${approval} approval has terminal state ${expectedState}`, scenario(1, async f => {
      await sent(f.as(f.a).contribute({ value: approval }));
      await sent(f.as(f.b).contribute({ value: 101n - approval }));
      await f.at(f.d0); await sent(f.campaign.finalizeFunding());
      await sent(f.campaign.withdrawStartup()); await sent(f.campaign.submitProgress("proof"));
      await sent(f.as(f.a).vote(true)); await f.at(f.d2); await sent(f.campaign.finalizeReview());
      assert.equal(await f.campaign.state(), expectedState);
      await f.accounting();
    }, 101n));
  }
  it("refund rounded to zero can be claimed once without transferring money", scenario(1, async f => {
    await sent(f.as(f.a).contribute({ value: 1 }));
    await sent(f.as(f.b).contribute({ value: 3 }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    assert.equal(await f.campaign.refundPool(), 3n);
    assert.equal(await f.campaign.quoteRefund(f.a.address), 0n);
    await received(f, f.a.address, 0n, () => f.as(f.a).claimRefund());
    assert.equal(await f.campaign.hasRefunded(f.a.address), true);
    await rejected(f.as(f.a).claimRefund.staticCall(), "AlreadyClaimed");
    await received(f, f.b.address, 2n, () => f.as(f.b).claimRefund());
    assert.equal(await f.balance(), 1n); await f.accounting();
  }, 4n));
  it("multiple deposits give one vote with the entire final contribution weight", scenario(1, async f => {
    await sent(f.as(f.a).contribute({ value: 2 })); await sent(f.as(f.a).contribute({ value: 4 }));
    await sent(f.as(f.b).contribute({ value: 4 }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    await sent(f.campaign.submitProgress("proof")); await sent(f.as(f.a).vote(true));
    assert.equal(await f.campaign.yesWeight(), 6n);
    await rejected(f.as(f.a).vote.staticCall(false), "AlreadyVoted");
    await rejected(f.as(f.a).contribute.staticCall({ value: 1 }), "WrongState");
    await f.at(f.d2); await sent(f.campaign.finalizeReview()); await sent(f.campaign.withdrawFinal());
    await f.accounting();
  }, 10n));
  it("last valid submission/vote timestamps are accepted, refundable state blocks further governance", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    await f.connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [f.d1 - 1] });
    await sent(f.campaign.submitProgress("proof"));
    await f.connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [f.d2 - 1] });
    await sent(f.as(f.a).vote(true)); // 50%, second voter cannot get another block before deadline.
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    for (const call of [
      () => f.as(f.a).contribute.staticCall({ value: 1 }), () => f.campaign.finalizeFunding.staticCall(),
      () => f.campaign.withdrawStartup.staticCall(), () => f.campaign.submitProgress.staticCall("new"),
      () => f.as(f.b).vote.staticCall(true), () => f.campaign.finalizeReview.staticCall(),
      () => f.campaign.withdrawFinal.staticCall(),
    ]) await rejected(call(), "WrongState");
    await f.accounting();
  }));
  it("completed A state rejects deposits even if extra funds are offered", scenario(0, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawFinal());
    await rejected(f.as(f.a).contribute.staticCall({ value: 1 }), "WrongState");
    assert.equal(await f.campaign.raised(), f.ethers.parseEther("10")); await f.accounting();
  }));
  it("one refusing supporter cannot block another supporter or settlement", scenario(0, async f => {
    const receiver = await f.ethers.deployContract("PaymentReceiver"); await receiver.waitForDeployment();
    const address = await receiver.getAddress();
    await sent(receiver.execute(f.address, f.campaign.interface.encodeFunctionData("contribute"), { value: 100 }));
    await sent(f.as(f.a).contribute({ value: 200 }));
    await sent(receiver.configure(true, f.ethers.ZeroAddress, "0x", false));
    await f.at(f.d0); await sent(f.as(f.observer).finalizeFunding());
    await rejected(receiver.execute(f.address, f.campaign.interface.encodeFunctionData("claimRefund"), { gasLimit: 1000000 }), "TransferFailed");
    await received(f, f.a.address, 200n, () => f.as(f.a).claimRefund());
    assert.equal(await f.campaign.quoteRefund(address), 100n);
    assert.equal(await f.balance(), 100n); await f.accounting();
  }));
  it("a receiver cannot re-enter a different write entry during startup payment", scenario(1, async f => {
    const receiver = await f.ethers.deployContract("PaymentReceiver"); await receiver.waitForDeployment();
    const address = await receiver.getAddress();
    const deployed = await f.ethers.deployContract("Crowdfunding", [address, 10, f.d0, f.d1, f.d2, 1]); await deployed.waitForDeployment();
    const target = await deployed.getAddress();
    const campaign = new Contract(target, f.campaign.interface, f.a);
    await sent(campaign.contribute({ value: 10 })); await f.at(f.d0); await sent(campaign.finalizeFunding());
    await sent(receiver.configure(false, target, campaign.interface.encodeFunctionData("submitProgress", ["callback"]), false));
    await sent(receiver.execute(target, campaign.interface.encodeFunctionData("withdrawStartup")));
    assert.equal(await receiver.callbackSucceeded(), false);
    assert.equal(await campaign.progressRef(), "");
    assert.equal(await campaign.paidOut(), 3n);
    await sent(receiver.configure(false, f.ethers.ZeroAddress, "0x", false));
    await sent(receiver.execute(target, campaign.interface.encodeFunctionData("submitProgress", ["normal"])));
    assert.equal(await campaign.progressRef(), "normal");
  }));
  it("large integer proportional payments do not overflow intermediate multiplication", scenario(1, async f => {
    // 2^255 * 30 overflows uint256, but Math.mulDiv has a 512-bit intermediate.
    const amount = 1n << 255n;
    await f.connection.provider.request({ method: "hardhat_setBalance", params: [f.a.address, f.ethers.toBeHex(amount + (1n << 100n))] });
    await sent(f.as(f.a).contribute({ value: amount }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding()); await sent(f.campaign.withdrawStartup());
    assert.equal(await f.campaign.paidOut(), amount * 3n / 10n);
    await f.at(f.d2); await sent(f.campaign.finalizeReview());
    const remaining = amount - amount * 3n / 10n;
    assert.equal(await f.campaign.quoteRefund(f.a.address), remaining);
    await received(f, f.a.address, remaining, () => f.as(f.a).claimRefund());
    assert.equal(await f.balance(), 0n); await f.accounting();
  }, 1n << 255n));
});
