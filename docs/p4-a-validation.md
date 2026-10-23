# P4 A本地验证与审阅入口

2026-10-24，Asia/Hong_Kong。当前候选 **0.4.0-p4.1／web-v0.1.21／schema2／修订32**。仅course-001大逼兜、course-005十佳学子；53普通角色、76种191基础牌实体不变。A的实现与本地验证完成，等待负责人审阅；不代表P4阶段结项、生产部署或真人验收。

## 可复核的最终结果

| 项目 | 实际结果／证据 |
|---|---|
| 本批最终复验 | **39／39通过**：[final-recheck-2.json](../artifacts/p4/a/final-recheck-2.json)。包含P4全部31项、网关4项、安装3项、跨进程持久化1项 |
| P4完整对局 | **12场／1222条指令**，FFA与2v2各6场，逐指令比较TS／SQL完整状态；每步validateState含191实体守恒。含18次课程斩杀、18次刷新窗口；[场次汇总](../artifacts/p4/a/game-summary.json)及同目录full-game-*.json |
| 真实RPC浏览器 | **16组流程、20次RPC操作、44张截图**；12次game操作比较真实RPC后完整TS／SQL状态，另4次draft-pick、4次ml_watch退出。不是用前端计算冒充数据库结果；[浏览器报告](../artifacts/p4/a/browser-review.json)、browser-rpc/逐次记录 |
| 视口 | 1200×900、390×844、320×740、844×390；选课、选牌后技能直显、刷新、十佳弃牌、观战退出。未检出横向溢出，退出按钮在四种视口可操作 |
| 类型／构建 | typecheck、build通过：[typecheck.log](../artifacts/p4/a/typecheck.log)、[build-final.log](../artifacts/p4/a/build-final.log)。保留Vite单chunk超过500kB提示，未擅自加入性能／主题改造 |
| 数据及生成器 | verify:catalog、verify:data、verify:db-data、generate-p4-a --check通过；187图与4份原始文档SHA256一致。见catalog-final.log、assets-final.log、db-data-final.log |
| SQL审计／权限 | [verify-p4-a.sql](../database/verify-p4-a.sql)只在本地PGlite执行：[read-only-verification.json](../artifacts/p4/a/read-only-verification.json)。两角色均无ml_private／ml_p4a访问与直接发动权限；只开放既有公开RPC |
| 原工作区及冻结输入 | [隔离最终审计](../artifacts/p4/a/isolation-final.json)：来源1762文件与复制时哈希一致，Git HEAD／分支／status不变；P4内000—031共32迁移及972继承证据文件均保持原字节 |
| 本批源码绑定 | [source-snapshot.json](../artifacts/p4/a/source-snapshot.json)、[逐文件哈希](../artifacts/p4/a/source-files.json)。基线提交1401734f16e972caab5daa85e528a630b1445bb5；本批源码改动留在P4分支工作区供审阅，未推送或合并 |

最终39项不是声称“所有历史用例首次全绿”。全量首轮及中间失败记录均保留，说明如下。

## 基线复验与失败记录

副本在实施前重跑继承1550项，初轮1541／1550：七项为沙箱回环拒绝／资源环境，两项超时。允许本地回环并先完成构建后，网关与H选角复验通过；旧P2-I02的15秒完整安装＋重复安装仍超时。[基线全量](../artifacts/p4/isolation/baseline-regression.json)、baseline-recheck*.json、baseline-install-only.json均保留。

对冻结000—031独立运行原P2-I02的全部权限、安装、重复安装和身份断言，通过，用时约15.109秒：[独立诊断](../artifacts/p4/isolation/install-diagnostic.json)。所以没有把基线写成1550全绿。当前000—032完整重复安装验收给60秒预算，断言未删减；最终安装三项均通过。

P4全量首轮 **1575／1578**：[regression.json](../artifacts/p4/a/regression.json)、[运行范围与继承证据恢复](../artifacts/p4/a/regression-run.json)。其余三项是v20网关健康夹具、只做四次选择的持久化夹具、黄虫／跑者争用唯一农场出生格。修正为v21／八次选择／合法角色组合，保持原断言。P3交付测试继续显式绑定旧profile和000—031，不把P4当成已制作P3新包。

中间调查还发现并修复：

