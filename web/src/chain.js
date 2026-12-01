import { Contract, getAddress, Interface } from 'ethers';

const names = ['Funding', 'Reviewing', 'PayoutReady', 'Refundable', 'Completed'];
const check = (ok, text) => { if (!ok) throw new Error(text); };
/** Browser snapshot, all reads pinned to the same block; no backend required. */
export async function readSnapshot(provider, config, label, account) {
  check(config.schemaVersion === 1 && config.chainId === 31337, '部署配置格式或链ID不正确，请重新部署。');
  const chain = await provider.getNetwork();
  check(chain.chainId === BigInt(config.chainId), '本地节点网络与部署配置不匹配。');
  const deployment = config.contracts[label];
  const block = await provider.getBlock('latest');
  check(block && deployment.blockNumber <= block.number, '本地链已重启，请重新部署并刷新页面。');
  check(await provider.getCode(deployment.address, block.number) !== '0x', '地址没有合约代码，请重新部署并刷新页面。');
  const contract = new Contract(deployment.address, config.abi, provider);
  const tag = { blockTag: block.number };
  const fields = ['creator', 'mode', 'state', 'goal', 'fundingDeadline', 'submissionDeadline', 'reviewDeadline', 'raised', 'paidOut', 'refundPool', 'totalRefunded', 'startupClaimed', 'progressRef', 'yesWeight', 'noWeight', 'refundClaimCount'];
  const values = await Promise.all(fields.map(key => contract[key](tag)));
  const s = Object.fromEntries(fields.map((key, index) => [key, values[index]]));
  check(s.mode === BigInt(label === 'A' ? 0 : 1) && s.creator === config.creator && s.goal.toString() === config.goalWei && s.fundingDeadline === BigInt(config.fundingDeadline), '部署配置与链上参数不一致，请重新部署。');
  check(s.submissionDeadline === BigInt(deployment.submissionDeadline) && s.reviewDeadline === BigInt(deployment.reviewDeadline), '阶段期限与部署配置不一致。');
  const [logs, balance] = await Promise.all([
    provider.getLogs({ address: deployment.address, fromBlock: deployment.blockNumber, toBlock: block.number }),
    provider.getBalance(deployment.address, block.number),
  ]);
  const iface = new Interface(config.abi), deposits = new Map();
  const events = logs.map(log => {
    const parsed = iface.parseLog(log); check(parsed, '无法解析交易事件。');
    if (parsed.name === 'Contributed') {
      const address = getAddress(parsed.args[0]); deposits.set(address, (deposits.get(address) ?? 0n) + parsed.args[1]);
    }
    return { name: parsed.name, values: [...parsed.args].map(value => String(value)), block: log.blockNumber, hash: log.transactionHash, index: log.index };
  });
  check([...deposits.values()].reduce((a, b) => a + b, 0n) === s.raised, '出资事件不完整，暂停操作。');
  const supporters = await Promise.all([...deposits].map(async ([address, contribution]) => {
    const [recorded, refund, voted, claimed] = await Promise.all([contract.contributions(address, tag), contract.quoteRefund(address, tag), contract.hasVoted(address, tag), contract.hasRefunded(address, tag)]);
    check(recorded === contribution, '事件与出资记账不一致。');
    return { address, contributionWei: recorded.toString(), refundWei: refund.toString(), voted, refundClaimed: claimed };
  }));
  const selected = supporters.find(person => person.address.toLowerCase() === account.toLowerCase()) ?? { address: account, contributionWei: '0', refundWei: '0', voted: false, refundClaimed: false };
  const accounted = s.raised - s.paidOut - s.totalRefunded;
  check(balance >= accounted && BigInt(supporters.filter(person => person.refundClaimed).length) === s.refundClaimCount, '资金核算不一致，暂停操作。');
  return {
    creator: s.creator, mode: Number(s.mode), state: names[Number(s.state)], chainTimestamp: block.timestamp, blockNumber: block.number,
    address: deployment.address, goalWei: s.goal.toString(), raisedWei: s.raised.toString(), paidOutWei: s.paidOut.toString(),
    refundPoolWei: s.refundPool.toString(), totalRefundedWei: s.totalRefunded.toString(), balanceWei: balance.toString(),
    unclaimedRefundWei: supporters.reduce((sum, person) => sum + BigInt(person.refundWei), 0n).toString(),
    extraBalanceWei: (balance - accounted).toString(),
    roundingResidueWei: s.state === 3n && supporters.every(person => person.refundClaimed) ? (s.refundPool - s.totalRefunded).toString() : null,
    fundingDeadline: s.fundingDeadline.toString(), submissionDeadline: s.submissionDeadline.toString(), reviewDeadline: s.reviewDeadline.toString(),
    startupClaimed: s.startupClaimed, progressRef: s.progressRef, yesWeightWei: s.yesWeight.toString(), noWeightWei: s.noWeight.toString(),
    supporters, account: selected, events: events.reverse(),
  };
}
