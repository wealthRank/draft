import assert from "node:assert/strict";
import { Contract, id, type ContractTransactionResponse } from "ethers";
import { network } from "hardhat";

export async function setup(mode = 0, goal = 10000000000000000000n) {
  const connection = await network.create();
  const { ethers } = connection;
  const [creator, a, b, c, observer] = await ethers.getSigners();
  const latest = await ethers.provider.getBlock("latest");
  assert.ok(latest);
  const d0 = latest.timestamp + 1000;
  const d1 = d0 + 300;
  const d2 = d0 + 700;
  const factory = await ethers.getContractFactory("Crowdfunding");
  const deployed = await factory.deploy(creator.address, goal, d0, mode ? d1 : 0, mode ? d2 : 0, mode);
  await deployed.waitForDeployment();
  const address = await deployed.getAddress();
  const campaign = new Contract(address, factory.interface, creator);
  const as = (signer: typeof creator) => new Contract(address, factory.interface, signer);
  const balance = async (account = address): Promise<bigint> => BigInt(await connection.provider.request({ method: "eth_getBalance", params: [account, "latest"] }) as string);
  const at = async (timestamp: number) => {
    await connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [timestamp] });
    await connection.provider.request({ method: "evm_mine", params: [] });
  };
  const fund = async () => {
    await sent(as(a).contribute({ value: 5000000000000000000n }));
    await sent(as(b).contribute({ value: 3000000000000000000n }));
    await sent(as(c).contribute({ value: 2000000000000000000n }));
  };
  const accounting = async (extra = 0n) => {
    assert.equal(await campaign.raised(), await campaign.paidOut() + await campaign.totalRefunded() + await balance() - extra);
  };
  return { connection, ethers, creator, a, b, c, observer, campaign, address, as, balance, at, fund, accounting, d0, d1, d2 };
}
export type Fixture = Awaited<ReturnType<typeof setup>>;
export function scenario(mode: number, body: (f: Fixture) => Promise<void>, goal?: bigint) {
  return async () => {
    const f = await setup(mode, goal);
    try { await body(f); } finally { await f.connection.close(); }
  };
}
export async function sent(promise: Promise<ContractTransactionResponse>) {
  const receipt = await (await promise).wait();
  assert.ok(receipt && receipt.status === 1);
  return receipt;
}
export async function rejected(promise: Promise<unknown>, error: string) {
  await assert.rejects(promise, (reason: unknown) => {
    const message = String(reason);
    const encoded = message.match(/unrecognized custom error \(return data: (0x[0-9a-f]+)\)/i);
    if (encoded) assert.equal(encoded[1].toLowerCase(), id(`${error}()`).slice(0, 10).toLowerCase());
    else assert.match(message, new RegExp(error));
    return true;
  });
}
export async function received(f: Fixture, account: string, amount: bigint, action: () => Promise<ContractTransactionResponse>) {
  const before = await f.balance(account);
  const receipt = await sent(action());
  assert.equal(await f.balance(account) - before + receipt.fee, amount);
}
