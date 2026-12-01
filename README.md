# 互联网金融课程项目：两阶段拨款众筹

研究问题：在奖励型众筹中，与成功后一次性拨款相比，30% 启动资金＋70% 支持者投票拨款，能保留多少可退款资金，又增加多少链上操作成本？

## 当前进度（2026-12-01）

- 已完成第①步：固定规则，形成设计规格、状态图、资金算例和验收场景。
- 已完成第②步：本地开发环境、最小合约、13项部署验收、A/B 本地部署与独立状态读取。
- 已完成第③步：募集、A全额拨款、B启动款/说明/投票/尾款、全额及部分退款、事件和资金防护；累计42项测试通过。
- 已完成第④步：系统复核、15项补测、业务快照与消费接口验收；当前累计57项测试通过，业务合约行/语句覆盖率100%。[阶段④报告](docs/stage4-verification.md)记录发现、修复和证据。
- 已完成第⑤步：中文单页、钱包接口、全部业务按钮、响应式布局及浏览器联调。8项前端单元测试与9组浏览器验收通过，57项合约测试保持通过；MetaMask扩展弹窗尚需人工验收，详见[阶段⑤报告](docs/stage5-verification.md)。
- 已完成第⑥步：E1—E4共24次独立运行、189笔回执、完整复跑与核验、结果图表、报告正文素材和5分钟展示提纲；累计60项合约/读取/汇总测试通过。见[阶段⑥报告](docs/stage6-verification.md)。
- 六阶段的工程与实验素材已齐备，最终入口见[交付索引](docs/delivery-index.md)。MetaMask扩展人工弹窗仍按[演示指南](docs/stage5-demo-guide.md)准备；课程指定格式与作者信息需按实际要求整理。
- [第③阶段验证报告](docs/stage3-verification.md)给出最新交付物、验收映射和实际资金结果；[第②阶段报告](docs/stage2-verification.md)保留最小合约的历史部署记录。两者部署 Gas 不能直接当作 A/B 业务成本对比。

## 阅读入口

按阶段查看：[六阶段成果导航](docs/stage-artifacts.md)。仓库代码为最终版本，各阶段报告和实验快照单独保留。

1. [规则与技术设计](docs/superpowers/specs/2026-12-01-crowdfunding-design.md)：研究边界、资金规则、状态图、接口草案、安全约束。
2. [验收与对照实验清单](docs/acceptance-scenarios.md)：未来实现需要通过的场景、资金预期和实验记录口径。
3. [阶段交付安排](docs/stage-deliverables.md)：后续各步的产物、验收条件与范围限制。
4. [课程报告正文素材](docs/course-project-report.md)：研究问题、机制、方法、结果、角色成本和局限。
5. [正式实验汇总](results/summary.md)、[五分钟演示提纲](docs/stage6-presentation-notes.md)。

## 正式实验与出图

```powershell
npm run experiment
npm run verify:experiment
python scripts/plot_experiments.py
```

实验自动建立24条独立内存链（4情景×2模式×3重复），不依赖运行中的8545节点或钱包，也不改动当前演示项目。每次覆盖results/experiments.json及results/summary.md；本次第一轮记录保存在results/stage6-first-pass.json。图表命令需要Python和matplotlib，本次使用本机已有Python 3.13.7/matplotlib 3.11.2；实验本身只需Node依赖。

主结果：正常完成时业务Gas为A 293,188、B 663,308（+126.24%），业务交易5→11；在预设首款后停止/无人投票的B路径，实际拨付3并退回7测试ETH。部署Gas单列，不把Gas单位直接换算现实价格或诈骗率。

## 本地运行（PowerShell）

本轮实际环境：Node.js 24.20.0、npm 11.19.0。依赖均在项目内，使用 package-lock.json 锁定；不需要全局安装 Hardhat。

```powershell
Set-Location 'D:\互联网金融'
npm ci
npm run compile
npm test
npm run typecheck
npm run smoke
```

首次下载依赖需要网络；Solidity 编译器由本地 solc 包提供，安装完后编译无需额外下载编译器。

在第一个终端启动本地链并保持运行：

```powershell
npm run node
```

在第二个终端进入同一目录，部署 A/B 并独立读取：

```powershell
Set-Location 'D:\互联网金融'
npm run deploy:local
npm run read:local
npm run inspect:local
```

节点地址：http://127.0.0.1:8545，chainId＝31337。停止节点可在启动它的终端按 Ctrl+C。节点重启会清空链上状态，必须重新部署；导出配置只适用于当次本地链。重新部署会创建新实例并覆盖导出配置。

导出文件：deployments/localhost.json 和 web/public/deployment.json，内容相同，包含 ABI、地址、模式、目标金额、期限、交易哈希、区块号和部署 Gas；不包含私钥。这两个运行时文件被 Git 忽略，可随时通过部署脚本重建。页面从public配置读取当前部署。

另开一个终端运行npm run web，浏览器打开http://127.0.0.1:5173。无钱包可只读，交易需要在装有MetaMask的浏览器中连接本地链31337。前端构建用npm run build:web；构建在web/dist，不能直接双击HTML替代本地服务。

前端验证：npm run test:web；浏览器联调：先保持npm run web运行，再执行npm run test:browser。浏览器测试自动启动独立18545链，结束后关闭，不修改8545链；首次使用需npx playwright install chromium。完整步骤及人工钱包准备见[演示指南](docs/stage5-demo-guide.md)。

读取成功后生成 results/local-chain-read.json，保存最新本地部署的查询结果；results/stage2-chain-read.json 是第②阶段的历史快照，不再覆盖。读取脚本针对刚部署、尚未参与业务的实例，检查 Funding 和零余额；后续已有出资的实例不能用这个初始验收入口检查。

有业务操作后使用 npm run inspect:local：输出 results/stage4-local-inspection.json，包含链上阶段、时间、个人领取标志、准确待领退款及可单独识别的额外余额。字段和操作约定见 [页面与实验接口](docs/page-interface-contract.md)。

测试和 npm run smoke 使用独立内存链，不改变正在运行的 localhost 节点。smoke 会实际跑通 A 全额拨付、B 投票通过拨付、B 缺少进展说明退款，记录到 results/stage3-smoke.json；它是功能验证，不是第⑥阶段正式成本实验。

如需导出完整测试报告（PowerShell）：

```powershell
$env:COURSE_TEST_REPORT='results/current-tests.json'
try { npm test } finally { Remove-Item Env:COURSE_TEST_REPORT }
```

编译时测试辅助合约 ForceEther 使用 selfdestruct 模拟强制转入，会产生一条弃用警告；业务合约没有使用该指令。辅助合约仅供安全测试，部署脚本只部署 Crowdfunding。

本地节点使用公开的开发账户，仅用于本地测试。脚本、自动化验收和网页只读不需要MetaMask；人工网页交易需要扩展，无需购买真实ETH或连接主网。

## 研究边界

比较的是两个简化链上机制，不是对 Kickstarter 实际系统的复刻或实证评估。一次性拨款称为 A 模式，两阶段拨款称为 B 模式。

只在本地开发链运行，使用测试资产。原型只验证规则执行、资金核算和链上操作成本，不自动鉴定进展材料真实性，不测量真实诈骗率或履约失败率。
