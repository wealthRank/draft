# 六阶段成果导航

本页按项目实施阶段列出交付物，便于在 GitHub 上阅读、复核和复现。

代码目录保存最终通过验证的版本；较早阶段的设计、验收报告与结果快照单独保留。项目在完成六阶段后才首次纳入 Git，因此这些阶段是成果分类，不是六份历史代码快照，也没有补造历史提交。

| 阶段 | 内容 | 成果入口 |
|---|---|---|
| ① 规则与设计 | 研究边界、A/B规则、状态图、接口和验收标准 | [设计规格](superpowers/specs/2026-12-01-crowdfunding-design.md)、[验收场景](acceptance-scenarios.md)、[阶段安排](stage-deliverables.md) |
| ② 环境与部署 | 构造参数校验、本地A/B部署、独立链上读取 | [阶段报告](stage2-verification.md)、[部署测试](../test/deployment.ts)、[部署脚本](../scripts/deploy.ts)、[历史读取结果](../results/stage2-chain-read.json) |
| ③ 核心合约 | 募集、拨款、投票、退款与资金防护 | [阶段报告](stage3-verification.md)、[核心合约](../contracts/Crowdfunding.sol)、[业务测试](../test/Crowdfunding.ts)、[安全测试](../test/security.ts)、[功能场景记录](../results/stage3-smoke.json) |
| ④ 系统复核 | 边界补测、覆盖率、资金快照、消费端接口 | [阶段报告](stage4-verification.md)、[接口约定](page-interface-contract.md)、[系统测试](../test/system-review.ts)、[读取测试](../test/snapshot.ts)、[覆盖率数据](../results/stage4-coverage.lcov) |
| ⑤ 单页演示 | 中文界面、钱包接口、真实本地链浏览器验收 | [阶段报告](stage5-verification.md)、[演示指南](stage5-demo-guide.md)、[页面源码](../web/src/main.js)、[浏览器记录](../results/stage5-browser.json)、[页面截图](../results/stage5-screenshots/live-preview.png) |
| ⑥ 对照实验 | E1—E4、24次运行、189笔回执、结果分析与图表 | [阶段报告](stage6-verification.md)、[课程报告](course-project-report.md)、[结果表](../results/summary.md)、[原始数据](../results/experiments.json)、[实验脚本](../scripts/experiment.ts)、[展示提纲](stage6-presentation-notes.md) |

## 上传内容与复现

仓库包含源码、依赖锁文件、六阶段文档、测试、原始实验记录、图表和截图。`node_modules`、编译缓存、日志、生产构建目录及会过期的本地部署配置不提交；这些文件均可按 README 的命令重建。

例如执行 `npm ci` 安装依赖，`npm run compile` 编译，`npm run deploy:local` 在已启动的本地链上生成 `deployments/localhost.json` 和 `web/public/deployment.json`。实验历史中的公开开发地址、交易哈希及本地路径是验证记录，不包含钱包私钥或账户登录凭据。

运行与验证总入口见 [README](../README.md)，最终报告及素材入口见 [交付索引](delivery-index.md)。MetaMask 扩展人工签名弹窗尚需按演示指南验收。
