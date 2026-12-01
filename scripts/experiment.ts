import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Contract, formatEther, keccak256, type ContractTransactionResponse } from 'ethers';
import { artifacts, network } from 'hardhat';
import { readCampaignSnapshot } from './lib/campaign-snapshot.js';
import { summarizeRun } from './lib/experiment-summary.js';

const repetitions = 3, initialDate = '2026-12-01T00:00:00.000Z';
const proof = 'milestone: prototype completed'; // Fixed ASCII payload, identical across E2/E4.
const artifact = await artifacts.readArtifact('Crowdfunding');
assert.ok(artifact.buildInfoId);
const infoPath = await artifacts.getBuildInfoPath(artifact.buildInfoId); assert.ok(infoPath);
const buildInfo = JSON.parse(await readFile(infoPath, 'utf8'));
const source = await readFile('contracts/Crowdfunding.sol', 'utf8');
assert.ok(!JSON.stringify(buildInfo.input).includes('__NomicFoundationCoverage'), 'Never measure coverage-instrumented artifacts');
assert.equal(buildInfo.input.sources[artifact.inputSourceName ?? artifact.sourceName].content, source, 'Build artifact is stale');
const packageInfo = JSON.parse(await readFile('package.json', 'utf8'));
const lock = await readFile('package-lock.json');
type Snapshot = Awaited<ReturnType<typeof readCampaignSnapshot>>;
interface Transaction {
  category:'deployment'|'business'; role:string; sender:string; operation:string; hash:string; blockNumber:number;
  blockTimestamp:number; status:number; gasUsed:string; gasPriceWei:string; feeWei:string; valueWei:string;
  events:{ name:string; args:string[] }[];
}
interface Run {
  runId:string;scenario:string;mode:string;repetition:number;parameters:Record<string,unknown>;contractAddress:string;
  transactions:Transaction[];checkpoints:{funded:Snapshot;afterFirstPayment:Snapshot|null;beforeRefunds:Snapshot;terminal:Snapshot};
  accountChecks:{role:string;address:string;initialWei:string;finalWei:string;feeWei:string;contributionWei:string;receivedWei:string}[];
  summary:ReturnType<typeof summarizeRun>;
}
const runs:Run[] = [];
for (const scenario of ['E1','E2','E3','E4'] as const) {
  for (const mode of [0, 1] as const) {
    for (let repetition = 1; repetition <= repetitions; repetition++) {
      const connection = await network.create({ network: 'default', override: { initialDate, hardfork:'cancun' } });
      try {
        const { ethers } = connection;
        const signers = await ethers.getSigners();
        const roles = ['creator','supporter1','supporter2','supporter3','observer'] as const;
        const actors = Object.fromEntries(roles.map((role, i) => [role, signers[i]]));
        const addresses = Object.fromEntries(roles.map(role => [role, actors[role].address]));
        const beginning = Object.fromEntries(await Promise.all(roles.map(async role => [role, await ethers.provider.getBalance(addresses[role])])));
        const block = await ethers.provider.getBlock('latest'); assert.ok(block);
        const d0 = block.timestamp + 86400, d1 = d0 + 259200, d2 = d0 + 604800;
        const transactions:Transaction[] = [];
        async function record(category:'deployment'|'business', role:string, operation:string, promise:Promise<ContractTransactionResponse>) {
          const tx = await promise;
          const receipt = await tx.wait(); assert.ok(receipt && receipt.status === 1);
          const mined = await ethers.provider.getBlock(receipt.blockNumber); assert.ok(mined);
          const events = receipt.logs.flatMap(log => {
            try { const e = factory.interface.parseLog(log); return e ? [{ name:e.name,args:[...e.args].map(String) }] : []; } catch { return []; }
          });
          transactions.push({ category,role,sender:tx.from,operation,hash:tx.hash,blockNumber:receipt.blockNumber,blockTimestamp:mined.timestamp,
            status:receipt.status,gasUsed:receipt.gasUsed.toString(),gasPriceWei:receipt.gasPrice.toString(),feeWei:receipt.fee.toString(),valueWei:tx.value.toString(),events });
          return receipt;
        }
        const factory = await ethers.getContractFactory('Crowdfunding');
        const deployed = await factory.deploy(actors.creator.address, ethers.parseEther('10'), d0, mode ? d1 : 0, mode ? d2 : 0, mode);
        const deploymentTx = deployed.deploymentTransaction(); assert.ok(deploymentTx);
        const deploymentReceipt = await record('deployment','creator','deploy',Promise.resolve(deploymentTx));
        await deployed.waitForDeployment();
        const address = await deployed.getAddress();
        const as = (role:string) => new Contract(address, artifact.abi, actors[role]);
        const campaign = as('creator');
        const snapshot = () => readCampaignSnapshot(ethers.provider,address,artifact.abi,actors.creator.address,deploymentReceipt.blockNumber);
        const time = async (timestamp:number) => {
          await connection.provider.request({ method:'evm_setNextBlockTimestamp',params:[timestamp] });
          await connection.provider.request({ method:'evm_mine',params:[] });
        };
        const values = scenario === 'E1' ? ['2','1'] : ['5','3','2'];
        for (let i=0;i<values.length;i++) {
          const role = roles[i+1];
          await record('business',role,'contribute',as(role).contribute({value:ethers.parseEther(values[i])}));
        }
        await time(d0);
        await record('business','observer','finalizeFunding',as('observer').finalizeFunding());
        const funded = await snapshot();
        let afterFirstPayment = null;
        if (scenario !== 'E1') {
          if (!mode) await record('business','creator','withdrawFinal',campaign.withdrawFinal());
          else await record('business','creator','withdrawStartup',campaign.withdrawStartup());
          afterFirstPayment = await snapshot();
          if (mode && (scenario === 'E2' || scenario === 'E4')) await record('business','creator','submitProgress',campaign.submitProgress(proof));
          if (mode && scenario === 'E2') {
            await record('business','supporter1','voteYes',as('supporter1').vote(true));
            await record('business','supporter2','voteNo',as('supporter2').vote(false));
            await record('business','supporter3','voteYes',as('supporter3').vote(true));
          }
          await time(d2);
          if (mode) await record('business','observer','finalizeReview',as('observer').finalizeReview());
          if (mode && scenario === 'E2') await record('business','creator','withdrawFinal',campaign.withdrawFinal());
        }
        const beforeRefunds = await snapshot();
        const expectedRefund = scenario === 'E1' ? ethers.parseEther('3') : mode && scenario !== 'E2' ? ethers.parseEther('7') : 0n;
        assert.equal(BigInt(beforeRefunds.unclaimedRefundWei),expectedRefund);
        if (expectedRefund > 0n) {
          for (let i=0;i<values.length;i++) {
            const role=roles[i+1];
            await record('business',role,'claimRefund',as(role).claimRefund());
          }
        }
        const terminal = await snapshot();
        const expectedPaid = scenario === 'E1' ? 0n : mode && scenario !== 'E2' ? ethers.parseEther('3') : ethers.parseEther('10');
        assert.equal(BigInt(terminal.paidOutWei),expectedPaid);
        assert.equal(BigInt(terminal.totalRefundedWei),expectedRefund);
        assert.equal(terminal.unclaimedRefundWei,'0'); assert.equal(terminal.balanceWei,'0');
        assert.equal(terminal.state,expectedRefund > 0n ? 'Refundable' : 'Completed');
        const accountChecks = [];
        for (const role of roles) {
          const address = addresses[role];
          const ending = BigInt(await connection.provider.request({method:'eth_getBalance',params:[address,'latest']}) as string);
          const fee = transactions.filter(tx=>tx.role===role).reduce((sum,tx)=>sum+BigInt(tx.feeWei),0n);
          const account = terminal.supporters.find(s=>s.address===address);
          const contribution = BigInt(account?.contributionWei ?? '0');
          const refundEvents = transactions.flatMap(tx=>tx.events).filter(e=>e.name==='RefundClaimed' && e.args[0]===address);
          const returned = refundEvents.reduce((sum,e)=>sum+BigInt(e.args[1]),0n);
          const payment = role==='creator' ? expectedPaid : 0n;
          assert.equal(ending-BigInt(beginning[role])+fee,payment+returned-contribution,'independent account balance check failed');
          accountChecks.push({role,address,initialWei:beginning[role].toString(),finalWei:ending.toString(),feeWei:fee.toString(),contributionWei:contribution.toString(),receivedWei:(payment+returned).toString()});
        }
        const summary = summarizeRun(transactions,terminal);
        runs.push({runId:`${scenario}-${mode?'B':'A'}-${repetition}`,scenario,mode:mode?'B':'A',repetition,
          parameters:{goalWei:ethers.parseEther('10').toString(),fundingDeadline:d0,submissionDeadline:mode?d1:0,reviewDeadline:mode?d2:0,proof:mode&&(scenario==='E2'||scenario==='E4')?proof:null,contributionsETH:values,addresses},
          contractAddress:address,transactions,checkpoints:{funded,afterFirstPayment,beforeRefunds,terminal},accountChecks,summary});
        console.log(`${scenario}-${mode?'B':'A'} #${repetition}: ${summary.businessTransactions} business tx / ${summary.businessGas} Gas / refunded ${ethers.formatEther(expectedRefund)} ETH`);
      } finally { await connection.close(); }
    }
  }
}
const rows = [];
for (const scenario of ['E1','E2','E3','E4']) for(const mode of ['A','B']) {
  const group=runs.filter(r=>r.scenario===scenario && r.mode===mode);
  const reference=group[0];
  for(const run of group) {
    assert.deepEqual(run.summary,reference.summary,'repetitions have different receipt costs');
    assert.equal(run.checkpoints.terminal.paidOutWei,reference.checkpoints.terminal.paidOutWei);
    assert.equal(run.checkpoints.terminal.totalRefundedWei,reference.checkpoints.terminal.totalRefundedWei);
  }
  rows.push({scenario,mode,repetitions,identicalRepeats:true,...reference.summary,
    raisedWei:reference.checkpoints.terminal.raisedWei,paidOutWei:reference.checkpoints.terminal.paidOutWei,
    refundableBeforeClaimsWei:reference.checkpoints.beforeRefunds.unclaimedRefundWei,
    refundedWei:reference.checkpoints.terminal.totalRefundedWei,balanceWei:reference.checkpoints.terminal.balanceWei});
}
const dependencies=packageInfo.devDependencies;
const output={ schemaVersion:1,executedAt:new Date().toISOString(),experimentDate:'2026-12-01',
  environment:{node:process.version,platform:process.platform,arch:process.arch,dependencies,
    compilerVersion:buildInfo.solcVersion,compilerLongVersion:buildInfo.solcLongVersion,compilerSettings:buildInfo.input.settings,
    buildInfoId:artifact.buildInfoId,sourceSHA256:createHash('sha256').update(source).digest('hex'),
    lockSHA256:createHash('sha256').update(lock).digest('hex'),creationBytecodeKeccak256:keccak256(artifact.bytecode),
    initialDate,hardfork:'cancun (explicit network override)',coverageInstrumented:false},
  protocol:{repetitions,runs:runs.length,chain:'fresh isolated in-process Hardhat network per run; no localhost RPC',
    startupPercent:30,approval:'strictly more than 50% of total contributions',proof,proofBytes:Buffer.byteLength(proof),
    excluded:['read-only queries','time-advance and empty block RPC','wallet authorization','failed safety-test transactions'],
    deploymentSeparated:true,refundGasIncludesEveryClaim:true,unit:'receipt gasUsed; ETH amounts are local test assets',
    note:'Identical hashes may repeat across independent chains. runId scopes transaction identity. Repetitions assess determinism, not sample uncertainty.'},rows,runs };
