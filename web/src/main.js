import { BrowserProvider, JsonRpcProvider, Contract, ZeroAddress, formatEther } from 'ethers';
import { permissions, amountWei, validProgress, displayTime, messageFor } from './model.js';
import { readSnapshot } from './chain.js';
import './style.css';

document.querySelector('#app').innerHTML = `
<header class="topbar"><a class="brand" href="/" aria-label="共创首页"><span class="brand-icon">共</span><span>共创 <small>众筹机制实验室</small></span></a><span class="network"><i></i> 本地测试 · 31337</span></header>
<main>
  <section class="intro"><div><p class="eyebrow">互联网金融 · 课程项目</p><h1>让创意起步，<br/>让资金有据可循。</h1><p class="lede">比较一次性拨款与两阶段拨款，观察资金如何募集、释放与退回。</p></div><aside class="intro-note"><span>01 / 02</span><p>同一个项目<br/><strong>两种资金规则</strong></p><small>仅使用本地测试 ETH</small></aside></section>
  <section class="toolbar" aria-label="项目与钱包"><div class="mode-tabs" role="group" aria-label="选择众筹模式"><button id="mode-a" aria-pressed="true">A · 一次性拨款</button><button id="mode-b" aria-pressed="false">B · 两阶段拨款</button></div><div class="wallet"><span id="wallet-state">只读浏览</span><button id="connect" class="dark">连接钱包</button><button id="refresh" class="outline">刷新状态</button></div></section>
  <p id="notice" role="status" aria-live="polite">正在连接本地链…</p>
  <div class="grid">
    <section class="panel project"><div class="panel-top"><span class="section-no">01 / 项目概况</span><span id="state" class="badge">读取中</span></div><h2>校园创意工具包</h2><p id="rule" class="muted">一次性拨款：募集成功后，发起人领取全部资金。</p><div class="funding"><strong id="raised">—</strong><span>测试 ETH / 目标 <b id="goal">—</b></span></div><div class="progress-track"><div id="funding-bar"></div></div><p id="phase-hint" class="hint">正在读取项目状态</p><dl class="facts"><div><dt>募集截止</dt><dd id="deadline">—</dd></div><div><dt>材料提交截止</dt><dd id="submit-deadline">—</dd></div><div><dt>投票截止</dt><dd id="review-deadline">—</dd></div><div><dt>当前链上时间</dt><dd id="chain-time">—</dd></div><div><dt>发起人</dt><dd id="creator" class="address">—</dd></div><div><dt>合约地址</dt><dd id="contract" class="address">—</dd></div></dl><div class="rule-note">演示规则固定：达到目标仍需等待募集到期；到期后需要手动结算。</div></section>
    <section class="panel"><div class="panel-top"><span class="section-no">02 / 我的参与</span><span id="role" class="muted">未连接</span></div><h2>支持这个创意</h2><p class="muted">累计出资决定投票权重。回报交付由项目方负责。</p><label for="amount">出资金额 <span>测试 ETH</span></label><div class="amount-row"><input id="amount" type="text" inputmode="decimal" value="1" autocomplete="off"/><button id="contribute" class="dark" disabled>确认出资</button></div><p id="amount-help" class="hint">请连接支持者钱包后出资。</p><div class="my-stats"><div><span>我的累计出资</span><strong id="my-contribution">—</strong></div><div><span>我的可领取退款</span><strong id="my-refund">—</strong></div></div><p id="my-flags" class="hint">尚未连接钱包</p><button id="claimRefund" class="wide outline" disabled>领取我的退款</button><div class="divider"></div><h3>项目结算</h3><p class="hint">任何账户均可在到期后触发结算，资金仍按预设规则分配。</p><div class="button-row"><button id="finalizeFunding" class="outline" disabled>结算募集</button><button id="withdrawFinal" class="outline" disabled>领取全部可拨款</button></div><p id="final-amount" class="hint">可拨款金额：—</p></section>
    <section class="panel governance"><div class="panel-top"><span class="section-no">03 / 阶段治理</span><span id="stage-label" class="muted">A 模式无需投票</span></div><h2>先启动，再决定下一步</h2><p id="governance-rule" class="muted">切换至 B 模式查看阶段治理。B 模式先拨付30%，其余70%需投票批准。</p><div class="milestones"><span>募集成功</span><span>30% 启动</span><span>说明与投票</span><span>70% 尾款</span></div><button id="withdrawStartup" class="outline" disabled>领取30%启动资金</button><label for="proof">提交阶段进展 <span id="proof-count">0 / 512 字节</span></label><textarea id="proof" rows="3" placeholder="发起人填写进展说明或材料路径，提交后不可修改。"></textarea><button id="submitProgress" class="outline" disabled>提交进展说明</button><div class="submitted"><span class="hint">链上进展说明</span><p id="progress-proof">尚未提交</p></div><div class="votes"><span>赞成权重 <strong id="yes">—</strong></span><span>反对权重 <strong id="no">—</strong></span></div><p class="hint">赞成必须严格超过全部出资的50%，并等待投票截止。未投票不计入赞成。</p><div class="button-row"><button id="vote-yes" class="dark" disabled>赞成拨付尾款</button><button id="vote-no" class="outline" disabled>反对拨付尾款</button><button id="finalizeReview" class="outline" disabled>结算第二阶段</button></div></section>
    <section class="panel ledger"><div class="panel-top"><span class="section-no">04 / 资金记录</span><span id="block" class="muted">—</span></div><h2>每一笔，都能核对</h2><div class="ledger-grid"><div><span>累计已拨付</span><strong id="paid">—</strong></div><div><span>累计已退款</span><strong id="refunded">—</strong></div><div><span>合约实际余额</span><strong id="balance">—</strong></div><div><span>待领取退款</span><strong id="outstanding">—</strong></div><div><span>固定退款池</span><strong id="pool">—</strong></div><div><span>最终舍入余款</span><strong id="residue">—</strong></div></div><p id="extra" class="hint">额外转入余额：—</p><div class="divider"></div><h3>链上事件</h3><p class="hint">按最新事件排序，金额单位为测试 ETH。交易哈希可展开核对。</p><ol id="events" class="event-list"><li>尚未读取事件</li></ol></section>
  </div><footer>本地教学原型 · 材料真实性由参与者判断，投票不保证实际交付。<span>所有金额均为测试 ETH</span></footer>
</main>`;

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const rpc = new JsonRpcProvider('http://127.0.0.1:8545', 31337, { cacheTimeout: -1, batchMaxCount: 50 });
let config, snapshot, signer, walletProvider, account = ZeroAddress, label = 'A', busy = false, loading = false, generation = 0;
const short = address => `${address.slice(0, 6)}…${address.slice(-4)}`;
const eth = wei => formatEther(BigInt(wei));
function notice(message, bad = false) { text('notice', message); $('notice').classList.toggle('error', bad); }
function disableActions() {
  for (const id of ['contribute', 'claimRefund', 'finalizeFunding', 'withdrawFinal', 'withdrawStartup', 'submitProgress', 'vote-yes', 'vote-no', 'finalizeReview']) $(id).disabled = true;
}
function controls() {
  const p = permissions(snapshot, !!signer && !busy && !loading);
  for (const id of ['claimRefund', 'finalizeFunding', 'withdrawFinal', 'withdrawStartup', 'finalizeReview']) $(id).disabled = !p[id];
  $('vote-yes').disabled = $('vote-no').disabled = !p.vote;
  $('submitProgress').disabled = !p.submitProgress || !validProgress($('proof').value);
  let valid = false;
  if (p.contribute) {
    try { amountWei($('amount').value, BigInt(snapshot.goalWei) - BigInt(snapshot.raisedWei)); valid = true; }
    catch (e) { text('amount-help', e.message); }
  }
  $('contribute').disabled = !p.contribute || !valid;
  if (p.contribute && valid) text('amount-help', `剩余可募集 ${eth(BigInt(snapshot.goalWei) - BigInt(snapshot.raisedWei))} 测试 ETH`);
  else if (!p.contribute) text('amount-help', !signer ? '请连接正确网络的支持者钱包后出资。' : '当前身份或项目阶段不允许出资。');
  text('proof-count', `${new TextEncoder().encode($('proof').value).length} / 512 字节`);
  for (const id of ['mode-a', 'mode-b', 'connect', 'refresh']) $(id).disabled = busy || loading;
}
function clear() {
  snapshot = null; disableActions();
  for (const id of ['raised','goal','deadline','submit-deadline','review-deadline','chain-time','creator','contract','my-contribution','my-refund','paid','refunded','balance','outstanding','pool','residue','yes','no','block','final-amount','extra']) text(id, '—');
  text('state','读取中'); text('phase-hint','正在读取当前项目…'); text('my-flags','读取中'); text('progress-proof','尚未读取');
  $('events').replaceChildren(); $('funding-bar').style.width = '0%';
}
const eventNames = { Contributed: '出资', FundingFinalized: '募集结算', StartupWithdrawn: '启动资金拨付', ProgressSubmitted: '进展说明提交', Voted: '投票', ReviewFinalized: '第二阶段结算', FinalWithdrawn: '最终拨款', RefundClaimed: '退款领取' };
function eventSummary(event) {
  const v = event.values;
  if (['Contributed','StartupWithdrawn','FinalWithdrawn','RefundClaimed'].includes(event.name)) return `${short(v[0])} · ${eth(v[1])} ETH`;
  if (event.name === 'Voted') return `${short(v[0])} · ${v[1] === 'true' ? '赞成' : '反对'} · ${eth(v[2])} ETH权重`;
  if (event.name === 'ReviewFinalized') return `${v[0] === 'true' ? '通过' : '未通过'} · 退款池 ${eth(v[1])} ETH`;
  if (event.name === 'FundingFinalized') return `已筹 ${eth(v[1])} ETH`;
  return '材料已记录在链上';
}
function render() {
  const s = snapshot;
  const states = { Funding: '募集进行中', Reviewing: '阶段审阅中', PayoutReady: '等待领取拨款', Refundable: '退款开放', Completed: '拨款完成' };
  const expired = s.state === 'Funding' && BigInt(s.chainTimestamp) >= BigInt(s.fundingDeadline);
  const allRefunded = s.state === 'Refundable' && s.supporters.every(person => person.refundClaimed);
  text('state', expired ? '已到期 · 等待结算' : allRefunded ? '退款已完成' : states[s.state]);
  text('rule', s.mode === 0 ? '一次性拨款：募集达标且到期结算后，发起人领取全部资金。' : '两阶段拨款：先拨付30%；尾款需超过50%出资权重赞成。');
  text('raised', eth(s.raisedWei)); text('goal', eth(s.goalWei));
  $('funding-bar').style.width = `${Number(BigInt(s.raisedWei) * 10000n / BigInt(s.goalWei)) / 100}%`;
  text('phase-hint', expired ? '期限已到，请连接钱包点击“结算募集”。' : s.state === 'Reviewing' && BigInt(s.chainTimestamp) >= BigInt(s.reviewDeadline) ? '投票已到期，请手动结算第二阶段。' : '链上规则执行；所有出资和领取均需交易确认。');
  for (const [id, key] of [['deadline','fundingDeadline'],['submit-deadline','submissionDeadline'],['review-deadline','reviewDeadline']]) text(id, displayTime(s[key]));
  text('chain-time', displayTime(String(s.chainTimestamp)));
  text('creator', s.creator); text('contract', s.address); text('block', `区块 #${s.blockNumber}`);
  text('role', account === ZeroAddress ? '只读观察者' : account.toLowerCase() === s.creator.toLowerCase() ? '发起人' : BigInt(s.account.contributionWei) > 0n ? '支持者' : '未出资账户');
  text('my-contribution', `${eth(s.account.contributionWei)} ETH`); text('my-refund', `${eth(s.account.refundWei)} ETH`);
  text('my-flags', account === ZeroAddress ? '连接钱包后显示个人记录。' : `投票：${s.account.voted ? '已投票' : '未投票'} · 退款：${s.account.refundClaimed ? '已领取' : '未领取'}${s.state === 'Refundable' && BigInt(s.account.contributionWei) > 0n && !s.account.refundClaimed && s.account.refundWei === '0' ? '（取整为0，仍可记录领取）' : ''}`);
  text('final-amount', `可拨款金额：${s.state === 'PayoutReady' ? eth(BigInt(s.raisedWei) - BigInt(s.paidOutWei)) : '0.0'} 测试 ETH`);
  text('stage-label', s.mode ? s.startupClaimed ? '启动款已领取' : '启动款未领取' : 'A 模式无需投票');
  text('governance-rule', s.mode ? '启动资金为募集总额的30%。提交说明并获得严格过半赞成后，尾款在到期结算后开放领取。' : '切换至 B 模式查看阶段治理。B 模式先拨付30%，其余70%需投票批准。');
  text('progress-proof', s.progressRef || '尚未提交');
  const percent = value => BigInt(s.raisedWei) > 0n ? `${Number(BigInt(value) * 10000n / BigInt(s.raisedWei)) / 100}%` : '0%';
  text('yes', `${percent(s.yesWeightWei)} / ${eth(s.yesWeightWei)} ETH`); text('no', `${percent(s.noWeightWei)} / ${eth(s.noWeightWei)} ETH`);
  for (const [id, key] of [['paid','paidOutWei'],['refunded','totalRefundedWei'],['balance','balanceWei'],['outstanding','unclaimedRefundWei'],['pool','refundPoolWei']]) text(id, `${eth(s[key])} ETH`);
  text('residue', s.roundingResidueWei === null ? '退款完成后确定' : `${s.roundingResidueWei} wei`);
  text('extra', `额外转入余额：${eth(s.extraBalanceWei)} ETH（不计入业务份额）`);
  $('events').replaceChildren();
  for (const event of s.events.slice(0, 40)) {
    const li = document.createElement('li'), details = document.createElement('details'), summary = document.createElement('summary'), small = document.createElement('small');
    summary.textContent = `${eventNames[event.name] ?? event.name} · ${eventSummary(event)}`;
    small.textContent = `区块 ${event.block} · ${event.hash}`; details.append(summary, small); li.append(details); $('events').append(li);
  }
  if (!s.events.length) { const li = document.createElement('li'); li.textContent = '尚无业务事件。'; $('events').append(li); }
}
async function refresh(showNotice = true) {
  const version = ++generation, selected = label;
  loading = true; clear(); controls();
  try {
    if (showNotice) notice('正在同步链上状态…');
    const response = await fetch('/deployment.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('尚无部署配置。请先运行 npm run deploy:local。');
    const loaded = await response.json();
    if (version !== generation) return;
    let walletIssue = '';
    if (window.ethereum && account !== ZeroAddress) {
      const [chainId, accounts] = await Promise.all([window.ethereum.request({ method: 'eth_chainId' }), window.ethereum.request({ method: 'eth_accounts' })]);
      if (version !== generation) return;
      signer = null;
      if (BigInt(chainId) !== BigInt(loaded.chainId)) walletIssue = '钱包网络错误：请切换到本地链31337。当前仅可只读查看。';
      else if (!accounts.length) { account = ZeroAddress; walletIssue = '钱包已断开，当前只读。'; }
      else {
        account = accounts[0]; walletProvider = new BrowserProvider(window.ethereum, 'any', { cacheTimeout: -1 });
        signer = await walletProvider.getSigner(account);
      }
    }
    if (version !== generation) return;
    const current = await readSnapshot(rpc, loaded, selected, account);
    if (version !== generation) return;
    config = loaded; snapshot = current; render();
    text('wallet-state', account === ZeroAddress ? '只读浏览' : short(account));
    text('connect', account === ZeroAddress ? '连接钱包' : '重新连接');
    if (walletIssue) notice(walletIssue, true);
    else if (showNotice) notice(`已同步区块 #${current.blockNumber} · 交易需钱包签名。`);
  } catch (error) {
    if (version !== generation) return;
    signer = null; clear(); text('state','连接异常'); notice(messageFor(error), true);
  } finally { if (version === generation) { loading = false; controls(); } }
}
async function connect() {
  if (!window.ethereum) { notice('未检测到 MetaMask。可以继续只读浏览；如需交易，请在浏览器安装并连接 MetaMask。', true); return; }
  busy = true; controls();
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    account = accounts[0] ?? ZeroAddress; await refresh();
  } catch (error) { notice(messageFor(error), true); }
  finally { busy = false; controls(); }
}
async function transact(method, args = [], overrides) {
  if (busy || loading || !signer || !snapshot) return;
  busy = true; controls();
  try {
    const chainId = await window.ethereum.request({ method: 'eth_chainId' });
    if (BigInt(chainId) !== BigInt(config.chainId)) throw new Error('钱包网络错误，请切换到本地链31337。');
    const accounts = await window.ethereum.request({ method: 'eth_accounts' });
    if (!accounts.length || accounts[0].toLowerCase() !== account.toLowerCase()) throw new Error('账户已变化，请刷新后重试。');
    const contract = new Contract(snapshot.address, config.abi, signer);
    notice('等待钱包签名…');
    const tx = await contract[method](...args, ...(overrides ? [overrides] : []));
    notice(`交易已发送，等待确认：${tx.hash}`);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error('交易未成功，未记录为已执行。');
    await refresh(false);
    if (snapshot) notice(`交易已确认 · Gas ${receipt.gasUsed} · ${tx.hash}`);
  } catch (error) { const message = messageFor(error); await refresh(false); notice(message, true); }
  finally { busy = false; controls(); }
}
$('connect').addEventListener('click', connect);
$('refresh').addEventListener('click', () => refresh());
for (const mode of ['A','B']) $(`mode-${mode.toLowerCase()}`).addEventListener('click', async () => {
  label = mode; $('proof').value = '';
  for (const option of ['A','B']) $(`mode-${option.toLowerCase()}`).setAttribute('aria-pressed', String(mode === option));
  await refresh();
});
for (const id of ['amount','proof']) $(id).addEventListener('input', controls);
$('contribute').addEventListener('click', () => {
  try { const value = amountWei($('amount').value, BigInt(snapshot.goalWei) - BigInt(snapshot.raisedWei)); void transact('contribute', [], { value }); }
  catch (error) { notice(messageFor(error), true); }
});
$('submitProgress').addEventListener('click', () => { if (validProgress($('proof').value)) void transact('submitProgress', [$('proof').value]); });
for (const method of ['claimRefund','finalizeFunding','withdrawFinal','withdrawStartup','finalizeReview']) $(method).addEventListener('click', () => transact(method));
$('vote-yes').addEventListener('click', () => transact('vote', [true])); $('vote-no').addEventListener('click', () => transact('vote', [false]));
window.ethereum?.on?.('accountsChanged', accounts => { account = accounts[0] ?? ZeroAddress; signer = null; void refresh(); });
window.ethereum?.on?.('chainChanged', () => { signer = null; void refresh(); });
window.ethereum?.on?.('disconnect', () => { account = ZeroAddress; signer = null; void refresh(); });
void refresh();
setInterval(() => { if (!busy && !loading && !document.hidden) void refresh(false); }, 12000);
