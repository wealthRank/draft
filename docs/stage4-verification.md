# 第④阶段报告：系统复核与接口验收

日期：2026-12-01。范围：核对原设计与已有代码、补齐测试、验证消费端状态读取，不制作页面或执行正式成本对照。

## 1. 结论

本轮未发现需要修改核心资金规则的错误，contracts/Crowdfunding.sol保持第③阶段实现。新增15项测试，总计57项通过、0失败、0跳过；同一批测试在Hardhat覆盖率模式下也全部通过。业务合约行覆盖率和语句覆盖率均为100%，不是分支覆盖率，也不是形式化安全证明。

新增业务状态快照入口，确认页面及实验程序可以区分资金已拨付、已退款、未领取退款、最终舍入余款和意外转入余额。接口约定见 [页面与实验接口](page-interface-contract.md)。

## 2. 发现并处理的问题

| 发现 | 处理 | 验证 |
|---|---|---|
| 原测试错误断言依赖Hardhat还原的错误名称，覆盖率插桩后转发错误只显示selector | test/helpers.ts保留名称检查，并在unrecognized custom error时严格核对keccak错误签名的4字节selector | 原来4项覆盖率用例失败，修正后常规与覆盖率均通过；未放宽成“任意revert就算通过” |
| 原读取脚本只支持新部署的Funding/零余额实例 | 保留read:local，新增inspect:local和共享快照模块 | 测试实际读取有出资、部分退款、全部退款和Completed状态 |
| 单看quoteRefund＝0会混淆未出资、已领和取整为0 | 快照同时返回contributionWei、refundWei和refundClaimed；页面约定按状态＋标志启用按钮 | 1wei出资的0wei退款可以正常领取并记录标志，重复领取失败 |
| refundPool−totalRefunded中可能含舍入余款，不能全算待领 | 事件去重找出支持者，逐人求quoteRefund；全部领取前不标注最终余款 | 101wei案例中先领23后余额48、待领46；全领后待领0、最终余款2 |
| 页面跨多次RPC读取可能拼接不同区块状态 | 快照固定blockTag查询状态、余额和事件，返回区块和链上时间 | 快照测试检查区块时间、出资聚合、事件与映射的一致性 |

业务合约没有因此扩展管理员、代币、额外拨款模式或中心化后端。

## 3. 新增验证的15项测试

test/system-review.ts新增9项：

1. 总额101wei，50wei赞成不通过。
2. 总额101wei，51wei赞成通过。
3. 个人退款取整为0仍可记录领取，不能重复领。
4. 同人多次出资按最终累计额投一次票，结算后不能再出资。
5. D1−1提交、D2−1投票有效；进入Refundable后不能继续治理或拨款。
6. Completed的A项目不能再收出资。
7. 单个支持者拒收不能阻挡其他人退款。
8. creator收启动款的回调不能跨入口提交材料，普通后续提交可成功。
9. 使用2^255wei测试大整数乘除，启动款的中间乘法和退款比例的乘法均超出普通uint256，仍可正确拨款退款；只在隔离测试链设置巨额测试余额。

test/snapshot.ts新增6项：

1. 有出资项目和同地址多笔出资的状态聚合。
2. 部分退款与最终舍入余款的区分。
3. 0wei个人退款状态及额外强制转入17wei的单独核算。
4. Completed项目的状态读取。
5. 事件起始区块截断时明确拒绝，避免低估负债。
6. 无合约代码地址明确拒绝。

原T01—T26对应测试及事件用例全部保留。该数量反映明确场景，不表示穷尽全部组合。

## 4. 交付物

| 文件 | 用途 |
|---|---|
| test/system-review.ts | 本轮边界、隔离、跨入口重入及大整数补测 |
| test/snapshot.ts | 业务状态读取与负债核算验收 |
| test/helpers.ts | 修复覆盖率下自定义错误名称断言的兼容性 |
| scripts/lib/campaign-snapshot.ts | 同区块快照，出资事件与映射核对、个人标志和资金分类 |
| scripts/inspect.ts | npm run inspect:local入口，读取当前A/B项目而非仅初始状态 |
| results/stage4-tests.json | 常规测试：57通过、0失败、0跳过 |
| results/stage4-coverage-tests.json | 覆盖率模式的同批57项测试结果 |
| results/stage4-coverage.lcov | 可保存的覆盖率原始数据 |
| coverage/html/index.html | 本机生成的HTML覆盖率报告，Git忽略，可通过命令重建 |
| results/stage4-local-inspection.json | 对当前localhost A/B部署的实际链上快照 |
| results/stage4-smoke.json | 重跑3个完整场景的阶段④证据，阶段③结果保留 |
| docs/page-interface-contract.md | 页面字段、按钮权限、事件和实验统计口径 |
| docs/superpowers/plans/2026-12-01-stage4.md | 本阶段完成清单 |
| README.md、docs/stage-deliverables.md、docs/acceptance-scenarios.md | 更新当前进度、入口和验收信息 |

业务合约未改动，所以无需仅为此阶段重新部署。旧最小合约实例仍不能用于业务；当前部署配置必须指向阶段③之后的合约。

## 5. 本轮实际检查与复现

```powershell
Set-Location 'D:\互联网金融'
npm test
npm run typecheck
$env:COURSE_TEST_REPORT='results/stage4-tests.json'
try { npm test } finally { Remove-Item Env:COURSE_TEST_REPORT }
$env:COURSE_TEST_REPORT='results/stage4-coverage-tests.json'
try { npm test -- --coverage } finally { Remove-Item Env:COURSE_TEST_REPORT }
Copy-Item coverage/lcov.info results/stage4-coverage.lcov
# 覆盖率之后重新编译普通制品，避免部署插桩版本：
npm run compile -- --force
# 本地节点需已运行并有当前部署：
npm run inspect:local
```

常规测试、覆盖率测试、类型检查均已实际执行。smoke复跑仍为：A拨付10、B获批拨付10、B缺材料拨付3并退7，终态余额均为0。复制smoke结果到阶段④证据后保留阶段③历史文件。

编译仍会对ForceEther测试辅助合约给出selfdestruct弃用警告；业务合约不使用该指令。覆盖率插桩只用于测试，不用其Gas作为成本数据。覆盖率HTML关注Solidity代码，不表示JavaScript快照模块100%覆盖。

## 6. 下一阶段边界

可进入第⑤阶段单页演示：采用已导出的ABI/地址、本文接口约定和链上状态。页面还没有制作，钱包交互和浏览器实际操作需要在下一阶段验收；正式E1—E4实验仍安排在第⑥阶段。

本项目保持本地教学原型范围；测试和人工复核不等同于外部安全审计。材料真假、关联地址投票、投票参与不足等业务局限仍按原规格披露。
