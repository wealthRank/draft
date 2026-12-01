import assert from 'node:assert/strict';

export interface ReceiptCost { category: 'deployment' | 'business'; role: string; gasUsed: string; status: number; }
export interface TerminalAccounting {
  raisedWei: string; paidOutWei: string; totalRefundedWei: string; balanceWei: string;
  extraBalanceWei: string; unclaimedRefundWei: string;
}
export function summarizeRun(transactions: ReceiptCost[], terminal: TerminalAccounting) {
  let deploymentGas = 0n, businessGas = 0n, businessTransactions = 0, deploymentTransactions = 0;
  const roles: Record<string, bigint> = {};
  for (const tx of transactions) {
    assert.equal(tx.status, 1, 'failed transaction must not be mixed into successful experiment costs');
    const gas = BigInt(tx.gasUsed); assert.ok(gas > 0n, 'receipt Gas must be positive');
    if (tx.category === 'deployment') { deploymentGas += gas; deploymentTransactions++; }
    else {
      businessGas += gas; businessTransactions++;
      roles[tx.role] = (roles[tx.role] ?? 0n) + gas;
    }
  }
  const raised = BigInt(terminal.raisedWei), paid = BigInt(terminal.paidOutWei), refunded = BigInt(terminal.totalRefundedWei);
  const balance = BigInt(terminal.balanceWei), extra = BigInt(terminal.extraBalanceWei), outstanding = BigInt(terminal.unclaimedRefundWei);
  assert.ok([raised, paid, refunded, balance, extra, outstanding].every(x => x >= 0n), 'negative accounting value');
  assert.equal(raised + extra, paid + refunded + balance, 'funding accounting mismatch');
  assert.ok(outstanding <= balance - extra, 'refund liabilities exceed funds');
  return {
    deploymentTransactions, deploymentGas: deploymentGas.toString(), businessTransactions, businessGas: businessGas.toString(),
    totalGas: (deploymentGas + businessGas).toString(),
    gasByRole: Object.fromEntries(Object.entries(roles).map(([role, value]) => [role, value.toString()])),
  };
}
