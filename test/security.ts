import assert from "node:assert/strict";
import { Contract } from "ethers";
import { describe, it } from "mocha";
import { scenario, sent, rejected } from "./helpers.js";

describe("Payment safety and accounting", function () {
  for (const bubble of [false, true]) {
    it(`T23 rejects a recursive refund, bubble failure=${bubble}`, scenario(0, async f => {
      const receiver = await f.ethers.deployContract("PaymentReceiver");
      await receiver.waitForDeployment();
      const target = await receiver.getAddress();
      const call = f.campaign.interface.encodeFunctionData("claimRefund");
      await sent(receiver.execute(f.address, f.campaign.interface.encodeFunctionData("contribute"), { value: 100 }));
      await f.at(f.d0); await sent(f.campaign.finalizeFunding());
      await sent(receiver.configure(false, f.address, call, bubble));
      if (bubble) {
        await rejected(receiver.execute(f.address, call, { gasLimit: 1000000 }), "TransferFailed");
        assert.equal(await f.campaign.hasRefunded(target), false);
        assert.equal(await f.campaign.totalRefunded(), 0n);
        assert.equal(await f.balance(), 100n);
        await sent(receiver.configure(false, f.ethers.ZeroAddress, "0x", false));
      }
      await sent(receiver.execute(f.address, call));
      assert.equal(await f.balance(target), 100n);
      assert.equal(await receiver.callbackSucceeded(), false);
      assert.equal(await f.campaign.totalRefunded(), 100n);
      assert.equal(await f.campaign.hasRefunded(target), true);
      assert.equal(await f.balance(), 0n); await f.accounting();
    }));
  }
  it("T24 rolls back a refused refund and permits retry", scenario(0, async f => {
    const receiver = await f.ethers.deployContract("PaymentReceiver"); await receiver.waitForDeployment();
    const target = await receiver.getAddress();
    await sent(receiver.execute(f.address, f.campaign.interface.encodeFunctionData("contribute"), { value: 100 }));
    await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await sent(receiver.configure(true, f.ethers.ZeroAddress, "0x", false));
    const data = f.campaign.interface.encodeFunctionData("claimRefund");
    await rejected(receiver.execute(f.address, data, { gasLimit: 1000000 }), "TransferFailed");
    assert.equal(await f.campaign.hasRefunded(target), false);
    assert.equal(await f.campaign.refundClaimCount(), 0n);
    assert.equal(await f.campaign.totalRefunded(), 0n);
    assert.equal(await f.campaign.quoteRefund(target), 100n);
    await sent(receiver.configure(false, f.ethers.ZeroAddress, "0x", false));
    await sent(receiver.execute(f.address, data));
    assert.equal(await f.balance(target), 100n); await f.accounting();
  }));
  for (const mode of [0, 1]) {
    it(`T24 refused creator payment rolls back, mode=${mode}`, scenario(mode, async f => {
      const receiver = await f.ethers.deployContract("PaymentReceiver"); await receiver.waitForDeployment();
      const target = await receiver.getAddress();
      const deployed = await f.ethers.deployContract("Crowdfunding", [target, 100, f.d0, mode ? f.d1 : 0, mode ? f.d2 : 0, mode]);
      await deployed.waitForDeployment();
      const campaign = new Contract(await deployed.getAddress(), f.campaign.interface, f.a);
      const address = await campaign.getAddress();
      await sent(campaign.contribute({ value: 100 }));
      await f.at(f.d0); await sent(campaign.finalizeFunding());
      await sent(receiver.configure(true, f.ethers.ZeroAddress, "0x", false));
      const method = mode ? "withdrawStartup" : "withdrawFinal";
      const data = campaign.interface.encodeFunctionData(method);
      await rejected(receiver.execute(address, data, { gasLimit: 1000000 }), "TransferFailed");
      assert.equal(await campaign.paidOut(), 0n);
      assert.equal(await campaign.state(), mode ? 1n : 2n);
      assert.equal(await campaign.startupClaimed(), false);
      assert.equal(await f.balance(address), 100n);
      await sent(receiver.configure(false, f.ethers.ZeroAddress, "0x", false));
      await sent(receiver.execute(address, data));
      assert.equal(await f.balance(target), mode ? 30n : 100n);
      if (mode) {
        await sent(receiver.execute(address, campaign.interface.encodeFunctionData("submitProgress", ["proof"])));
        await sent(campaign.vote(true));
        await f.at(f.d2); await sent(campaign.finalizeReview());
        await sent(receiver.configure(true, f.ethers.ZeroAddress, "0x", false));
        const finalData = campaign.interface.encodeFunctionData("withdrawFinal");
        await rejected(receiver.execute(address, finalData, { gasLimit: 1000000 }), "TransferFailed");
        assert.equal(await campaign.paidOut(), 30n);
        assert.equal(await campaign.state(), 2n);
        await sent(receiver.configure(false, f.ethers.ZeroAddress, "0x", false));
        await sent(receiver.execute(address, finalData));
        assert.equal(await f.balance(target), 100n);
      }
      assert.equal(await campaign.paidOut(), 100n);
      assert.equal(await f.balance(address), 0n);
    }));
  }
  for (const mode of [0, 1]) {
    it(`T25 extra forced ETH does not increase entitlement, mode=${mode}`, scenario(mode, async f => {
      await f.fund();
      await f.ethers.deployContract("ForceEther", [f.address], { value: 17 });
      assert.equal(await f.balance(), f.ethers.parseEther("10") + 17n);
      assert.equal(await f.campaign.raised(), f.ethers.parseEther("10"));
      await f.at(f.d0); await sent(f.campaign.finalizeFunding());
      if (mode) {
        await sent(f.campaign.withdrawStartup()); await f.at(f.d2); await sent(f.campaign.finalizeReview());
        assert.equal(await f.campaign.refundPool(), f.ethers.parseEther("7"));
        for (const signer of [f.a, f.b, f.c]) await sent(f.as(signer).claimRefund());
      } else await sent(f.campaign.withdrawFinal());
      assert.equal(await f.balance(), 17n); await f.accounting(17n);
    }));
  }
  it("T20 fixed partial refunds are independent of claim order", scenario(1, async f => {
    await f.fund(); await f.at(f.d0); await sent(f.campaign.finalizeFunding());
    await sent(f.campaign.withdrawStartup()); await f.at(f.d2); await sent(f.campaign.finalizeReview());
    const snapshot = await f.connection.provider.request({ method: "evm_snapshot", params: [] });
    for (const signer of [f.a, f.b, f.c]) await sent(f.as(signer).claimRefund());
    assert.equal(await f.campaign.totalRefunded(), f.ethers.parseEther("7"));
    await f.connection.provider.request({ method: "evm_revert", params: [snapshot] });
    for (const [signer, expected] of [[f.c, "1.4"], [f.b, "2.1"], [f.a, "3.5"]] as const) {
      assert.equal(await f.campaign.quoteRefund(signer.address), f.ethers.parseEther(expected));
      await sent(f.as(signer).claimRefund());
    }
    assert.equal(await f.balance(), 0n); await f.accounting();
  }));
  it("T22 zero-value startup does not invoke a refusing receiver", scenario(1, async f => {
    const receiver = await f.ethers.deployContract("PaymentReceiver"); await receiver.waitForDeployment();
    await sent(receiver.configure(true, f.ethers.ZeroAddress, "0x", false));
    const deployed = await f.ethers.deployContract("Crowdfunding", [await receiver.getAddress(), 1, f.d0, f.d1, f.d2, 1]);
    await deployed.waitForDeployment();
    const campaign = new Contract(await deployed.getAddress(), f.campaign.interface, f.a);
    await sent(campaign.contribute({ value: 1 }));
    await f.at(f.d0); await sent(campaign.finalizeFunding());
    await sent(receiver.execute(await campaign.getAddress(), campaign.interface.encodeFunctionData("withdrawStartup")));
    assert.equal(await receiver.receiveCount(), 0n);
    assert.equal(await campaign.startupClaimed(), true);
  }));
});
