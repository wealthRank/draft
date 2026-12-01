# 第⑥阶段交付报告：正式对照实验与报告素材

日期：2026-12-01。执行范围：E1—E4正式实验、成本和资金核验、结果图表、报告素材及5分钟提纲。业务合约与页面规则均未修改。

## 1. 完成结果

- 4个情景×2种模式×3次重复，形成24个独立运行，记录189笔成功交易（含24笔部署）。
- 独立新建内存链、固定初始时间、Cancun规则、目标金额、角色与材料字节；没有调用8545演示链，也没有推进其时间。
- 完整脚本另跑一轮，8组汇总结果一致。保留第一轮原始记录和两轮核对文件，最终experiments.json为后一轮24次运行。
- 核对部署/业务Gas、角色Gas、事件资金流、终态记账、初末账户余额及实际交易费；24次终态均无未领取退款或余额差额。
- 生成PNG/SVG对照图、自动汇总表、课程报告正文素材和5分钟演示问答。

## 2. 主要发现

| 情景 | A业务交易/Gas | B业务交易/Gas | A实际退款 | B实际退款 |
|---|---|---|---:|---:|
| E1募集失败 | 5 / 381,312 | 5 / 381,312 | 3 | 3 |
| E2正常完成 | 5 / 293,188 | 11 / 663,308 | 0 | 0 |
| E3首款后停止 | 5 / 293,188 | 9 / 628,350 | 0 | 7 |
| E4无人投票 | 5 / 293,188 | 10 / 684,176 | 0 | 7 |

金额均为测试ETH。E2中B比A多6笔业务交易、370,120Gas（+126.24%）；含部署总Gas增22.95%。E3/E4中B保护的是尚未拨出的7，不是追回已拨出的3。E4也说明无人参与可能阻止正常后续拨款，不能把退款直接等同于识别欺诈。

## 3. 交付物

| 文件 | 用途 |
|---|---|
| scripts/experiment.ts | 自动运行24次独立实验并生成原始数据、汇总表 |
| scripts/lib/experiment-summary.ts | 回执分类、角色成本和资金核算检查 |
| test/experiment-summary.ts | 新增3项汇总行为测试，先验证缺少模块时失败再实现 |
| scripts/verify-experiments.mjs | 独立重算189笔记录、资金事件、角色Gas与哈希 |
| scripts/plot_experiments.py | matplotlib读取实测JSON，生成可复用PNG/SVG |
| results/experiments.json | 最终24次运行的参数、回执、事件、快照、角色余额、编译设置和来源哈希 |
| results/summary.md | 自动生成的8组结果表、B−A增量及口径 |
| results/stage6-first-pass.json | 第一轮完整实验，保留作复跑证据 |
| results/stage6-reproducibility.json | 第二轮与第一轮8组汇总完全一致 |
| results/stage6-data-verification.json | 24次、189笔回执的独立核验记录 |
| results/figures/experiment-comparison.png/.svg | 业务Gas/交易数与实际退款双面板图 |
| results/plot-environment.json | Python、matplotlib、字体及图表输入输出 |
| results/stage6-tests.json | 60项合约/读取/汇总测试结果 |
| docs/course-project-report.md | 研究问题、商业意义、方法、结果、角色成本、讨论与局限 |
| docs/stage6-presentation-notes.md | 约5分钟演示安排、关键截图与常见问答 |
| docs/superpowers/plans/2026-12-01-stage6.md | 阶段实施清单 |

阶段⑤页面截图继续作为报告中的界面素材使用，不重新制造场景，也不把截图当成本数据来源。未生成用户没有要求的Word或PPT，所有报告素材均可编辑Markdown。

## 4. 验证与环境

实验使用Node v24.20.0、Hardhat 3.23.0、ethers 6.17.0、solc 0.8.28、OpenZeppelin 5.4.0；优化runs＝200、编译及执行EVM均为Cancun。配置和合约源码/依赖锁文件哈希保存在experiments.json。

本机绘图使用D:/python/python.exe，Python 3.13.7、matplotlib 3.11.2、Microsoft YaHei。首次检查发现桌面应用自带Python没有matplotlib，实际采用本机已有绘图库，不安装额外Python包。实验本身不依赖Python，只有重新出图需要matplotlib。

```powershell
Set-Location 'D:\互联网金融'
npm ci
npm run experiment
npm run verify:experiment
python scripts/plot_experiments.py
npm test
npm run test:web
npm run typecheck
npm run build:web
```

experiment强制重新编译普通制品并拒绝覆盖率插桩源码；部署和业务Gas分开。实验脚本不依赖运行中的本地节点，不要求钱包授权。

新3项汇总测试加入后，60项测试通过；原有8项前端测试保持通过；类型检查与前端构建通过。页面及钱包代码本轮未变化，沿用阶段⑤9组浏览器验收结果，不把历史浏览器结果称为本轮新测。

## 5. 证据边界与当前项目状态

实验按预设情景确定资金和计算资源，没有采集真实用户数据，也没有测量现实诈骗率、交付质量、平台全部费用、主网延迟或最优启动比例。重复3次不是人群抽样，不进行统计显著性推断。

六个阶段的工程、实验和素材交付已形成闭环；仍独立保留MetaMask扩展人工授权/导入/签名弹窗的现场验收步骤，以及学校具体格式和作者信息的最终整理。无需为了完成课程原型继续扩展平台功能。
