# 《应猴传说》P4 开发交接 · 2026-12-13

**从 `p4/gods-courses` 接手，先补 D 批。** 本次交接保留未完成代码。默认应用仍为 0.4.2-p4.3 / web-v0.1.23 / schema 2 / 修订 34，只开放六门课程。035 是开发候选，勿在生产运行。本文优先说明接手状态，旧 README、阶段文档中的“当前”只对应各自日期。

| 定位 | 内容 |
| --- | --- |
| `b4a314f` → `1401734` | main 后的独立 P3 大帝汶快照，含当时未跟踪的源码、031、规则与测试。仅克隆 main 会缺内容 |
| `74a17f3` / 032、`217d999` / 033 | A 大逼兜、十佳及选课，B 红温、军训 |
| `p4-c-stable` → `706efd8` / 034 | C 跑饭、树兰医学。稳定指本地验证，非线上验收 |
| `d551f5a` / 035 | D 通校、洗澡的开发现场，含失败样本和候选 SQL |
| `p4-handoff-01` | 上述现场加交接文档与复测记录。以后分支可前进，勿移动标签 |

## 一、第一轮操作

先读 [协作规则](docs/AGENTS.md)。在空目录用 Git 克隆，已有同名目录先查状态，不覆盖。Windows 建议在克隆时保留 Git 里的 LF，避免 SQL 字节比较受自动换行影响。无需原开发者的盘符、密钥或生产配置。

~~~powershell
git clone -c core.autocrlf=false --branch p4/gods-courses https://github.com/NoobPvPerL/monkey-legend.git monkey-legend-p4
cd monkey-legend-p4
git status -sb
git remote -v
git log -7 --oneline
git rev-parse 'p4-c-stable^{commit}' 'p4-handoff-01^{commit}' HEAD
git diff --stat p4-c-stable..p4-handoff-01 -- apps packages database tools tests
~~~

首次交接 HEAD 与交接标签应一致。若分支已有后续提交，先审阅差异，勿重置。比较稳定版用 git diff 或另克隆一份。后续改动可从最新 P4 分支开个人分支，PR 目标选 **p4/gods-courses**，不要默认发往 main。无写权限时先联系仓库管理员，勿传令牌给 Codex。

先向接手人列出验证范围、输出路径及预期，遵守协作规则。Node 22.12+ 的 22.x 或 24.x，交接机使用 Node 24.19.0、npm 11.17.0。按锁文件安装，勿随意升级依赖。以下从仓库根目录逐条执行，失败先停查原因。

~~~powershell
npm ci --no-audit --no-fund
npm run build
node tools/generate-p4-d.mjs --check
node tools/verify-p4-regression.mjs --output artifacts/p4/recheck-01 -- tests/p4/courses-d.test.ts tests/p4/movement-d.test.ts tests/p4/combat-d.test.ts tests/p4/sql-d.test.ts tests/p4/courses-c.test.ts tests/p4/rpc-upgrade-c.test.ts --maxWorkers=1 --testTimeout=60000
git status -sb
~~~

每次换新输出目录。build 含类型检查、Vite 客户端及服务端构建。npm run dev 启动前端 http://127.0.0.1:5184 ，和界面审查服务互斥。网关 5284、RPC 5384 预留给本地隔离环境。前端启动不证明在线数据库就绪。测试通过 tests/p2/database.ts 建独立 PGlite 并按指定修订装迁移，无需云库。不要运行云端验证或向生产发指令。

全量回归用 `node tools/verify-p4-regression.mjs --output artifacts/p4/full-recheck-01 -- --maxWorkers=1 --testTimeout=60000`。该工具分流 A/B/C 测试产物并备份继承证据，若中途被打断先查 git status。勿直接覆盖 artifacts/p4/a、b、c 和原 P3 证据。历史报告中的本机路径仅供溯源。原仓库隔离审计依赖当时的本地原件，新机器不应凭空补造。

## 二、证据与阅读顺序

- [开发状态](docs/p4-development-status.md) · [规划](docs/p4-plan.md) · [24 项来源与缺项](docs/p4-inventory.md)。原始转录在 docs/cards 与 assets/cards，结合 docs/rule.md、rules-spec.md、rule-decisions.md 阅读。保持原文，网页差异另记。
- [P3 交接](docs/p3-handoff.md)及 [大帝汶验证](docs/p3-dadiwen-validation.md)。P2 负责人已确认上线及真人通过，P3 由原工作线验收。P3 后续只按审查过的差异同步，应豪冲撞暂无确认 bug。
- 历史网页规则从 [v23](docs/web-rules-v0.1.23.md) 逆向阅读继承链。A/B/C 的具体裁定及验证见 docs/p4-{a,b,c}-decisions.md 与对应 validation.md。C 有 1679 项全量、12 场 1639 条指令、80 张视口图，限 C 本地证据。
- D 先读 [负责人裁定](docs/p4-d-decisions.md) 与 [逐入口映射](docs/p4-d-implementation-mapping.md)，含最后确认的随行方式。交接前在 d551f5a 的全新本地克隆使用 npm ci --offline（已有缓存），构建和 035 --check 通过。上述六文件共 **46/46**，D TS 15、D 数据库 10、C 核心 16、C RPC 5，见 [复测报告](artifacts/p4/handoff-01/regression.json)。仅 C 有这组公开 RPC 测试，D 的私有 dispatch 不能替代公开 RPC。
- [D 原始记录](artifacts/p4/d) 中 sql-behavior-first.json 为 9/10，旧版闪现用例的目的地已改为 r3c4，复测 10/10。compat-and-ts-current.json 为 35/36，C RPC 超时单跑 5/5。保留两次历史结果。交接未跑 D 全量、完整局、四视口或实机。

