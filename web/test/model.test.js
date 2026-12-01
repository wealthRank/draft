import assert from 'node:assert/strict';
import { test } from 'node:test';
import { permissions, amountWei, validProgress, messageFor, displayTime } from '../src/model.js';

const base = { mode: 1, state: 'Reviewing', chainTimestamp: 200, fundingDeadline: '100', submissionDeadline: '300', reviewDeadline: '500',
  creator: '0x1111111111111111111111111111111111111111', raisedWei: '10', goalWei: '10', startupClaimed: false, progressRef: '',
  account: { address: '0x1111111111111111111111111111111111111111', contributionWei: '0', refundWei: '0', refundClaimed: false, voted: false } };
test('permissions enforce creator, deadline and stage prerequisites', () => {
  assert.equal(permissions(base, true).withdrawStartup, true);
  assert.equal(permissions(base, true).submitProgress, false);
  assert.equal(permissions({ ...base, chainTimestamp: 300 }, true).withdrawStartup, false);
  assert.equal(permissions({ ...base, startupClaimed: true }, true).submitProgress, true);
  assert.equal(permissions(base, false).withdrawStartup, false);
  assert.equal(permissions(null, true).withdrawStartup, false);
});
test('refund of zero wei remains claimable until flag says claimed', () => {
  const refund = { ...base, state: 'Refundable', account: { ...base.account, contributionWei: '1' } };
  assert.equal(permissions(refund, true).claimRefund, true);
  assert.equal(permissions({ ...refund, account: { ...refund.account, refundClaimed: true } }, true).claimRefund, false);
});
test('vote uses final personal deposit and deadline, settlement waits until D2', () => {
  const voter = { ...base, progressRef: 'proof', account: { ...base.account, contributionWei: '5' } };
  assert.equal(permissions(voter, true).vote, true);
  assert.equal(permissions(voter, true).finalizeReview, false);
  assert.equal(permissions({ ...voter, chainTimestamp: 500 }, true).vote, false);
  assert.equal(permissions({ ...voter, chainTimestamp: 500 }, true).finalizeReview, true);
  assert.equal(permissions({ ...voter, account: { ...voter.account, voted: true } }, true).vote, false);
});
test('A has no B actions, funding window closes even before finalization', () => {
  const funding = { ...base, state: 'Funding', mode: 0, chainTimestamp: 50, goalWei: '20', account: { ...base.account, address: '0x2222222222222222222222222222222222222222' } };
  assert.equal(permissions(funding, true).contribute, true);
  assert.equal(permissions({ ...funding, chainTimestamp: 100 }, true).contribute, false);
  assert.equal(permissions({ ...funding, chainTimestamp: 100 }, true).finalizeFunding, true);
  assert.equal(permissions({ ...base, mode: 0 }, true).withdrawStartup, false);
});
test('decimal input preserves wei and rejects excess, zero and excessive precision', () => {
  assert.equal(amountWei('0.000000000000000001', 1n), 1n);
  assert.equal(amountWei('2.1', 3000000000000000000n), 2100000000000000000n);
  for (const value of ['0', '-1', '1e2', 'abc', '0.0000000000000000001']) assert.throws(() => amountWei(value, 10n ** 20n));
  assert.throws(() => amountWei('1', 1n), /剩余/);
});
test('error decoding distinguishes contract errors, signature rejection and network faults', () => {
  assert.match(messageFor({ code: 4001 }), /拒绝/);
  assert.match(messageFor({ code: 'ACTION_REJECTED' }), /拒绝/);
  assert.match(messageFor({ data: '0x90b8ec18' }), /收款|转账/);
  assert.match(messageFor({ code: 'NETWORK_ERROR' }), /网络/);
});
test('arbitrary uint256 deadlines never overflow Date', () => {
  assert.equal(displayTime('0'), '不适用');
  assert.equal(displayTime((2n ** 255n).toString()), '时间超出可显示范围');
  assert.notEqual(displayTime('1796179342'), '时间超出可显示范围');
});
test('progress validation counts UTF-8 bytes rather than characters', () => {
  assert.equal(validProgress(''), false);
  assert.equal(validProgress('x'.repeat(512)), true);
  assert.equal(validProgress('中'.repeat(171)), false);
});
