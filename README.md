# EndProtocol Cloud

EndProtocol 官方云签到服务：基于 Cloudflare Workers + D1 + R2 的可自托管后端与 HeroUI 管理面板（Tailwind CSS + Apache ECharts），为 [EndProtocol](https://github.com/mon3tr-dev/endprotocol) 桌面客户端提供云端账户、同意书、加密凭据托管与每日自动签到。

- 托管实例：<https://cloud.msk-network.cn>
- 仓库：<https://github.com/mon3tr-dev/endprotocol-cloud>
- 完整 API 文档：[API.md](./API.md) · OpenAPI：[openapi.yaml](./openapi.yaml)

## 功能

- **账户体系**：邮箱注册/登录、30 天 Bearer 会话、显示名、修改密码、注销账户。
- **Turnstile 人机验证**：注册/登录均可接入 Cloudflare Turnstile（`register` / `login` action）。
- **同意与凭据托管**：用户显式同意后，由 EndProtocol 客户端上传本地账号与角色凭据；凭据文件存 R2，索引与状态存 D1。
- **仅客户端访问凭据**：`PUT /api/v1/data` 与 `GET /api/v1/data/profile` 强制要求请求头 `X-EndProtocol-Client: endprotocol`，网页 Dashboard 仅提供只读视图与操作开关，不提供上传入口或明文凭据。
- **云端签到**：UTC+8 每日 08:00 自动签到，16:00 仅对失败角色重试一次；仅按定时计划执行，不支持手动触发签到。
- **数据同步**：EndProtocol 客户端登录后自动比较本地与云端账号；存在差异时可选择覆盖云端或覆盖本地。
- **总览与历史**：今日任务、最近运行、逐角色结果、签到历史与详情；可单独控制每个角色的云端签到开关。
- **云端抽卡记录同步**：每个角色一份抽卡数据集存于 R2 `users/{userId}/gacha/{roleKey}.json`（终末地角色/武器寻访、明日方舟寻访），D1 `gacha_index` 只存版本与统计。客户端可上传本地记录、下载云端记录，或执行「对比同步」（本地取一次、远端取一次，较新的一份覆盖较旧的一份）；网页「抽卡记录」页也可直接同步——Worker 只负责用 `hytoken` 签发 u8token 并按白名单同源转发抽卡上游端点（不缓存、不落盘），由浏览器逐页拉取并归一化后写回云端。合并按 `seqId` 追加去重，同 `seqId` 内容不同记为冲突并返回冲突明细。抽卡记录页内置与客户端一致的抽卡分析：分类切换（全部角色/限定/联合/常驻/武器）、总抽卡数/六星/五星/四星统计卡片、运气指数与单抽出红/十连 N 红/十连公招等趣味统计、星级分布/各卡池六星间隔/六星累计三张图，以及按卡池分组的寻访保底条形图；六星头像全部由浏览器端解析（明日方舟直接拼 CDN，终末地按显示名匹配浏览器拉取的 Wiki 目录并缓存在本地存储），服务端不缓存任何图片。
- **自定义头像**：用户可在 Dashboard「设置」页上传自己的头像（仅用于 Cloud 服务展示，与森空岛/游戏数据无关）。前端自动裁剪为 256×256 的 JPEG 后以 `multipart/form-data` 上传，服务端按文件头校验 JPEG/PNG/WebP（≤ 1 MB）并在启用 Turnstile 时强制验证（`action=avatar`）；头像二进制保存于 R2 `users/{userId}/avatar`，D1 只记录 `avatar_updated_at`，`PublicUser.avatarUrl` 带版本参数，更新后立即生效并击穿缓存；支持一键移除头像。
- **数据可视化**：总览与「数据分析」页基于 Apache ECharts 展示 14/30/60 日签到趋势、任务状态分布、角色状态、35 天签到日历热力图、任务耗时与失败原因排行，支持导出任务 CSV。
- **游戏数据复现（全部浏览器端请求）**：「游戏数据」页在浏览器中通过云端凭据直连森空岛实时拉取并本地缓存 5 分钟（`?refresh=1` 强刷）；设备指纹 dId 也由浏览器直接向数美申请并缓存。Worker 在面板链路上不请求任何外部数据，只鉴权、下发 `cred`/`token`，并在凭据失效时用 hytoken 做一次纯 OAuth 换票签发新凭据（不拉取游戏数据），节省服务器资源——终末地角色详情（技能/天赋/武器/装备）、干员列表、帝江号舱室与派驻干员、地区建设与据点库存、成就奖章；明日方舟玩家信息、干员列表与详情、基建（控制中枢/发电站/贸易站/制造站/宿舍/会客室/办公室/训练室）、日程与活动进度。账号头像随客户端上传保存，缺失时由浏览器通过 `/web/v1/user` 解析并回写，仅用于账号级展示；角色头像由浏览器在各角色游戏数据中解析（终末地 `base.avatarUrl` / 明日方舟 `status.avatar.url`）并按角色单独回写，与账号头像互不覆盖；角色列表缺少角色头像时由浏览器直连游戏数据逐个补全，绝不会拿森空岛账号头像当角色头像。
- **管理员面板（独立于用户面板）**：管理员同时保留普通用户面板；管理面板使用独立壳层与路由（`/admin`、`/admin/users`、`/admin/roles`、`/admin/runs`、`/admin/audit`）且不显示游戏开关。仅管理员可见，可查看全站总览、监管全部用户的角色与签到记录、封禁/解封账号（封禁立即失效全部会话并排除定时签到）、永久删除账号、开关新账号注册、检索管理员操作审计日志。
- **签到链路优化**：每个签到任务（及每轮定时 tick）只获取一次设备指纹 dId 并在角色间复用；云端签到只依赖 `cred`（`token` 缺失时可尝试用 `hytoken` 刷新），不再要求 `device_token`；上游返回 `401` / `code=10000` 请求异常 / `code=10002` 用户未登录时自动用 `hytoken` 换新 `cred` 并重试一次。
- **自托管**：没有绑定官方实例；部署到自己的 Cloudflare 账户后，可在 EndProtocol 客户端「云端签到」页将服务地址改为自己的域名。

## 架构

```
EndProtocol Client (Tauri)
        │  HTTPS + Bearer + Turnstile + X-EndProtocol-Client
        ▼
Cloudflare Worker (src/) ── static assets ──► HeroUI Dashboard (dashboard/, /)
        ├── D1  (DB)   : users(含 is_admin/banned_at/ban_reason), sessions, consent, role_index, gacha_index, runs, run_items, audit_log, site_settings
        └── R2  (DATA) : users/{userId}/profile.json（账号、头像与凭据）、users/{userId}/gacha/*.json（抽卡记录）、users/{userId}/avatar（用户自定义头像）、users/{userId}/runs/*.json（签到详情）、system/did.json（全局 dId）
Cron Triggers: 0 0 * * * (UTC = 08:00 UTC+8) / 0 8 * * * (UTC = 16:00 UTC+8)
```

## 目录结构

```
src/             Worker API、认证、Turnstile、角色索引、签到与定时任务
migrations/      D1 迁移（0001_init.sql、0002_admin_and_settings.sql、0003_role_avatar.sql）
test/            Vitest 单元测试
dashboard/       React 19 + HeroUI v2 + Tailwind CSS + Apache ECharts + Vite 管理面板（构建产物由 Worker 静态托管）
API.md           REST API 指南（认证、错误码、示例、自托管）
openapi.yaml     OpenAPI 3.0 规范
wrangler.example.jsonc  脱敏后的 Wrangler 配置模板
.dev.vars.example       本地 Secret 模板
```

## 快速使用托管实例

1. 下载并启动 EndProtocol 客户端（v0.1.7 及以上版本包含云端签到页面）。
2. 打开侧边栏 **云端签到**（内置插件，路由 `/cloud`），默认服务地址为 `https://cloud.msk-network.cn`。
3. 在客户端内完成 Turnstile 验证并注册/登录云账户。
4. 阅读并勾选同意书，点击上传；只有客户端能上传数据。
5. 登录后客户端会自动比较本地与云端数据；有差异时可选择覆盖云端或覆盖本地。
6. 在角色列表中开启需要云端签到的角色。每日 UTC+8 08:00 自动签到，失败角色会在 16:00 自动重试。

> 网页 Dashboard（<https://cloud.msk-network.cn>）界面与 EndProtocol 客户端保持一致（侧栏、玻璃卡片与主色调），用于查看仪表盘、角色、签到记录、数据分析、抽卡记录、服务状态与游戏数据；不同栏目位于独立页面，侧栏「当前游戏」开关只影响角色、抽卡记录与游戏数据页面（不影响仪表盘、签到记录、数据分析与服务状态）。抽卡记录页可直接在浏览器中同步：Worker 只按白名单同源转发抽卡上游端点（不缓存、不落盘），由浏览器逐页拉取并写回云端存储；页面内的统计卡片、运气指数、星级分布、六星间隔、六星累计与寻访保底图与客户端本地实现保持一致，六星头像由浏览器端解析（明日方舟拼 CDN、终末地按名称匹配浏览器端拉取的 Wiki 目录并缓存在本地），服务端不缓存图片。不支持上传或修改本地凭据。

## 部署到自己的 Cloudflare 账户（自托管）

### 前置条件

- Cloudflare 账户（Workers + D1 + R2；自定义域需要将域名托管在 Cloudflare DNS）
- Node.js 20+、npm
- 已登录 Wrangler：`npx wrangler login`

### 1. 获取代码并安装依赖

```bash
git clone https://github.com/mon3tr-dev/endprotocol-cloud.git
cd endprotocol-cloud
npm install
npm run dashboard:install
```

### 2. 创建 D1 与 R2

```bash
npx wrangler d1 create endprotocol-cloud-db
npx wrangler r2 bucket create endprotocol-cloud-data
```

记下 `d1 create` 输出的 `database_id`。

> 也可以在 Cloudflare Dashboard 手动创建 D1（名称任意）与 R2（名称任意），随后把对应名称和 ID 填入配置。

### 3. 生成本地配置

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

编辑 `wrangler.jsonc`：

| 字段 | 说明 |
|------|------|
| `name` | Worker 名称，例如 `my-endprotocol-cloud` |
| `routes[0].pattern` | 你的自定义域名，例如 `cloud.your-domain.com`；不使用自定义域时删除 `routes` 段，改用 `workers.dev` |
| `d1_databases[0].database_name` / `database_id` | 第 2 步创建的 D1 名称与真实 ID |
| `r2_buckets[0].bucket_name` | 第 2 步创建的 R2 桶名称 |
| `vars.ALLOWED_ORIGINS` | 允许跨域的 Web 来源，逗号分隔；包含你的面板域名与客户端来源（`http://tauri.localhost`、`https://tauri.localhost`、`tauri://localhost`、`http://localhost:1420`） |
| `vars.TURNSTILE_SITE_KEY` | Turnstile 公开 siteKey（见第 5 步）；不启用 Turnstile 时留空 |
| `vars.CONSENT_VERSION` | 同意书版本号，更新条款时递增 |
| `triggers.crons` | 默认 `["0 0 * * *", "0 8 * * *"]`，对应 UTC+8 08:00 与 16:00 |

`wrangler.jsonc` 已被 `.gitignore` 忽略，**不要提交到仓库**。

### 4. 初始化数据库

远程 D1：

```bash
npm run db:migrate:remote
```

本地开发 D1：

```bash
npm run db:migrate:local
```

#### 设置管理员

迁移 `0002_admin_and_settings.sql` 会为 `users` 增加 `is_admin`、`banned_at`、`ban_reason` 字段并创建 `site_settings` 表。迁移 `0003_role_avatar.sql` 为 `role_index` 增加角色头像列 `avatar`（按角色由浏览器端解析后回写；缺失为 NULL，不用账号头像兜底）。迁移 `0004_gacha.sql` 新增 `gacha_index` 表（抽卡记录版本与统计），`0005_user_avatar.sql` 为 `users` 增加 `avatar_updated_at`（自定义头像更新时间）。部署前请先执行 `npm run db:migrate:remote`。部署后把指定账户设为管理员（替换邮箱）：

```bash
npx wrangler d1 execute endprotocol-cloud-db --remote \
  --command "UPDATE users SET is_admin = 1 WHERE email = 'admin@example.com'"
```

本地开发把 `--remote` 换成 `--local`（或加 `--local`）。管理员登录后，普通面板侧边栏出现「管理后台」入口，进入独立的管理员面板（可随时返回用户面板）；管理员账号不能被封禁或删除，也不能删除自己。

### 5. 配置 Turnstile

1. 打开 Cloudflare Dashboard → **Turnstile** → **Add widget**。
2. Hostname 填你的面板域名（如 `cloud.your-domain.com`）；本地开发可另建测试 widget 或使用 Turnstile 测试密钥。
3. 将生成的 **Site Key** 填入 `wrangler.jsonc` 的 `vars.TURNSTILE_SITE_KEY`。
4. 将 **Secret Key** 写入 Worker Secret（不要写进任何文件）：

```bash
npx wrangler secret put TURNSTILE_SECRET_KEY
```

本地开发时把 Secret 写入 `.dev.vars`：

```bash
cp .dev.vars.example .dev.vars
# 编辑 .dev.vars，填入 TURNSTILE_SECRET_KEY=<你的 Secret Key>
```

> 说明：服务端以是否配置 `TURNSTILE_SECRET_KEY` 判断是否启用 Turnstile。生产环境必须配置。
> 不启用时注册/登录不校验 `turnstileToken`；`/api/v1/health` 会返回 `turnstile.enabled=false`，客户端也会自动跳过人机验证。

### 6. 构建面板并部署

```bash
npm run dashboard:build
npm run deploy
```

若使用自定义域，确保该域名的 DNS 区域已在同一 Cloudflare 账户中；Tauri/Wrangler 会自动创建对应 DNS 记录与证书。首次部署后访问：

```bash
curl https://cloud.your-domain.com/api/v1/health
```

确认返回 `"status":"ok"`、正确的 `turnstile.siteKey` 与 `upload.clientOnly: true`。

### 7. 在 EndProtocol 中切换到自托管地址

1. 打开客户端 **云端签到** 页面。
2. 在「服务地址」卡片输入 `https://cloud.your-domain.com`，点击保存。
3. 点击「测试连接」确认状态为已连接；更换地址会清除原地址上的本地会话，需要重新登录。
4. 后续注册、上传、数据同步与自动签到均使用你的服务。

## 本地开发

```bash
npm install
npm run dashboard:install
cp .dev.vars.example .dev.vars   # 可选：填入 TURNSTILE_SECRET_KEY
cp wrangler.example.jsonc wrangler.jsonc  # 按需修改
npm run db:migrate:local
npm run dashboard:build
npm run dev
```

其他脚本：

```bash
npm run typecheck       # Worker + Dashboard 类型检查
npm test                # Vitest 单元测试
npm run build           # 构建 Dashboard + wrangler dry-run（不部署）
```

## 安全说明

- **不要提交敏感数据**：`wrangler.jsonc`、`.dev.vars`、`.env*`、`.wrangler/`、`node_modules/`、`dist/`、`dashboard/dist/` 已在 `.gitignore` 中排除。公开仓库只包含占位符模板 `wrangler.example.jsonc` 与 `.dev.vars.example`。
- **Secret 管理**：Turnstile Secret 仅保存在 Cloudflare Secret（`TURNSTILE_SECRET_KEY`）或本地 `.dev.vars`；源码、README、API 文档中均不包含任何真实密钥、账户 ID、数据库 ID 或个人配置。
- **仅客户端上传**：`PUT /api/v1/data` 校验 `X-EndProtocol-Client: endprotocol`；缺少或值不匹配返回 `403 CLIENT_UPLOAD_REQUIRED`。Dashboard 的 Data 页为只读，没有上传表单。
- **人机验证**：启用 Turnstile 后，注册/登录缺少 token 返回 `400 TURNSTILE_REQUIRED`，校验失败返回 `403 TURNSTILE_FAILED`，验证服务异常返回 `503 TURNSTILE_UNAVAILABLE`。
- **数据隔离**：所有资源按登录用户隔离；会话 token 服务端仅保存 SHA-256 摘要。
- **凭据存储**：上传的账号/角色凭据位于 R2 `users/{userId}/profile.json`；D1 只保存账户、索引与签到元数据。面板的森空岛数据、设备指纹 dId 与头像解析全部在浏览器中直连上游完成并本地缓存 5 分钟，Worker 在面板链路上不发起任何上游数据请求：`/game-data/{roleKey}/session` 只读下发 `cred` 与签名 `token`，`/game-data/{roleKey}/refresh-credential` 仅用服务端保存的 `hytoken` 做 OAuth 换票签发新凭据（不访问游戏数据，`hytoken` 永不下发）。
- **游戏图片全部由客户端加载**：Worker 不代理、不缓存任何游戏图片。森空岛账号头像、角色头像、干员立绘、游戏图标等远端图片均由浏览器直连源站加载（`loading="lazy"`、`decoding="async"`、`referrerPolicy="no-referrer"`），服务端只保存头像 URL 字符串（账号头像在 profile.json，角色头像在 `role_index.avatar`）；`dashboard/public` 仅保留应用图标与 `_headers`。唯一由服务端保存的图片二进制是用户主动上传的自定义头像（R2 `users/{userId}/avatar`，仅经 `GET /api/v1/users/{userId}/avatar` 公开读取，不涉及任何游戏数据）。
- **管理员权限**：`/api/v1/admin/*` 全部要求 `is_admin = 1`，否则返回 `403 FORBIDDEN`；封禁用户无法登录或调用需要认证的接口（`403 ACCOUNT_BANNED`），其会话会被清空且不再参与定时签到；关闭注册后 `POST /api/v1/auth/register` 返回 `403 REGISTRATION_DISABLED`，已有账号登录与签到不受影响；管理操作写入 `audit_log`。

## API

完整端点、请求/响应示例、错误码与 cURL 流程见 [API.md](./API.md)；机器可读规范见 [openapi.yaml](./openapi.yaml)。

核心端点：

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/health` | 健康检查、Turnstile 公开配置、上传模式、定时计划 |
| POST | `/api/v1/auth/register` | 注册（Turnstile `register`） |
| POST | `/api/v1/auth/login` | 登录（Turnstile `login`） |
| GET | `/api/v1/me` | 当前用户与所需同意版本 |
| PUT/DELETE | `/api/v1/me/avatar` | 上传（Turnstile `avatar`、multipart、≤ 1 MB）/ 移除自定义头像 |
| GET | `/api/v1/users/{userId}/avatar` | 公开读取用户自定义头像（URL 带 `?v=` 版本参数，可长期缓存） |
| GET | `/api/v1/data` | 云端数据摘要（不含凭据） |
| GET | `/api/v1/data/profile` | 下载完整云端配置用于覆盖本地（仅客户端，需 `X-EndProtocol-Client` 头） |
| PUT | `/api/v1/data` | 同意并上传数据（仅客户端，需 `X-EndProtocol-Client` 头） |
| DELETE | `/api/v1/data` | 撤回同意并删除云端数据 |
| GET | `/api/v1/overview` | 签到总览与今日任务 |
| GET/PATCH | `/api/v1/roles`、`/api/v1/roles/{key}` | 角色列表与云端签到开关 |
| POST | `/api/v1/checkins` | 已禁用：手动签到返回 `405 MANUAL_CHECKIN_DISABLED` |
| GET | `/api/v1/checkins`、`/api/v1/checkins/{runId}` | 签到历史与逐角色详情 |
| GET | `/api/v1/game-data/roles` | 当前用户可展示的角色列表（含头像与凭据状态） |
| GET | `/api/v1/game-data/{roleKey}/session` | 只读下发浏览器直连森空岛所需的角色参数与 `cred`/`token`（不发起上游请求，不含 `hytoken`） |
| POST | `/api/v1/game-data/{roleKey}/refresh-credential` | 用 `hytoken` 做纯 OAuth 换票并写回 profile（仅签发凭据，不请求游戏数据） |
| PUT | `/api/v1/game-data/accounts/{accountUserId}/avatar` | 回写账号头像（森空岛个人头像）URL，仅更新账号级字段 |
| PUT | `/api/v1/game-data/roles/{roleKey}/avatar` | 回写单个角色的游戏内头像 URL（终末地 `base.avatarUrl` / 明日方舟 `status.avatar.url`，只影响该角色） |
| GET | `/api/v1/gacha` | 当前用户全部角色的抽卡记录摘要 |
| GET/PUT | `/api/v1/gacha/roles/{roleKey}` | 读取/上传某角色抽卡数据集（按 `seqId` 追加合并，可检测冲突或整体覆盖） |
| POST | `/api/v1/gacha/roles/{roleKey}/token` | 用 `hytoken` 签发 u8token（仅签发凭据，不读取游戏数据） |
| GET | `/api/v1/gacha/roles/{roleKey}/relay/{endpoint}` | 白名单同源转发抽卡上游端点（浏览器端同步用，不缓存不落盘） |
| GET | `/api/v1/admin/overview`、`/api/v1/admin/settings` | 管理员总览与注册开关（`PUT` 修改） |
| GET/DELETE | `/api/v1/admin/users`、`/api/v1/admin/users/{id}` | 用户列表/详情、删除账号 |
| POST | `/api/v1/admin/users/{id}/ban`、`/api/v1/admin/users/{id}/unban` | 封禁（可选 `{reason}`）与解封 |
| GET | `/api/v1/admin/roles`、`/api/v1/admin/checkins`、`/api/v1/admin/checkins/{runId}` | 全站角色与签到监管 |
| GET | `/api/v1/admin/audit` | 审计日志（按动作、用户筛选） |

## 许可

[AGPL-3.0](./LICENSE)，与 EndProtocol 主项目一致。
