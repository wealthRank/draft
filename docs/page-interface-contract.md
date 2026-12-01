# 页面与实验脚本接口约定（第④阶段）

用途：为第⑤阶段单页界面和第⑥阶段实验提供一致的数据口径。本文描述已验证的合约接口，不代表页面已经制作。

## 1. 数据源与读取入口

部署配置来自 web/public/deployment.json，包含 chainId、creator、goalWei、fundingDeadline、contracts.A/B（address、mode、submissionDeadline、reviewDeadline、blockNumber、交易记录）、abi。

- read:local：只用于新部署实例的 Funding/零余额验收，保留原用途。
- inspect:local：新入口，读取当前业务状态，不要求处于 Funding；输出 results/stage4-local-inspection.json。
- scripts/lib/campaign-snapshot.ts 的 readCampaignSnapshot(provider,address,abi,account,fromBlock)：可在测试或后续消费程序复用。fromBlock 必须不晚于部署区块，缺少出资事件时会报错，不能静默少算负债。

当前快照模块用于Node.js脚本和接口验收，包含node:assert校验，不直接作为浏览器模块导入。单页前端按下表以ethers读取同一ABI并保持相同资金口径；无需为此增加后端服务。

快照先确定一个区块号，然后用同一 blockTag 查询所有字段、余额和事件，返回 blockNumber、blockHash、chainTimestamp。展示期限和按钮状态应依据链上时间；交易提交时仍由合约按实际入块时间裁决，页面预判不能保证交易成功。

所有金额与 uint256 期限以十进制字符串输出；展示时金额用 formatEther，计算用 BigInt。时间显示前检查能否安全转换成 Date 支持的范围，不把任意 uint256 直接强转成 JavaScript Number。普通演示期限可正常显示。

## 2. 主要读取字段

| 页面内容 | 合约来源/快照字段 |
|---|---|
| A/B模式 | mode＝0/1；快照 mode |
| 阶段 | state枚举0—4对应Funding、Reviewing、PayoutReady、Refundable、Completed |
| 项目目标和募集进度 | goal/raised；goalWei/raisedWei |
| 三个截止时间 | fundingDeadline/submissionDeadline/reviewDeadline；A后两个为0，显示为不适用 |
| 已拨付、已退款 | paidOut、totalRefunded；paidOutWei、totalRefundedWei |
| 固定退款池 | refundPool；refundPoolWei；不是当前余额 |
| 当前实际余额 | provider.getBalance；balanceWei |
| 待领取的准确退款负债 | 对事件中全部出资地址逐个求quoteRefund后相加；unclaimedRefundWei |
| 最终舍入余款 | 仅在Refundable且所有出资地址hasRefunded均为true时显示roundingResidueWei，否则为null |
| 强制转入额外余额 | balance−(raised−paidOut−totalRefunded)；extraBalanceWei |
| 说明材料 | progressRef；按普通文本显示，不把用户提交字符串直接插入HTML |
| 投票 | yesWeight/noWeight；yesWeightWei/noWeightWei；分母始终为raised |
| 当前账户 | account.address/contributionWei/voted/refundClaimed/refundWei |
| 个人出资者列表 | 从Contributed事件去重；supporters数组，每人金额与映射核对 |

quoteRefund＝0不能单独说明“已领取”：无出资、非退款阶段、已领完、取整为0都可能出现。按钮必须同时看状态、出资额和hasRefunded。尚未领取的0wei份额可以调用claimRefund记录领取状态；界面要明确说明金额为0。

不用refundPool−totalRefunded直接标成“待领取退款”，因为这个差额可能包含舍入余款。退款池也不因每个人领取而减小。

## 3. 操作按钮的启用条件

共同前提：已连接正确chainId和有效部署地址，交易未在等待签名/确认。账户比较使用规范化地址。以下仅为页面预判，最终权限由合约确定。

| 操作 | 必须满足 |
|---|---|
| contribute | Funding；链上时间＜D0；账户不是creator；输入金额＞0且≤goal−raised |
| finalizeFunding | Funding；时间≥D0；任何账户可调用 |
| withdrawStartup | B；Reviewing；creator；时间＜D1；startupClaimed=false |
| submitProgress | B；Reviewing；creator；时间＜D1；startupClaimed=true；progressRef为空；输入UTF-8字节数1—512 |
| vote | B；Reviewing；已有说明；时间＜D2；账户出资＞0；hasVoted=false |
| finalizeReview | B；Reviewing；时间≥D2；任何账户可调用 |
| withdrawFinal | PayoutReady；creator；显示可领金额raised−paidOut |
| claimRefund | Refundable；账户出资＞0；hasRefunded=false，不要求quoteRefund＞0 |

即使达到募集目标，仍等待D0；即使赞成票已超过50%，仍等待D2。到期不会自动发送结算交易。Funding在D0后仍可显示，但必须显示“已到期，等待结算”，不能只看枚举开放出资。

拒收者不影响别人退款；Refundable即使全部领完仍保持该状态，页面应根据领取标志和负债显示“退款完成”，不能等待Completed。Completed表示发起人成功领完。

## 4. 事件与实验口径

全部8类事件已在真实交易用例核对：Contributed、FundingFinalized、StartupWithdrawn、ProgressSubmitted、Voted、ReviewFinalized、FinalWithdrawn、RefundClaimed。

事件按区块号、交易索引、日志索引排序。展示历史可从部署blockNumber起查询；每次交易receipt.status＝1后再刷新快照；失败交易不能当成已执行金额累计。发生网络/账户切换时先清除旧快照再读取，避免跨项目拼接数据。

正式实验从交易回执取gasUsed并按统一范围统计；只读调用和开发时间推进不计交易成本。快照用于核对终态，不用余额变化直接推算资金收益（账户余额还包含Gas费用）。

本地课程实例数量小，可扫描完整事件并逐人读取；大量用户场景需要分页/索引服务，不在本项目实现。

## 5. 错误处理

ABI包含自定义错误，用ethers Interface.parseError解码错误数据；不要依赖Hardhat某一版的错误文本。对无合约代码、链ID不符或日志不完整，暂停操作并提示重新部署/修正配置。

合约错误区分WrongState、WrongMode、Unauthorized、TooEarly、WindowClosed、ZeroContribution、GoalExceeded、AlreadyClaimed、NoContribution、TransferFailed、StartupNotClaimed、InvalidProgress、AlreadySubmitted、NoProgress、AlreadyVoted等。gas不足、用户拒绝签名、RPC断开属于钱包/网络错误，不应伪装成业务权限错误。
