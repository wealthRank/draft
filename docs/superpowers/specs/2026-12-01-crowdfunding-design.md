# 两阶段拨款众筹：规则与技术设计 v1.0

日期：2026-12-01。阶段：第①步规则设计已形成；软件尚未实现。依据：用户认可的“一个合约、两种拨款模式、一个演示页面”框架。

## 1. 目标与研究解释

在完全相同的募集目标、出资结构和失联情景下，对比：

- A：募集成功后，发起人可一次领取全部资金。
- B：募集成功后先领取 30%，提交进展说明并获得超过全部出资权重 50% 的赞成票后，才能领取余款。

观察可退款资金、发起人实际收款、交易数与 Gas 使用量。通过机制对照解释“资金保护与治理成本的权衡”。参数 30% 和 50% 是本版预设，不能写成研究证明的最优参数。

支持者在概念上取得项目回报而非股份；原型仅实现资金治理，不实现实物回报交付。智能合约执行条件，材料真实性由参与者在链下判断。

## 2. 范围与架构

每部署一个 Crowdfunding 合约实例对应一个项目，构造时固定模式。对照演示部署 A、B 两个实例。初版只在 Hardhat 本地链运行。

| 组件 | 职责 |
|---|---|
| Solidity 合约 | 出资记录、阶段状态、投票、拨款及退款 |
| Hardhat | 编译、部署、本地节点、时间推进及自动化测试 |
| Vite＋原生 JavaScript | 一个页面，显示状态及提供操作按钮 |
| ethers.js v6 | 读合约、提交交易、读取回执和事件 |
| MetaMask | 本地演示身份切换与交易签名 |
| OpenZeppelin ReentrancyGuard | 为资金转出提供额外重入保护 |

不加入业务后端、数据库、代币、NFT、合约升级、跨链、平台抽成、推荐算法、自动审核、物流或真实支付。项目固定介绍放在前端静态文件，进展材料用短说明或本地静态材料路径，链上保存字符串。部署脚本导出 ABI、合约地址和链 ID 给前端，前端不手工复制业务规则。

