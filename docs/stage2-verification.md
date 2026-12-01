# 第②阶段验证报告：环境与最小部署

日期：2026-12-01。实施范围：用户批准框架中的第②步。结论：本机已实际跑通编译、部署测试、本地 A/B 部署及独立链上读取；业务资金流程尚未实现。

## 1. 本阶段意义

第一阶段将研究问题写成了规则；本阶段验证这些规则能够作为合约参数部署到本地以太坊开发链，并由程序独立读取。后续可以在同一环境增加出资、拨款、投票和退款，沿用部署与测试入口，不必另搭一套系统。

参数校验在链上完成，避免创建零目标或期限冲突的项目。ABI 和地址自动导出，未来页面使用同一份接口，减少手工复制导致的错误。

## 2. 实际环境与依赖

| 项目 | 实际版本 |
|---|---|
| Node.js | 24.20.0 |
| npm | 11.19.0 |
| Git | 2.55.0.windows.3（本目录尚未初始化 Git 仓库） |
| Hardhat | 3.23.0 |
| hardhat-ethers | 4.2.3 |
| hardhat-mocha | 4.0.2 |
| ethers | 6.17.0 |
| Mocha | 12.0.3 |
| TypeScript | 5.9.3 |
| solc / Solidity | 0.8.28，EVM 目标 cancun，优化器 runs＝200 |

所有依赖安装在项目目录，package.json 固定直接依赖版本，package-lock.json 锁定依赖树。Hardhat 配置直接使用本地 solc/soljson.js，不依赖运行时下载编译器。OpenZeppelin 尚未安装，因为本阶段没有资金转出；在资金规则阶段再按实际需要添加。

## 3. 交付物

| 文件 | 内容 |
|---|---|
| contracts/Crowdfunding.sol | 一个最小业务合约，包含模式/状态枚举、7个公开读取字段、构造参数校验 |
| test/deployment.ts | 13项真实部署测试：两种合法配置及11种无效参数场景 |
| hardhat.config.ts | 本地编译器、ethers/Mocha 插件、开发网络配置 |
| tsconfig.json | TypeScript 检查配置 |
| package.json、package-lock.json | 固定依赖与6个 npm 操作入口 |
| scripts/deploy.ts | 部署 A/B，等待回执、验证参数并导出 ABI 与地址 |
| scripts/read.ts | 新建连接，独立检查代码、参数、余额及部署回执，输出结果 |
| deployments/localhost.json | 本轮本地部署清单，节点重启后需要重建 |
| web/public/deployment.json | 与部署清单相同的未来页面配置；本轮没有页面 |
| results/stage2-chain-read.json | 实际查询结果、地址、交易哈希和部署 Gas 的记录 |
| .gitignore | 排除依赖、构建缓存和易过期的本地部署配置 |
| README.md | PowerShell 安装、编译、测试、启动、部署和读取步骤 |
| docs/superpowers/plans/2026-12-01-stage2.md | 本阶段实施清单与范围 |

## 4. 测试证据

先写 A 模式部署测试；没有合约时以 Artifact not found 失败。实现只读骨架后该测试通过。再加入参数校验测试，在没有构造校验的版本上出现 10 项 Missing expected rejection；加入校验后全部通过。非法枚举模式由 Solidity ABI 解码器拒绝，不需要重复实现该校验。

部署测试总计 13 项：

1. A 的合法配置与初始 Funding 状态、零余额。
2. B 的合法配置及分开的材料、投票截止时间。
3. 零发起人地址。
4. 零目标金额。
5. 已过期募集截止时间。
6. 募集截止时间恰好等于部署区块时间。
7. A 使用非零材料截止时间。
8. A 使用非零投票截止时间。
9. B 材料截止早于募集截止。
10. B 材料截止等于募集截止。
11. B 投票截止早于材料截止。
12. B 投票截止等于材料截止。
13. 非法模式值 2。

这些用例覆盖本阶段的构造规则及 T01 对应边界，不表示整个 T01—T26 业务验收已经完成。

额外进行了两项读取脚本故障注入：暂时将导出链 ID 改为 1，脚本非零退出并提示 wrong chain ID；暂时替换为没有代码的地址，脚本非零退出并提示 no contract code。每次修改后恢复原配置，最后重新执行正常读取成功。

## 5. 本地部署结果

仅监听 127.0.0.1:8545，chainId＝31337。A/B 使用同一发起人、目标 10 测试 ETH 和相同募集截止，B 的材料截止为 D0＋3 天，投票截止为 D0＋7 天。

| 项目 | A：一次性拨款配置 | B：两阶段配置 |
|---|---|---|
| 合约地址 | 0x5FbDB2315678afecb367f032d93F642f64180aa3 | 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512 |
| 模式值 | 0 | 1 |
| 初始状态 | Funding | Funding |
| 目标 | 10 测试 ETH | 10 测试 ETH |
| 合约余额 | 0 | 0 |
| 部署 Gas | 184869 | 184972 |

以上为本轮最小合约的真实部署记录，完整交易哈希见 results/stage2-chain-read.json。部署 Gas 只衡量当前骨架，不能用作最终拨款机制成本对比；业务方法加入后必须重新测量。

## 6. 实际执行入口

```powershell
npm run compile -- --force
npm test
npm run typecheck
npm ls --depth=0
# 独立终端运行并保持节点：
npm run node
# 另一终端运行：
npm run deploy:local
npm run read:local
```

编译成功；部署测试 13 passing、0 failing；TypeScript 检查无错误；依赖树检查无缺失；部署和读取均退出码 0。无需钱包扩展；本阶段由脚本使用本地开发账户。

## 7. 当前限制与下一步

当前合约没有 contribute、finalizeFunding、投票、提款、退款等业务方法，也不能直接接收普通 ETH 转账。不要把部署成功等同于众筹原型已完成。第③阶段在此合约上先实现募集、A 模式拨款和全额退款，再实现 B 的两阶段规则。

本地节点是临时开发状态，重启清空状态；配置和 ABI 应重新导出。已有记录是本轮证据，不保证下一次地址或交易哈希不变。
