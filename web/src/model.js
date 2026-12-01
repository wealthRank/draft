import { Interface, parseEther } from 'ethers';

const actions = ['contribute', 'finalizeFunding', 'withdrawStartup', 'submitProgress', 'vote', 'finalizeReview', 'withdrawFinal', 'claimRefund'];
export function permissions(s, ready) {
  const p = Object.fromEntries(actions.map(key => [key, false]));
  if (!s || !ready) return p;
  const t = BigInt(s.chainTimestamp), creator = s.account.address.toLowerCase() === s.creator.toLowerCase();
  const staged = s.mode === 1 && s.state === 'Reviewing';
  p.contribute = s.state === 'Funding' && t < BigInt(s.fundingDeadline) && !creator && BigInt(s.raisedWei) < BigInt(s.goalWei);
  p.finalizeFunding = s.state === 'Funding' && t >= BigInt(s.fundingDeadline);
  p.withdrawStartup = staged && creator && t < BigInt(s.submissionDeadline) && !s.startupClaimed;
  p.submitProgress = staged && creator && t < BigInt(s.submissionDeadline) && s.startupClaimed && !s.progressRef;
  p.vote = staged && !!s.progressRef && t < BigInt(s.reviewDeadline) && BigInt(s.account.contributionWei) > 0n && !s.account.voted;
  p.finalizeReview = staged && t >= BigInt(s.reviewDeadline);
  p.withdrawFinal = s.state === 'PayoutReady' && creator;
  p.claimRefund = s.state === 'Refundable' && BigInt(s.account.contributionWei) > 0n && !s.account.refundClaimed;
  return p;
}
export function amountWei(text, remaining) {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(text.trim())) throw new Error('请输入最多18位小数的普通金额');
  const amount = parseEther(text.trim());
  if (amount <= 0n) throw new Error('出资金额必须大于0');
  if (amount > remaining) throw new Error('金额超过项目剩余募集额度');
  return amount;
}
export function validProgress(text) { return new TextEncoder().encode(text).length >= 1 && new TextEncoder().encode(text).length <= 512; }
export function displayTime(value) {
  const n = BigInt(value);
  if (n === 0n) return '不适用';
  if (n > 8640000000000n || n < 0n) return '时间超出可显示范围';
  return new Date(Number(n) * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}
const errors = {
  WrongState: '项目阶段已变化，请刷新后重试。', WrongMode: '当前模式不支持此操作。', Unauthorized: '当前账户没有此操作权限。',
  TooEarly: '尚未到结算时间。', WindowClosed: '操作期限已结束。', ZeroContribution: '出资金额必须大于0。', GoalExceeded: '金额超过剩余募集额度。',
  AlreadyClaimed: '该款项已领取，请刷新状态。', NoContribution: '当前账户没有出资。', TransferFailed: '收款方拒收或转账失败，资金记录已回退。',
  StartupNotClaimed: '请先领取启动资金。', InvalidProgress: '说明必须为1—512字节。', AlreadySubmitted: '说明已经提交，不能修改。',
  NoProgress: '发起人尚未提交说明。', AlreadyVoted: '当前账户已经投票。', ReentrancyGuardReentrantCall: '合约阻止了重复回调。',
};
const errorInterface = new Interface(Object.keys(errors).map(name => `error ${name}()`));
export function messageFor(error) {
  if (error?.code === 4001 || error?.code === 'ACTION_REJECTED' || error?.info?.error?.code === 4001) return '你已拒绝钱包签名，未执行交易。';
  const data = error?.data ?? error?.info?.error?.data?.data ?? error?.info?.error?.data;
  if (typeof data === 'string') {
    try { const parsed = errorInterface.parseError(data); if (parsed && errors[parsed.name]) return errors[parsed.name]; } catch { /* not a contract error */ }
  }
  if (['NETWORK_ERROR', 'SERVER_ERROR', 'TIMEOUT', 'UNKNOWN_ERROR'].includes(error?.code)) return '网络连接异常，请检查本地节点与钱包网络后刷新。';
  return error?.shortMessage ?? error?.message ?? '操作失败，请刷新后重试。';
}