- 半血SQL转换误把座位索引设成numeric，清理任务缺失，数值日志0.0／1.0与TS不一致，以及和气新增AP以21.0字符串进入整数读取；契约用例与报告保留于contracts-*.json、expanded-first.json、courses-corrected.json。
- 黄虫继承坐骑在旧委托入口只校验单件替换，且缺少两件替换元数据。修复只在032的P4克隆函数中生效；专用回归与12场新版本整局均通过。不宣称P3旧冻结迁移已被修复。
- 持久化晚恢复到终局暴露生成器误将`archives(...)`表引用改到ml_p4a；[现场](../artifacts/p4/a/persistence-diagnostic.json)保留。改为只重写真实函数及本批辅助函数，增加“表名不得改写／新辅助函数不得落回旧命名空间”生成断言。收窄名单时漏列新增helper曾导致final-recheck.json中的失败，已补齐并以最终39／39复验覆盖。
- 浏览器早期脚本错误定位旧按钮名／手牌CSS，补充审计也曾导入错误模块；脚本失败日志保留，没有据此改写已修复的观战按钮布局。最终browser-final.log全部通过。

没有未解决的A批实现失败。以上修复未同步回P3原仓库；需要同步时按三方差异审核，不自动覆盖。

## 规则、兼容及组合覆盖

- 普通选角后四次选课、30秒超时不修且不耗RNG、候选隐私、多人同课、只一槽、非法／重复／过期请求。
- 大逼兜有限半血目标、全图队友、护盾绕过、永久普通复活禁止、2AP与JJ、主动封禁、梅梅涛／谢bro、刷新／拒绝／超时及原行动预算保留。
- 十佳上限不加现血、死亡／普通复活不重复叠加、猴五∞、半血手牌取整、普通／跑者／晓虫三条AP规则、环境累计与减半。
- 水母HP／上限、猴十六锁伤、0.5护盾、坚韧0.5抵挡、痞帅实际失血×2整数AP、南南合作镜像、黄虫双逻辑牌／双装备、观察者forecast／checkpoint私密字段、人机与小原始人改骰续接、主动封禁及完整移动／响应链。
- v1—v20旧局继续派发，031存量选角升级032后仍生成v20；迁移中途失败回滚、重复安装、目录冲突拒绝、角色／身份／回执原样保留。新命名空间与私有函数不对anon／authenticated开放。
- 本地持久化测试跨独立Node进程重开PGlite，身份／随机摘要保留、长时间离线按原时限追赶至终局。

## 截图入口

- [PC选课](../artifacts/p4/a/draft-desktop-course-select.png)／[320窄屏选课](../artifacts/p4/a/draft-narrow-course-select.png)
- [320窄屏选牌后课程按钮](../artifacts/p4/a/execute-narrow-card-selected.png)／[横屏刷新](../artifacts/p4/a/execute-landscape-refresh.png)
- [手机十佳及半血](../artifacts/p4/a/merit-mobile-merit.png)／[手机弃牌](../artifacts/p4/a/merit-mobile-discard.png)
- [横屏观战退出按钮](../artifacts/p4/a/spectator-landscape-watch.png)／[退出后](../artifacts/p4/a/spectator-landscape-left.png)

这些是浏览器视口模拟，不是手机实机、弱网、生产部署或真人游玩验收。P3的1550项／26场2617指令／32图／8次点击不计入本批结果。应豪冲撞仍按负责人“暂无确认bug”。

## 本地复现

在`D:\Users\20753\Desktop\应猴传说\monkey-legend-p4`执行；不使用生产配置：

```powershell
npm.cmd run typecheck
node tools/generate-p4-a.mjs --check
node node_modules/vitest/vitest.mjs run tests/p4 tests/p2/persistence.test.ts tests/p2/gateway.test.ts tests/p2/install.test.ts --maxWorkers=1
npm.cmd run build
node tools/audit-p4-isolation.mjs
```

本地审阅服务（与普通dev互斥使用5184，strictPort）：

```powershell
node tools/review-p4-a.mjs
```

打开`http://127.0.0.1:5184/review?scenario=execute`；另有`draft`、`merit`、`spectator`。审核工具用独立PGlite和正常公开RPC开房／选角，再由本地审核工具安排指定中局；不是用户可用的生产注入入口。

浏览器自动验证需要可用Playwright模块和Edge路径（本机使用Codex内置依赖，未复制到仓库）：

```powershell
$env:PLAYWRIGHT_MODULE='file:///C:/Users/20753/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'
$env:P4_REVIEW_BROWSER='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node tools/verify-p4-a-browser.mjs
```

P4工作线仅完成本批本地实施与验证。未制作P4发布包、独立验包、GitHub上传、合并main、生产SQL或云端部署，未宣布P3或P4阶段结项。其他课程／神牌见[P4后续方案与待确认选项](p4-plan.md)，须另批明确确认。
