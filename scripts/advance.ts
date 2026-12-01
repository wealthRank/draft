import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { network } from 'hardhat';

const stage = process.env.COURSE_ADVANCE_STAGE ?? 'funding';
assert.ok(['funding','submission','review'].includes(stage), 'COURSE_ADVANCE_STAGE must be funding, submission or review');
const connection = await network.create();
try {
  const config = JSON.parse(await readFile('deployments/localhost.json','utf8'));
  const chain = await connection.ethers.provider.getNetwork();
  assert.equal(chain.chainId, 31337n);
  assert.equal(BigInt(config.chainId), chain.chainId);
  const block = await connection.ethers.provider.getBlock('latest'); assert.ok(block);
  const target = stage === 'funding' ? config.fundingDeadline : config.contracts.B[`${stage}Deadline`];
  assert.ok(Number.isSafeInteger(target) && target > 0);
  if (block.timestamp < target) {
    await connection.provider.request({ method: 'evm_setNextBlockTimestamp', params: [target] });
    await connection.provider.request({ method: 'evm_mine', params: [] });
  }
  console.log(`Local chain advanced to ${stage} deadline. Refresh the page and submit settlement separately.`);
} finally { await connection.close(); }
