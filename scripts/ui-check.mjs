import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { Contract, JsonRpcProvider } from 'ethers';

const rpcURL = 'http://127.0.0.1:18545', pageURL = 'http://127.0.0.1:5173';
const cli = 'node_modules/hardhat/dist/src/cli.js';
async function rpc(method, params = []) {
  const result = await (await fetch(rpcURL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
  if (result.error) throw new Error(JSON.stringify(result.error));
  return result.result;
}
let occupied = false;
try { await rpc('eth_chainId'); occupied = true; } catch { /* vacant */ }
assert.equal(occupied, false, 'Port 18545 is already occupied; stop that test node before running this check.');
const child = spawn(process.execPath, [cli, 'node', '--hostname', '127.0.0.1', '--port', '18545'], { stdio: 'ignore', windowsHide: true });
let browser;
const results = [], errors = [];
await mkdir('results/stage5-screenshots', { recursive: true });
try {
  let ready = false;
  for (let n = 0; n < 100; n++) {
    try { ready = await rpc('eth_chainId') === '0x7a69'; } catch { /* wait startup */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Test node did not start');
  const provider = new JsonRpcProvider(rpcURL, 31337, { cacheTimeout: -1 });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1120 } });
  let fixture;
  async function prepare() {
    execFileSync(process.execPath, [cli, 'run', 'scripts/ui-fixture.ts', '--network', 'ui'], { cwd: process.cwd(), windowsHide: true, stdio: 'pipe' });
    fixture = JSON.parse(await readFile('results/stage5-ui-fixture.json', 'utf8'));
  }
  await context.route('**/deployment.json', route => route.fulfill({ json: fixture.config }));
  // Only the test context redirects read-only RPC to its isolated node.
  await context.route(/^http:\/\/127\.0\.0\.1:8545\//, async route => {
    const response = await route.fetch({ url: rpcURL });
    await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  await context.addInitScript(({ rpcURL }) => {
    const handlers = {};
    let selected = 0, allowed = false, chainId = '0x7a69', rejectNext = false;
    async function rpc(method, params = []) {
      const data = await (await fetch(rpcURL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
      if (data.error) throw Object.assign(new Error(data.error.message), data.error);
      return data.result;
    }
    const addresses = () => rpc('eth_accounts');
    window.ethereum = {
      on(event, fn) { (handlers[event] ??= []).push(fn); },
      async request({ method, params = [] }) {
        if (method === 'eth_requestAccounts') { allowed = true; return [(await addresses())[selected]]; }
        if (method === 'eth_accounts') return allowed ? [(await addresses())[selected]] : [];
        if (method === 'eth_chainId') return chainId;
        if (method === 'eth_sendTransaction' && rejectNext) { rejectNext = false; throw Object.assign(new Error('User rejected'), { code: 4001 }); }
        return rpc(method, params);
      },
    };
    window.testWallet = {
      async select(index) { selected = index; for (const fn of handlers.accountsChanged ?? []) fn(allowed ? [(await addresses())[selected]] : []); },
      chain(value) { chainId = value; for (const fn of handlers.chainChanged ?? []) fn(value); },
      reject() { rejectNext = true; },
      disconnect() { allowed = false; for (const fn of handlers.accountsChanged ?? []) fn([]); },
    };
  }, { rpcURL });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const readyPage = async () => { await expect(page.locator('#refresh')).toBeEnabled({ timeout: 20000 }); await expect(page.locator('#state')).not.toHaveText(/读取中|连接异常/); };
  const action = async id => {
    await expect(page.locator(`#${id}`)).toBeEnabled(); await page.locator(`#${id}`).click();
    await expect(page.locator('#notice')).toContainText('交易已确认', { timeout: 20000 }); await readyPage();
  };
  const refresh = async () => { await page.locator('#refresh').click(); await readyPage(); };
  const select = async index => { await page.evaluate(index => window.testWallet.select(index), index); await readyPage(); };
  const warp = async timestamp => { await rpc('evm_setNextBlockTimestamp', [timestamp]); await rpc('evm_mine'); await refresh(); };
  const fillContribute = async (index, amount) => { await select(index); await page.locator('#amount').fill(amount); await action('contribute'); };
  const fullFunding = async () => { await fillContribute(1, '5'); await fillContribute(2, '3'); await fillContribute(3, '2'); };
  const open = async mode => {
    await page.goto(pageURL); await readyPage();
    await page.locator('#connect').click(); await readyPage();
    if (mode === 'B') { await page.locator('#mode-b').click(); await readyPage(); }
  };
  const verify = async (mode, paid, refunded) => {
    const contract = new Contract(fixture.config.contracts[mode].address, fixture.config.abi, provider);
    assert.equal(await contract.paidOut(), BigInt(paid)); assert.equal(await contract.totalRefunded(), BigInt(refunded));
    return { address: await contract.getAddress(), paidOutWei: (await contract.paidOut()).toString(), totalRefundedWei: (await contract.totalRefunded()).toString() };
  };

  await prepare(); await open('A');
  await expect(page.locator('#contribute')).toBeDisabled();
  await fullFunding();
  await warp(fixture.config.fundingDeadline); await action('finalizeFunding'); await select(0); await action('withdrawFinal');
  await expect(page.locator('#state')).toHaveText('拨款完成');
  await page.screenshot({ path: 'results/stage5-screenshots/a-completed.png', fullPage: true });
  results.push({ scenario: 'A full payout', ...await verify('A', 10000000000000000000n, 0n) });

  await prepare(); await open('A'); await fillContribute(1, '2'); await fillContribute(2, '1');
  await warp(fixture.config.fundingDeadline); await action('finalizeFunding');
  await select(1); await expect(page.locator('#my-refund')).toHaveText('2.0 ETH'); await action('claimRefund');
  await expect(page.locator('#claimRefund')).toBeDisabled();
  await select(2); await action('claimRefund'); await expect(page.locator('#state')).toHaveText('退款已完成');
  results.push({ scenario: 'Funding failure refunds', ...await verify('A', 0n, 3000000000000000000n) });

  await prepare(); await open('B'); await fullFunding();
  await warp(fixture.config.fundingDeadline); await action('finalizeFunding'); await select(0); await action('withdrawStartup');
  const proof = '<img src=x onerror="window.bad=1"> 已完成原型';
  await page.locator('#proof').fill(proof); await action('submitProgress');
  await expect(page.locator('#progress-proof')).toHaveText(proof); assert.equal(await page.evaluate(() => window.bad), undefined);
  await select(1); await action('vote-yes'); await expect(page.locator('#vote-yes')).toBeDisabled();
  await select(2); await action('vote-no'); await select(3); await action('vote-yes');
  await expect(page.locator('#yes')).toContainText('70%'); await expect(page.locator('#finalizeReview')).toBeDisabled();
  await page.screenshot({ path: 'results/stage5-screenshots/b-voting.png', fullPage: true });
  await warp(fixture.config.contracts.B.reviewDeadline); await action('finalizeReview'); await select(0); await action('withdrawFinal');
  results.push({ scenario: 'B approved final payout', ...await verify('B', 10000000000000000000n, 0n) });

  await prepare(); await open('B'); await fullFunding();
  await warp(fixture.config.fundingDeadline); await action('finalizeFunding'); await select(0); await action('withdrawStartup');
  await warp(fixture.config.contracts.B.reviewDeadline); await action('finalizeReview');
  for (const [index, expected] of [[1,'3.5 ETH'],[2,'2.1 ETH'],[3,'1.4 ETH']]) {
    await select(index); await expect(page.locator('#my-refund')).toHaveText(expected); await action('claimRefund');
  }
  await expect(page.locator('#outstanding')).toHaveText('0.0 ETH'); await expect(page.locator('#state')).toHaveText('退款已完成');
  await page.reload(); await readyPage(); // Defaults to A, then explicitly select B and reconnect.
  await page.locator('#mode-b').click(); await readyPage(); await page.locator('#connect').click(); await readyPage();
  await expect(page.locator('#refunded')).toHaveText('7.0 ETH');
  await page.screenshot({ path: 'results/stage5-screenshots/b-refunded.png', fullPage: true });
  results.push({ scenario: 'B no progress refunds', ...await verify('B', 3000000000000000000n, 7000000000000000000n) });

  await prepare(); await open('A'); await select(1);
  await page.evaluate(() => window.testWallet.chain('0x1')); await readyPage();
  await expect(page.locator('#notice')).toContainText('钱包网络错误'); await expect(page.locator('#contribute')).toBeDisabled();
  await page.evaluate(() => window.testWallet.chain('0x7a69')); await readyPage();
  await page.evaluate(() => window.testWallet.reject()); await page.locator('#contribute').click();
  await expect(page.locator('#notice')).toContainText('拒绝'); await readyPage();
  await expect(page.locator('#raised')).toHaveText('0.0');
  await page.locator('#amount').fill('11'); await expect(page.locator('#contribute')).toBeDisabled();
  results.push({ scenario: 'Wrong network, rejected signature, excess input', passed: true });

  await page.locator('#mode-b').click(); await readyPage(); await expect(page.locator('#my-contribution')).toHaveText('0.0 ETH');
  await page.locator('#mode-a').click(); await readyPage();
  await page.evaluate(() => window.testWallet.disconnect()); await readyPage();
  await expect(page.locator('#wallet-state')).toHaveText('只读浏览'); await expect(page.locator('#contribute')).toBeDisabled();
  results.push({ scenario: 'Project switching and wallet disconnect clear personal transaction access', passed: true });

  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: 'results/stage5-screenshots/mobile.png', fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile horizontal overflow');
  results.push({ scenario: '390px responsive layout', passed: true });
  // Read-only path without any injected wallet.
  const readOnly = await browser.newContext({ viewport: { width: 1440, height: 1120 } });
  await readOnly.route('**/deployment.json', route => route.fulfill({ json: fixture.config }));
  await readOnly.route(/^http:\/\/127\.0\.0\.1:8545\//, async route => { const response = await route.fetch({ url: rpcURL }); await route.fulfill({ response }); });
  const p = await readOnly.newPage(); await p.goto(pageURL); await expect(p.locator('#refresh')).toBeEnabled();
  await expect(p.locator('#raised')).toHaveText('0.0');
  await p.screenshot({ path: 'results/stage5-screenshots/desktop.png', fullPage: true });
  await p.locator('#connect').click();
  await expect(p.locator('#notice')).toContainText('未检测到 MetaMask'); await expect(p.locator('#contribute')).toBeDisabled();
  results.push({ scenario: 'No wallet read-only browsing', passed: true });
  const savedConfig = structuredClone(fixture.config);
  fixture.config.contracts.A.address = '0x0000000000000000000000000000000000000001';
  await p.locator('#refresh').click(); await expect(p.locator('#refresh')).toBeEnabled();
  await expect(p.locator('#notice')).toContainText('没有合约代码'); await expect(p.locator('#state')).toHaveText('连接异常');
  assert.equal(await p.locator('#raised').textContent(), '—');
  fixture.config = savedConfig;
  await p.locator('#refresh').click(); await expect(p.locator('#state')).toHaveText('募集进行中');
  fixture.config.chainId = 1;
  await p.locator('#refresh').click(); await expect(p.locator('#notice')).toContainText('链ID不正确');
  fixture.config = savedConfig; fixture.config.chainId = 31337;
  await p.locator('#refresh').click(); await expect(p.locator('#state')).toHaveText('募集进行中');
  results.push({ scenario: 'Missing contract and invalid deployment chain ID fail closed and recover on refresh', passed: true });
  assert.deepEqual(errors, [], 'Browser JavaScript errors');
  await writeFile('results/stage5-browser.json', JSON.stringify({ verifiedAt: new Date().toISOString(), wallet: 'injected EIP-1193 adapter using isolated Hardhat unlocked accounts; not MetaMask extension UI', isolatedRPC: rpcURL, results, browserErrors: errors }, null, 2));
  console.log(`Browser checks passed: ${results.length} groups; no page errors. Evidence: results/stage5-browser.json`);
} finally {
  await browser?.close();
  child.kill();
}
