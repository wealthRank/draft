import assert from "node:assert/strict";
import { Contract, getAddress, type Interface, type InterfaceAbi, type Provider } from "ethers";

const STATES = ["Funding", "Reviewing", "PayoutReady", "Refundable", "Completed"] as const;

/** Read a single confirmed block. Events must start at or before deployment. */
export async function readCampaignSnapshot(
  provider: Provider, address: string, abi: InterfaceAbi | Interface, account: string, fromBlock: number,
) {
  const block = await provider.getBlock("latest");
  assert.ok(block, "Latest block not available");
  assert.ok(Number.isSafeInteger(fromBlock) && fromBlock >= 0 && fromBlock <= block.number, "Invalid event start block");
  assert.notEqual(await provider.getCode(address, block.number), "0x", "No contract at requested address");
  const contract = new Contract(address, abi, provider);
  const atBlock = { blockTag: block.number };
  const [creator, mode, state, goal, d0, d1, d2, raised, paidOut, refundPool, refunded,
    startupClaimed, progressRef, yesWeight, noWeight, claimCount, balance, events] = await Promise.all([
    contract.creator(atBlock), contract.mode(atBlock), contract.state(atBlock), contract.goal(atBlock),
    contract.fundingDeadline(atBlock), contract.submissionDeadline(atBlock), contract.reviewDeadline(atBlock),
    contract.raised(atBlock), contract.paidOut(atBlock), contract.refundPool(atBlock), contract.totalRefunded(atBlock),
    contract.startupClaimed(atBlock), contract.progressRef(atBlock), contract.yesWeight(atBlock), contract.noWeight(atBlock),
    contract.refundClaimCount(atBlock), provider.getBalance(address, block.number),
    contract.queryFilter(contract.filters.Contributed(), fromBlock, block.number),
  ]);
  assert.ok(state >= 0n && state < 5n && (mode === 0n || mode === 1n), "Unexpected campaign enums");
  const deposits = new Map<string, bigint>();
  for (const event of events) {
    const parsed = contract.interface.parseLog(event);
    assert.ok(parsed);
    const supporter = getAddress(parsed.args[0]);
    deposits.set(supporter, (deposits.get(supporter) ?? 0n) + BigInt(parsed.args[1]));
  }
  const supporters = await Promise.all([...deposits].map(async ([supporter, eventAmount]) => {
    const [contribution, refund, voted, claimed] = await Promise.all([
      contract.contributions(supporter, atBlock), contract.quoteRefund(supporter, atBlock),
      contract.hasVoted(supporter, atBlock), contract.hasRefunded(supporter, atBlock),
    ]);
    assert.equal(contribution, eventAmount, "Incomplete or inconsistent contribution event history");
    return { address: supporter, contributionWei: contribution.toString(), refundWei: refund.toString(), voted: Boolean(voted), refundClaimed: Boolean(claimed) };
  }));
  assert.equal([...deposits.values()].reduce((a, b) => a + b, 0n), raised, "Event start block omits contributions");
  const accountAddress = getAddress(account);
  const knownAccount = supporters.find(s => s.address === accountAddress);
  const accountState = knownAccount ?? { address: accountAddress, contributionWei: "0", refundWei: "0", voted: false, refundClaimed: false };
  const unclaimedRefund = supporters.reduce((total, supporter) => total + BigInt(supporter.refundWei), 0n);
  const allClaimed = supporters.every(s => s.refundClaimed);
  const accountedBalance = BigInt(raised) - BigInt(paidOut) - BigInt(refunded);
  assert.ok(balance >= accountedBalance, "Contract balance is below recorded liabilities");
  assert.equal(BigInt(supporters.filter(s => s.refundClaimed).length), claimCount, "Refund claim count mismatch");
  return {
    blockNumber: block.number, blockHash: block.hash, chainTimestamp: block.timestamp,
    address: getAddress(address), creator: getAddress(creator), mode: Number(mode), state: STATES[Number(state)],
    goalWei: goal.toString(), fundingDeadline: d0.toString(), submissionDeadline: d1.toString(), reviewDeadline: d2.toString(),
    raisedWei: raised.toString(), paidOutWei: paidOut.toString(), refundPoolWei: refundPool.toString(),
    totalRefundedWei: refunded.toString(), balanceWei: balance.toString(),
    unclaimedRefundWei: unclaimedRefund.toString(), extraBalanceWei: (balance - accountedBalance).toString(),
    roundingResidueWei: state === 3n && allClaimed ? (refundPool - refunded).toString() : null,
    startupClaimed: Boolean(startupClaimed), progressRef: String(progressRef),
    yesWeightWei: yesWeight.toString(), noWeightWei: noWeight.toString(),
    refundClaimCount: claimCount.toString(), supporters, account: accountState,
  };
}