await mkdir('results',{recursive:true});
await writeFile('results/experiments.json',JSON.stringify(output,null,2)+'\n');
const fmt=(wei:string)=> formatEther(BigInt(wei));
const table=['| 情景 | 模式 | 募集ETH | 已拨付ETH | 退款前可退ETH | 已退款ETH | 部署Gas | 业务交易数 | 业务Gas | 含部署总Gas |',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rows.map(r=>`| ${r.scenario} | ${r.mode} | ${fmt(r.raisedWei)} | ${fmt(r.paidOutWei)} | ${fmt(r.refundableBeforeClaimsWei)} | ${fmt(r.refundedWei)} | ${r.deploymentGas} | ${r.businessTransactions} | ${r.businessGas} | ${r.totalGas} |`)];
const deltas=['| 情景 | B−A业务交易数 | B−A业务Gas | 相对业务Gas增幅 | B−A已退ETH |','|---|---:|---:|---:|---:|'];
for(const scenario of ['E1','E2','E3','E4']) {
  const a=rows.find(r=>r.scenario===scenario&&r.mode==='A')!,b=rows.find(r=>r.scenario===scenario&&r.mode==='B')!;
  const gas=BigInt(b.businessGas)-BigInt(a.businessGas);
  deltas.push(`| ${scenario} | ${b.businessTransactions-a.businessTransactions} | ${gas} | ${(Number(gas)*100/Number(a.businessGas)).toFixed(2)}% | ${fmt((BigInt(b.refundedWei)-BigInt(a.refundedWei)).toString())} |`);
}
await writeFile('results/summary.md',`# E1—E4正式实验结果\n\n执行日期：2026-12-01。全部金额为测试ETH；Gas来自实际回执。每组合独立重复3次，表中为一致的单次结果，不是3次相加。\n\n${table.join('\n')}\n\n## B相对A的增量\n\n${deltas.join('\n')}\n\n## 口径与解读\n\nE1募集失败；E2正常完成；E3领取第一笔款后不再操作；E4支持者不投票。E3中A的第一笔款是10，B是3；E4中只有B增加材料与投票步骤，A沿用一次性拨款基准。退款前可退金额与终态实际退款分别读取。\n\n部署与业务费用分列。时间推进、只读查询、钱包授权及安全测试的失败交易不计入业务交易；每个人领取退款均计交易与Gas。该比较衡量预设流程的计算资源，未量化人工审核、营销、争议、汇率、真实交付或诈骗率。\n\n三次重复只是软件确定性检查，不做显著性检验，不把模拟过程当真实人群样本；详细交易、角色负担、事件和独立账户余额核对见experiments.json。\n`);
console.log('Wrote results/experiments.json and results/summary.md');
