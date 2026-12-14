# P3.10 Render 独立性能验收
仅用于全新隔离的免费测试资源。不能合入 main，不能提供生产连接或凭据；本分支不会自动迁移或推送。

- A：`4839c0111096322bc49814c311cd504a0e414e50` 原网关 + 000–031。
- B：`be2c8b058ba1d09ab0fb3e0d7da6b3b70fac9ba5` 原候选网关 + 同一数据库的原子 v31 补丁。
- 两者使用同一 Render 服务、数据库、区域、Node 版本和测试客户端。适配仅限数据库传输和共用的测试访问保护，保留游戏、计时、Socket.IO 处理和原 ACK 语义；结果不能代替 WorkBuddy 生产环境验收。
- 测试客户端固定用 WebSocket，不允许回退到轮询；每版单房 200 条，双房加观战 400 条。早/晚局分开统计。逐条记录关联的权威 ACK、其他座位及观战同步。B 的测试门槛：全部有效请求成功、每条 ACK ≤ 500 ms；一次成功不消除免费实例的尾延迟风险。记录冷启动到 ready（单独记录，不并入稳态 ACK 数据）。

## Render 页面配置
1. 创建免费 PostgreSQL 和免费 Web Service，选同一区域。数据库名固定为 `mlstage_p310`（允许附加下划线加数字字母），不要复用已有实例或账户角色。为外部 SQL 只对测试客户端的当前公网 IP 放行；用完关掉外部访问。只在正式授权后的隔离分支上做 GitHub 部署。
2. Web Service 选择 Node、仓库根目录、独立分支；环境变量 `NODE_VERSION=24.24.0`。Build Command: `npm ci --include=dev && npm ci --prefix staging/render --omit=dev && npm run build && node staging/render/build.mjs`。Start Command: `node staging/render/dist/server.js`。Health Check Path: `/render-health`。初次设为 `STAGE_MODE=clean`。
3. 环境变量：`STAGE_ORIGIN=https://<你的子域>.onrender.com`、随机 `STAGE_ID`（32 小写十六进制）、随机 `STAGE_ACCESS`（48 小写十六进制）、`STAGE_DATABASE_URL`（使用 `mlstage_runtime` 的 Render DB **外部完整主机名** URL，不额外附加 sslmode；适配器验证证书。不要用内部自签名证书 URL）。网关内部端口用平台 `PORT`。不要把管理员连接、fixture 角色或密钥放到 Render 服务环境中。两版都走同一条数据库连接路径，含外部 DB 网络开销；只开放最小健康端点。其余 HTTP 和 WebSocket 需私有标头，不是公开试玩网址。
4. 装库主机使用 PostgreSQL 17+ 的 psql，走 Render 的官方外部连接；通过安全环境提供 `PGHOST`（完整外部主机名）、`PGDATABASE`、`PGUSER`（新库管理员）、密码（例如受限权限的 pgpass 文件）、同一个 `STAGE_ID`、两个不同的随机 48 位小写十六进制口令 `STAGE_RUNTIME_PASSWORD` 与 `STAGE_FIXTURE_PASSWORD`。执行 `bash staging/render/db.sh init`。先确认测试实例允许管理员创建独立角色（Render 文档支持 SQL CREATE USER），以及执行整份 SQL 所需权限。脚本检查库名、空库和隔离主机，并以一个 `psql` 事务装入 000–031 与测试角色；不调用 WorkBuddy，不使用分片。
5. 测 A。停止测试流量和 A 进程后，管理员执行 `bash staging/render/db.sh patch`。它复用原版 v31 事务和只读校验；任一失败，不把数据库标为 B，也不继续启动 B。成功后将原服务切为 `STAGE_MODE=patched`，重新部署同一准备分支并测 B。
6. 结束后删除临时公开服务和试验数据库，移除连接白名单，不保留敏感配置。不要根据任一验收结果自动推送、合并或发布到正式服。

## 运行客户端
独立测试机用相同 Node 构建，`STAGE_MODE`、`STAGE_ORIGIN`、`STAGE_ID`、`STAGE_ACCESS` 与正在测试的网关一致；另设 `STAGE_FIXTURE_DATABASE_URL`（官方外部 SSL 地址，`mlstage_fixture` 角色，非管理员）。连接会先核对数据库标记、补丁实际存在与否及网关标记，一致后才写入合成局面。两版均执行：
```bash
P310_SAMPLES=100 P310_ROOMS=1 P310_WATCH=0 node staging/render/dist/client.js
P310_SAMPLES=100 P310_ROOMS=2 P310_WATCH=1 node staging/render/dist/client.js
```
报告在 `artifacts/render-staging/`，逐条保留 ACK 与同步耗时；不给报告附访问密钥、连接 URL 或真实手牌。局部样本仅用来冒烟；本机回环永远不算公网验收。
