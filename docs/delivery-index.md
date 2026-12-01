# 最终交付索引

本项目按六阶段完成规则、合约、验证、页面和正式实验。优先阅读以下内容：

| 需要做什么 | 文件 |
|---|---|
| 理解项目与复现入口 | [README](../README.md) |
| 写课程报告 | [报告正文素材](course-project-report.md) |
| 查正式结果与增量 | [自动汇总表](../results/summary.md) |
| 放入汇报图 | [PNG](../results/figures/experiment-comparison.png)、[SVG](../results/figures/experiment-comparison.svg) |
| 准备约5分钟展示 | [演示提纲与问答](stage6-presentation-notes.md) |
| 启动页面和配置演示钱包 | [启动与演示指南](stage5-demo-guide.md) |
| 查看核心实现 | [合约](../contracts/Crowdfunding.sol)、[页面](../web/src/main.js)、[正式实验脚本](../scripts/experiment.ts) |
| 复核逐笔数据与环境 | [原始实验](../results/experiments.json)、[数据核验](../results/stage6-data-verification.json)、[复跑核对](../results/stage6-reproducibility.json) |
| 看自动化结果 | [60项合约/读取/汇总测试](../results/stage6-tests.json)、[9组浏览器验收](../results/stage5-browser.json) |
| 查阶段成果和限制 | [第⑥阶段报告](stage6-verification.md)、[完整阶段安排](stage-deliverables.md) |

工程入口：npm ci安装；npm test、npm run test:web、npm run typecheck、npm run build:web检查；npm run experiment和npm run verify:experiment复跑实验；python scripts/plot_experiments.py出图。

页面需要本地链、部署和Vite服务，见指南。脚本实验不依赖外部网络服务、不消耗真实ETH。阶段⑤浏览器测试使用隔离真实本地链与测试钱包接口，MetaMask扩展本身的首次授权和签名弹窗保留人工验收。学校指定的作者信息、版式和最终提交文件格式按课程实际要求整理。