实现时核对工具版本兼容性并固定精确依赖与 lockfile；设计文档不把未经安装验证的具体版本组合写成可运行事实。工具参考：[Hardhat](https://hardhat.org/docs/getting-started)、[ethers](https://docs.ethers.org/v6/getting-started/)、[OpenZeppelin](https://docs.openzeppelin.com/contracts/5.x/api/utils)。

## 3. 角色与默认参数

- creator：构造时固定的非零发起人地址。
- supporter：累计出资大于 0 的地址。为使本版投票对照清楚，禁止 creator 向自己的项目出资；不解决其他关联地址代投问题。
- observer：任意地址，可读取状态和在到期后调用结算，但不能领取他人资金或修改规则。
- 标准演示：一个 creator、三个 supporter，目标 10 个测试 ETH，出资为 5、3、2。
- A、B 使用相同募集截止时间 D0。B 材料提交截止 D1＝D0＋3 天，投票截止 D2＝D0＋7 天。D1＜D2 保证至少 4 天的材料审阅与投票区间。
- 本地演示通过开发脚本推进链上时间；等待区间无需真的耗时数日。页面显示当前链上时间，机器时钟仅用于展示参考。
- 时间、目标、模式、发起人均不可修改。创建时要求目标大于 0、D0 大于当前区块时间；B 要求 D0＜D1＜D2。A 的 D1、D2 使用 0。

## 4. 募集规则

状态为 Funding 且 block.timestamp＜D0 时可出资，单次金额大于 0。允许同一支持者多次出资并累加。

本版不接受超额募集：若本次出资使总额超过目标，整笔交易回退，不自动截取或退回差额。达到目标后仍须等到 D0 才能结算，避免 A、B 的比较时间不同。

任意地址在 block.timestamp≥D0 时可调用 finalizeFunding()：

- 募集总额＜目标：进入 Refundable，冻结全额退款池。
- 募集总额＝目标且模式 A：进入 PayoutReady，发起人可领取全部募集资金。
- 募集总额＝目标且模式 B：进入 Reviewing，开启两阶段流程。

合约不会定时自行执行。若结算延迟，其他行为仍受原先的 D0、D1、D2 限制，不能通过延迟结算延长提款或投票时间。

## 5. A 模式拨款

仅 creator 在 PayoutReady 状态可调用 withdrawFinal()，领取尚未拨付的全部募集资金，成功后进入 Completed。

没有进展投票和募集成功后的退款条款。若发起人一直不提款，资金仍保留在合约，不能把“可领取”报告成“已经支出”。失联对照实验明确安排在提款完成后。

## 6. B 模式拨款和投票

### 6.1 启动资金

启动金额 S＝floor(R×30/100)，R 为固定的募集总额。

creator 在 Reviewing 状态且当前时间＜D1 时可调用 withdrawStartup() 一次。先记录领取标志和实际拨款额，再对外转账，失败则整笔交易回退。S＝0 时仍允许记录领取标志，跳过零金额外部转账，使极小金额测试有明确行为。

creator 未在 D1 前领取启动资金，则后续不能补领。D2 后结算时，这部分未拨付资金也进入退款池，而非假定其已经支出。

### 6.2 进展说明与投票

creator 必须已经完成启动资金领取，才能在当前时间＜D1 时提交一次非空进展说明（最多 512 字节），提交后不可修改。这里只限制链上内容与流程，不能保证材料真实或链接永久可用。

材料提交后、当前时间＜D2 时支持者可调用 vote(bool support) 一次。赞成和反对均记录权重。权重为募集结束后的累计出资额，不随投票时间改变，不允许转移，不发行代币。

通过条件为 yesWeight＞floor(R/2)，即严格超过全部出资权重的一半。分母不是已投票金额；未投票不会增加赞成权重。恰好 50% 不通过。

不提前结算；必须等待 D2，即使赞成权重已经足够。这样两种投票结果使用相同观察期限。

### 6.3 第二阶段结算

任意地址在 Reviewing 状态且当前时间≥D2 时可调用 finalizeReview()：

- 已提交说明且通过：进入 PayoutReady，creator 可调用 withdrawFinal() 领取 R−paidOut，随后进入 Completed。
- 未提交说明、赞成不足、全部弃权：进入 Refundable，冻结退款池 P＝R−paidOut。

未领取启动资金时 P＝R；已领取时 P＝R−S。截止后不能再提交说明、投票、领取启动资金或改变结果。

若 finalizeFunding() 到 D2 后才调用，成功的 B 仍先进入 Reviewing；随后任何人可以立即调用 finalizeReview()，此时启动资金和说明窗口均已过期，最终全额可退款。无后台定时任务也不会永久阻塞结算入口。

## 7. 退款、舍入与核算

进入 Refundable 时记录固定的 refundPool，不使用每次领取时不断变化的余额作为计算基数。支持者主动调用 claimRefund()：

refund_i＝floor(contribution_i×refundPool/R)。

调用前要求该地址有出资且尚未退款；先记录已领取和累计退款，再转账，失败回退全部状态。多人领取顺序不影响金额。不遍历支持者批量转账，避免用户增多后一次结算超出 Gas 限制。

募集失败且 R＝0 时，不存在有出资的领取人；quoteRefund(address) 返回 0，不能除以 0。

全额退款可以精确退回每人本金。部分退款的整数除法可能产生舍入余款，最多为领取人数减 1 wei。本版不提供管理员提走余款的权限，余款留在合约并在统计中披露；不把它算成已经退款。

核算量：raised＝R、paidOut＝实际已拨付、totalRefunded＝实际已退款。Refundable 状态还记录 refundPool、已领取人数和剩余负债。

正常、没有外部强制转入资金的测试中：R＝paidOut＋totalRefunded＋合约余额。所有领取完成后，余额仅为明确披露的舍入余款。

所有业务支付上限按记账金额确定，不能用 address(this).balance 直接确定可拨款或可退款额。额外强制转入资金不计入募集或退款池；若存在，额外余额与协议负债分开报告。

金额使用 wei 整数；比例乘除使用能避免中间溢出的整数运算，例如兼容版本的 OpenZeppelin Math.mulDiv。前端用 ethers parseEther / formatEther 转换，禁止用 JavaScript Number 处理 wei。

## 8. 状态图

```mermaid
stateDiagram-v2
    [*] --> Funding
    Funding --> Refundable: D0 到期且未达标
    Funding --> PayoutReady: D0 到期且达标，A 模式
    Funding --> Reviewing: D0 到期且达标，B 模式
    Reviewing --> Reviewing: D1 前领取启动资金及提交说明
    Reviewing --> Reviewing: 说明提交后至 D2 前投票
    Reviewing --> PayoutReady: D2 到期且赞成权重超过 50%
    Reviewing --> Refundable: D2 到期且未通过或未提交说明
    PayoutReady --> Completed: 发起人领取全部可拨款余额
    Refundable --> Refundable: 各支持者独立领取退款
    Completed --> [*]
```

Refundable 保留为终态，不因为一个人领取就变为 Completed。页面通过个人领取标志和退款总额显示进度；0 募集的失败项目也可以自然结束。

## 9. 合约接口草案

以下是待实现的接口约定，不代表目前存在代码。

| 接口 | 权限和作用 |
|---|---|
| constructor(address creator, uint256 goal, uint256 fundingDeadline, uint256 submissionDeadline, uint256 reviewDeadline, Mode mode) | 固定参数；验证模式及时间关系 |
| contribute() payable | 非 creator 的支持者在募集期出资 |
| finalizeFunding() | 任意人到 D0 后结算募集，一次 |
| withdrawStartup() | B 的 creator 在 D1 前领取启动款，一次 |
| submitProgress(string progressRef) | B 的 creator 领取启动款后，D1 前提交说明，一次 |
| vote(bool support) | B 的出资者在有效区间投票，一次 |
| finalizeReview() | 任意人到 D2 后结算 B 的投票，一次 |
| withdrawFinal() | creator 领取 A 全款或 B 获批尾款，一次 |
| claimRefund() | 有出资的支持者领取自己份额，一次 |
| quoteRefund(address account) view returns (uint256) | 未进入退款状态或已领取时返回 0；否则返回个人可领金额 |

公开读取：mode、state、creator、goal、fundingDeadline、submissionDeadline、reviewDeadline、raised、paidOut、refundPool、totalRefunded、startupClaimed、progressRef、yesWeight、noWeight、contributions(address)、hasVoted(address)、hasRefunded(address)。

枚举 Mode：Single、Staged。枚举 State：Funding、Reviewing、PayoutReady、Refundable、Completed。

建议事件：Contributed、FundingFinalized、StartupWithdrawn、ProgressSubmitted、Voted、ReviewFinalized、FinalWithdrawn、RefundClaimed。事件携带涉及地址、金额或结果；材料与状态读方法保持一致。

错误至少区分：错误模式、错误状态、错误身份、截止时间未到、窗口已关闭、零出资、超过目标、重复操作、无出资、材料为空或超长、转账失败。以合约判断为准，页面隐藏按钮不构成权限控制。

## 10. 资金算例

标准例：R＝10 ETH；三人 c＝5、3、2 ETH。B 启动款为 3 ETH。

| 情景 | paidOut | refundPool | 三人可领退款 |
|---|---:|---:|---|
| B 已领启动款，未提交说明 | 3 | 7 | 3.5、2.1、1.4 ETH |
| B 未领取启动款 | 0 | 10 | 5、3、2 ETH |
| B 已提交，5 ETH 支持者独自赞成 | 3 | 7 | 3.5、2.1、1.4 ETH |
| B 已提交，5 和 2 ETH 支持者赞成 | 3（尾款领取前） | 0 | 无退款；可领尾款 7 ETH |
| A 发起人已经领取全部 | 10 | 0 | 无募集成功后的链上退款入口 |

舍入例：R＝101 wei；出资 34、34、33 wei。S＝30 wei，P＝71 wei。退款为 floor(34×71/101)＝23、23、floor(33×71/101)＝23 wei，合计 69 wei，余款 2 wei。核算为 101＝30＋69＋2。

## 11. 安全与研究局限

- 使用 Checks-Effects-Interactions 和 ReentrancyGuard；对外转账失败必须回退。后续自动化测试包含恶意接收合约。
- 角色判断、期限和金额约束都在合约实现，前端仅帮助用户操作。
- 合约不自动验证照片、说明或实物交付。错误批准、串谋和关联账户仍可能使全部资金拨出。
- 资金权重投票可能被大额支持者控制。禁止 creator 本地址出资不能解决关联地址控制。
- 投票不通过既可能是项目有问题，也可能是支持者不参与。不能把退款等同于识别了欺诈。
- A、B 的差异是自定义拨款规则；不能将实验推论写成对中心化和去中心化优劣的普遍结论。
- 当前只设计两阶段，不开展多里程碑、争议仲裁、身份认证或代币经济研究。

## 12. 本阶段验收

已明确模式、金额、时间边界、状态转换、角色权限、迟到结算、无人投票、启动款未领取、退款顺序和舍入。后续实现以本文及验收场景为准；软件验证结果只能在实际运行后记录。
