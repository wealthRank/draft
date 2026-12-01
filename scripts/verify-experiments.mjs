import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const data = JSON.parse(await readFile('results/experiments.json','utf8'));
assert.equal(data.runs.length,24); assert.equal(data.rows.length,8);
assert.equal(data.environment.sourceSHA256,createHash('sha256').update(await readFile('contracts/Crowdfunding.sol')).digest('hex'));
assert.equal(data.environment.lockSHA256,createHash('sha256').update(await readFile('package-lock.json')).digest('hex'));
const ids = new Set();
let transactions = 0;
for (const run of data.runs) {
  assert.ok(!ids.has(run.runId));ids.add(run.runId);
  const deployment = run.transactions.filter(t=>t.category==='deployment');
  const business = run.transactions.filter(t=>t.category==='business');
  assert.equal(deployment.length,1);assert.equal(business.length,run.summary.businessTransactions);
  const gas = list => list.reduce((s,t)=>s+BigInt(t.gasUsed),0n);
  assert.equal(gas(deployment).toString(),run.summary.deploymentGas);
  assert.equal(gas(business).toString(),run.summary.businessGas);
  assert.equal(gas(run.transactions).toString(),run.summary.totalGas);
  const deposits=run.transactions.flatMap(t=>t.events).filter(e=>e.name==='Contributed').reduce((s,e)=>s+BigInt(e.args[1]),0n);
  const payouts=run.transactions.flatMap(t=>t.events).filter(e=>['FinalWithdrawn','StartupWithdrawn'].includes(e.name)).reduce((s,e)=>s+BigInt(e.args[1]),0n);
  const refunds=run.transactions.flatMap(t=>t.events).filter(e=>e.name==='RefundClaimed').reduce((s,e)=>s+BigInt(e.args[1]),0n);
  const terminal=run.checkpoints.terminal;
  assert.equal(deposits.toString(),terminal.raisedWei);assert.equal(payouts.toString(),terminal.paidOutWei);assert.equal(refunds.toString(),terminal.totalRefundedWei);
  assert.equal(deposits,payouts+refunds+BigInt(terminal.balanceWei));
  assert.equal(terminal.unclaimedRefundWei,'0');
  for(const t of run.transactions) { assert.equal(t.status,1); assert.ok(/^0x[0-9a-f]{64}$/i.test(t.hash)); assert.equal(BigInt(t.feeWei),BigInt(t.gasUsed)*BigInt(t.gasPriceWei)); }
  for(const role of ['creator','supporter1','supporter2','supporter3','observer']) {
    const mine=business.filter(t=>t.role===role);
    assert.equal(gas(mine),BigInt(run.summary.gasByRole[role]??'0'));
    const a=run.accountChecks.find(a=>a.role===role);assert.ok(a);
    assert.equal(BigInt(a.finalWei)-BigInt(a.initialWei)+BigInt(a.feeWei),BigInt(a.receivedWei)-BigInt(a.contributionWei));
  }
  transactions+=run.transactions.length;
}
for(const row of data.rows) {
  const group=data.runs.filter(r=>r.scenario===row.scenario&&r.mode===row.mode);
  assert.equal(group.length,3); assert.deepEqual(group.map(r=>r.repetition),[1,2,3]);
  for(const run of group) {
    assert.equal(run.summary.businessGas,row.businessGas);assert.equal(run.summary.deploymentGas,row.deploymentGas);
    assert.equal(run.checkpoints.terminal.totalRefundedWei,row.refundedWei);
  }
}
const report={verifiedAt:new Date().toISOString(),runs:24,groups:8,transactions,checks:['source and lock hashes','receipts and fees','deployment vs business sums','per-role Gas','event vs terminal accounting','independent account balances','three identical repetitions'],passed:true};
await writeFile('results/stage6-data-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(`Verified ${data.runs.length} runs and ${transactions} transaction receipts across 8 groups.`);
