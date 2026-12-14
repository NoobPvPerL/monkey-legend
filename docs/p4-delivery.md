# P4整体交付授权与门槛

负责人已要求“按照规划顺序完成P4开发，然后上传github并且构建Workbuddy包”。该授权覆盖完整P4开发后构建交付包、独立验包及GitHub上传；不授权合并main、生产SQL或代替P3宣布验收。尚未明确的规则仍逐批提问。

完整目标为八课程、十六神牌及相应获取／使用／觉醒／陨落机制，不能把A或B检查点当作全P4交付。新包必须同时绑定源码提交、快照文件哈希、版本／修订、SQL迁移字节及实际启用ID。制包前检查缺项和机制标记，独立解压后检验源码、安装／升级事务、重复安装、权限／隐私与服务入口；上传后核对资产和下载哈希。禁止将测试用合成完整清单当成实际已实现内容。

当前仅准备P4制包输入验证和SQL组装工具。A已提交至74a17f3；尚未制作或上传完整P4包。预检失败及历史失败保留，不能改成通过证据。

## 040完整交付预检（内容齐全不等于验收通过）

`node tools/preflight-p4-delivery.mjs --check` 只读取本机源码/迁移并报告进度：`catalogComplete` 是启用范围，`completeP4` 还要有独立验收证据。036及以后必须明确 `p4.enabledGodIds`，并与16条参考定义的 boolean enabled、实际可选角色及当前 TS 名单一致；000–035的目录不反补神牌数据。038仍应报告8神、191张实体，不可从16张参考卡面推断已启用。最终完整目标精确为 040／web-v0.1.29／0.4.8-p4.9。

只有可信本地验收产生报告后才运行：

```sh
node tools/preflight-p4-delivery.mjs --evidence artifacts/p4/<本次040独立验收目录>/evidence.json --require-complete
```

- 确保候选已提交且没有受跟踪的改动；预检从 Git 读取完整 commit 和 tree，从候选 SQL 计算目标及整链 SHA-256，另校验 TS／SQL 牌库和角色一致。无需网络。
- 验收总清单为 `schema: "p4-verification/v1"`、`scope: "isolated-local"`、`candidate`（`version`、`ruleVersion`、`engineRevision`、`sourceCommit`、`sourceTree`、`migrationChainSha256`、`targetMigrationSha256`、`trackedClean:true`），以及 `milestones`。六个里程碑键是 `build / regression / games / rpc / migration / browser`。每项引用为同验收目录下的不同普通文件 `{path,sha256}`，不得回用旧批次、跨目录或用符号链接替代。至少在验收开始和结束时分别核对同一候选指纹。
- 每项机器可读摘要使用 `schema: "p4-milestone/v1"`、相同 `scope` 与 `candidate`、`kind`、真实的进程 `exitCode`、原始日志或报告引用 `run: {path,sha256}`、以及 `checks`。必需键由 `P4_VERIFICATION_CHECKS` 定义，不能省略或用一个通用签字代替。构建引用完整实际 npm 构建日志；浏览器引用实际浏览器 JSON（校验040迁移指纹、四视口、房间与观战公有 RPC、无报错），两者的具体验收项值为 `"passed"`。四类 Vitest 里程碑各引用独立原始 JSON 报告，每个具体验收项值为真实报告中不同的已通过用例 `{suite,test}`（原 `name`／`fullName`）。全回归至少100个实际通过样本，实际完整任务仍须跑全部项目测试，而不是达到最低数字即可。
- 先保留运行命令与原输出，再由负责独立验收的人写摘要与清单；测试夹具、单纯声称通过的 JSON、仅改能力开关不是验收证据。校验用于防止漏项、陈旧或混入错误候选，不是对造假或工具本身可信度的密码学证明。重复、缺失、摘要失败、SHA不符等情形不放行。相同内容的运行报告不要通过改文件名重复交；不同阶段由其独立验证来源负责。
- 如后续生成配对源码／SQL交付清单，完整模式要向 `assertP4Manifests` 传入本次实际验证得到的证明对象，绑定源码 commit/tree、迁移全链和目标哈希。无证据只能显式 `complete:false` 作配对检查，不能生成完整验收结论。
- 预检通过也不构建归档，不调用上传接口、不接触正式环境。可选 `--output` 只在 `artifacts/p4/progress/` 写新报告，避免用新结论覆盖旧证据。
