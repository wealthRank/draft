import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { summarizeRun } from '../scripts/lib/experiment-summary.js';

describe('Experiment accounting', function () {
  const tx = (category: 'deployment' | 'business', role: string, gasUsed: string, status = 1) => ({ category, role, gasUsed, status });
  const terminal = { raisedWei: '100', paidOutWei: '30', totalRefundedWei: '70', balanceWei: '0', extraBalanceWei: '0', unclaimedRefundWei: '0' };
  it('separates deployment, business and per-role gas using receipts', () => {
    const s = summarizeRun([tx('deployment','creator','1000'), tx('business','supporter1','23'), tx('business','observer','7'), tx('business','creator','30')], terminal);
    assert.equal(s.deploymentGas, '1000'); assert.equal(s.businessGas, '60'); assert.equal(s.totalGas, '1060');
    assert.equal(s.businessTransactions, 3); assert.equal(s.deploymentTransactions, 1);
    assert.deepEqual(s.gasByRole, { supporter1: '23', observer: '7', creator: '30' });
  });
  it('rejects failed receipts and broken accounting instead of quietly reporting a result', () => {
    assert.throws(() => summarizeRun([tx('business','creator','7',0)],terminal), /failed transaction/);
    assert.throws(() => summarizeRun([tx('deployment','creator','1000')],{ ...terminal, balanceWei:'1' }), /accounting/);
  });
  it('does not confuse outstanding refunds, paid refunds and extra funds', () => {
    const s = summarizeRun([tx('deployment','creator','1000')],{ raisedWei:'100',paidOutWei:'30',totalRefundedWei:'23',balanceWei:'64',extraBalanceWei:'17',unclaimedRefundWei:'46' });
    assert.equal(s.businessGas,'0'); assert.equal(s.businessTransactions,0);
    assert.throws(() => summarizeRun([tx('deployment','creator','1000')],{ ...terminal, unclaimedRefundWei:'1' }), /liabilit/);
  });
});