## 三、如何继续 D

1. **先补随行回归。** 在 tests/p4/movement-d.test.ts 和 sql-d.test.ts 对照。建议用西帝汶 040 带 048，飞船 074 到 r3c8，检查无通校乘客看不到 r4c8 且伪造提交被拒，持课者可进。再用步行到同格验证无课随行可进。核对保存重载、选项和最终状态，先确认夹具合法。此为待测设计。
2. **逐入口核查。** packages/game-core/src/index.ts 负责调度和通用位移，stage3-engine.ts 负责随行，p3-e.ts 负责移动许可。核查交换两端预检、普通传送、手表、回家、驱逐、跑饭、推撞与落格。重点对照 SQL 的 choose_before_stage4、stage3_actions、stage3_play_before_stage4。强制移出需验证 30 秒超时拒绝、与既有许可合并、断线恢复、无重复扣费和无半次交换。
3. **核查结算。** p4-d.ts、p4-policy.ts 维护课程与私有暂存，stage4-combat、counter、equipment、map-engine 处理损失。检查偷取、交付、LMM／贡赋等延迟 HP/AP/手牌/装备损失的来源序号，黄虫双逻辑牌沿用同一根事件。洗澡只取消本人的待结算负面，保留其他目标、已结算资源、课程、技能及天道扣血。新事件照常检查。通校按原群体身份判定，单体距离严格等于 2。
4. **两端同时维护。** 客户端 apps/client/src/P4Courses.tsx、OnlineBoard.tsx 只发意图，packages/online/src/protocol.ts 校验。费用、时间、骰子、目标、私密视图由数据库裁决。对照 packages/game-data/src/p4-courses.ts 和 versions.ts。改 database/engine/p4-d.sql、tools/p4-d-patches.mjs、tools/generate-p4-d.mjs 后用 `node tools/generate-p4-d.mjs` 仅重生 035，再用 --check 核对。禁止改 000—034。当前 package.json 的 catalog 脚本只到 C。
5. **补公开路径及兼容。** 参考 tests/p4/rpc-upgrade-c.test.ts、full-game-c.test.ts 和 tools/verify-p4-c-*.mjs。验证 034→035 回滚、重复安装、旧 v23 选角和存档仍六课，新 v24 八课一槽。伪造、过期、重复、超时与重连须覆盖。玩家仅自己手牌，观众按 P2 可见四手，观察者预测、内部随机、私有响应帧不公开。
6. **最后切默认并验收。** 对齐 packages/online/src/version.ts、健康检查、package 与锁文件、生成校验链、数据库只读校验、网页规则、开发及验证记录。目标 0.4.3-p4.4 / v24 / 修订35。完整局逐指令 TS/SQL 对照，53 普通角色、76 种 191 实体守恒。回归猴五、猴十六、水母、黄虫、人机与小原始人、观察者、封印和移动链。PC、手机窄屏、横屏等四视口保留截图，检查技能直显与观战退出。视口和实机分别标注。

## 四、D 之后

[已批准 G0](docs/p4-g0-proposal.md) 用 036/v25，先做独立神角色、显式房间开关、合法陆地出生、救援／觉醒／死亡／陨落去重及复活边界。底座不启用神牌。037—040/v26—29 预留给 G1—G4，[G1 提案](docs/p4-g1-proposal.md) 及后续 16 神逐牌规则仍待批准。勿擅自增加人数、3v3、主题色或平衡调整。

本次仅交接 Git 开发现场。后续完整制包看 [交付门槛](docs/p4-delivery.md)，只读检查 `node tools/preflight-p4-delivery.mjs --check --require-complete` 在不完整阶段不应通过。获准后再做版本绑定、独立解压、安装升级、哈希与下载复核。不得沿用其他对话的发布权限。

## 五、可直接发给 Codex

> 接手《应猴传说》P4。先只读核对当前目录、Git 状态、远端和 p4/gods-courses 分支与 p4-handoff-01、p4-c-stable 的差异，完整读 docs/AGENTS.md、P4-HANDOFF.md 及链接的规则、裁定与证据。保留本地改动。先汇报 D 批真实状态和缺口，列出复测、随行回归及后续改动的文件、兼容影响与验收方式，等我确认再改动和构建。只用隔离 PGlite，按 D → G0 → 逐批批准的 G1—G4 推进。不要改历史迁移、升级旧局、写生产、发布或合并 main。遇到未裁定问题集中提问。
