# EndProtocol Cloud API 指南

EndProtocol Cloud 是一个可自托管的 Cloudflare Worker：提供账户注册/登录（Turnstile 人机验证）、客户端专属数据上传与同步、角色签到索引、定时云端签到（UTC+8 08:00，失败角色 16:00 重试）以及一个只读为主的 HeroUI 控制台。手动签到已禁用，仅按定时计划执行。

托管服务（自定义域）：<https://cloud.msk-network.cn>

- Dashboard：`https://cloud.msk-network.cn/`
- API Base：`https://cloud.msk-network.cn/api/v1`
- 自托管：部署后把上例中的域名替换成你自己的域名或 `*.workers.dev` 地址；EndProtocol 客户端「云端签到」页面支持配置任意服务地址
- 本地开发：`http://127.0.0.1:8787/api/v1`（Dashboard 开发服务器 `:5173` 会把 `/api` 代理到 `:8787`）
- 机器可读契约：[openapi.yaml](openapi.yaml)
- 开源仓库：<https://github.com/mon3tr-dev/endprotocol-cloud>（部署步骤见 [README.md](README.md)）

服务端实现位于 `src/`，Dashboard 位于 `dashboard/`。

---

## 1. 架构与数据模型

### 1.1 存储分工

| 存储 | 绑定 | 保存内容 |
| --- | --- | --- |
| D1 (`endprotocol-cloud-db`) | `DB` | 账户、密码哈希、会话、角色索引与最近签到状态、签到任务元数据、逐角色结果摘要、审计日志 |
| R2 (`endprotocol-cloud-data`) | `DATA` | 完整凭据配置、完整签到结果详情、设备指纹缓存 |
| Workers Static Assets | `ASSETS` | 构建后的 HeroUI Dashboard 静态文件（SPA fallback） |

R2 对象布局：

| Key | 内容 |
| --- | --- |
| `users/{userId}/profile.json` | 最近一次上传的完整云端配置（含 `cred`/`token`/`hytoken` 与账号 `avatar`；仅 EndProtocol 客户端可经 `GET /data/profile` 读取） |
| `users/{userId}/runs/{runId}.json` | 单次签到任务的完整结果详情（`items` 含上游响应摘要） |
| `system/did.json` | Skland 设备指纹 `dId` 缓存（全局共享） |
| `users/{userId}/gacha/{encodeURIComponent(roleKey)}.json` | 单个角色的完整抽卡记录数据集（终末地角色/武器寻访或明日方舟寻访），按 `seqId` 去重与追加合并 |
| `users/{userId}/avatar` | 用户自定义头像二进制（JPEG/PNG/WebP，≤ 1 MB），仅用于 Cloud 服务展示，与游戏数据无关；随 `users/{userId}/` 前缀一并清理 |

> 旧版本写入的 `users/{userId}/gamedata/*.json` 缓存已废弃：游戏数据改由浏览器直连森空岛拉取并在浏览器内缓存 5 分钟，Worker 不再读写该缓存。

D1 表：

| 表 | 作用 |
| --- | --- |
| `users` | 账户、同意状态、上传修订号、账号/角色计数、自定义头像更新时间 `avatar_updated_at` |
| `sessions` | Bearer Token 的 SHA-256 哈希，30 天过期 |
| `role_index` | 每个角色的签到开关、最近一次签到状态/错误/日期，供 Dashboard 与定时任务查询 |
| `runs` | 签到任务摘要（`schedule` / `retry`；`manual` 仅保留为历史记录），并带 `(user_id, run_date, kind)` 唯一约束 |
| `run_items` | 任务内逐角色结果（状态、上游 code、消息、耗时） |
| `audit_log` | 注册、登录、上传、同步读取、开关角色、定时任务跳过等审计事件 |
| `gacha_index` | 每个角色抽卡数据集的版本与统计（`revision`、记录数、最近同步时间、来源 `client`/`web`），供列表与 Dashboard 展示 |

> 凭据只写入 R2，不会出现在任何 API 响应或请求日志中。`GET /data` 只返回脱敏后的账号摘要与凭据可用状态。

### 1.2 时区与定时计划

- 所有业务日期（`runDate`、`today.date`）使用 **Asia/Shanghai (UTC+8)** 的 `YYYY-MM-DD`。
- API 中的时间戳统一为 UTC ISO 8601（例如 `2026-12-27T14:20:40.925Z`），由服务端生成。
- Cron 触发器使用 UTC：

| 计划 | UTC+8 时间 | Cron (UTC) | `runs.kind` | `trigger` |
| --- | --- | --- | --- | --- |
| 每日主签到 | 08:00 | `0 0 * * *` | `schedule` | `cron:08:00` |

计划规则：

1. **主签到（08:00）**：遍历 `cloud_enabled = 1`、`consent_granted = 1` 且 `data_uploaded_at IS NOT NULL` 的账户，只签到 `role_index.cloud_sign = 1` 的角色。
2. **失败重试（16:00）**：只签到 `cloud_sign = 1`、`last_status = 'failed'` 且 `last_run_date = 当天（UTC+8）` 的角色。
3. 同一用户同一天同一 `kind`（`schedule` / `retry`）最多一条任务，唯一索引 `idx_runs_scheduled_unique` 保证重复触发不会重复执行。
4. 同一用户同时只允许一个 `status = 'running'` 的任务。定时触发遇到运行中任务会跳过并记录审计。
5. 云端配置缺失或损坏时，定时任务会写入 `status = 'skipped'` 的任务并记录错误；没有可签到目标时不创建任务。
6. 定时轮次内按用户并发度为 4 的池执行，单个用户内逐角色串行签到。
7. 定时任务通过 `ctx.waitUntil` 异步执行，Worker 的 `scheduled` 处理器不会阻塞触发器。

---

## 2. 通用约定

### 2.1 请求与响应

- 请求体为 JSON（`Content-Type: application/json`），响应为 `application/json; charset=utf-8`。
- 字段命名统一 camelCase；布尔值使用 JSON `true`/`false`。
- 所有 JSON 响应带 `Cache-Control: no-store`。
- 写操作必须带 `Content-Type: application/json`（GET/DELETE 可选）。
- 响应头包含：`X-Request-Id`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`；CORS 受 `ALLOWED_ORIGINS` 控制（逗号分隔的来源白名单，示例配置包含自定义域、Tauri 应用来源与本地开发地址）。
- 客户端限制：`PUT /api/v1/data` 与 `GET /api/v1/data/profile` 必须带请求头 `X-EndProtocol-Client: endprotocol`，否则返回 `403 CLIENT_UPLOAD_REQUIRED`；该头同时在 CORS 允许列表中。网站/浏览器控制台不提供上传入口。
- 错误响应统一格式：

```json
{
  "error": "人类可读的错误说明",
  "code": "MACHINE_READABLE_CODE",
  "details": [
    { "field": "accounts[0].roles[0].serverId", "message": "该字段不能为空" }
  ]
}
```

`details` 仅在需要时出现；`ErrorDetail.field` 在非字段级错误中可能省略。

### 2.2 认证

除公开端点外，全部使用 Bearer Token（在请求头中传递，禁止放在查询参数）：

```http
Authorization: Bearer <token>
```

- Token 在注册或登录时返回，有效期 30 天。
- 服务端只保存 Token 的 SHA-256，不保存明文。
- Token 缺失/格式错误：`401 UNAUTHORIZED`；不存在/过期/已登出：`401 SESSION_INVALID`。
- 修改密码会让除当前会话以外的所有会话失效；登出只失效当前 Token。
- 注册与登录在配置了 `TURNSTILE_SECRET_KEY` 时强制校验 Turnstile：请求体需带 `turnstileToken`，服务端通过 Cloudflare siteverify 校验并核对 `action`（`register` / `login` / `avatar`）。Token 单次使用、约 300 秒有效。

### 2.3 错误码总表

| HTTP | `code` | 触发场景 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 参数缺失、类型错误、越界、重复、空更新等（通常带 `details`） |
| 400 | `INVALID_JSON` | 请求体不是合法 JSON |
| 400 | `BAD_REQUEST`（仅 OpenAPI 占位） | 通用客户端错误；当前实现的具体校验错误使用 `VALIDATION_ERROR` / `INVALID_JSON` |
| 400 | `CONSENT_REQUIRED` | `PUT /data` 未传 `consent: true` |
| 400 | `CONSENT_VERSION_MISMATCH` | `consentVersion` 与服务端 `CONSENT_VERSION` 不一致 |
| 400 | `TURNSTILE_REQUIRED` | 服务端启用了 Turnstile，但请求未提供 `turnstileToken` |
| 403 | `TURNSTILE_FAILED` | Turnstile 校验未通过（无效、过期、重复使用或 action 不匹配） |
| 403 | `CLIENT_UPLOAD_REQUIRED` | 非 EndProtocol 客户端调用 `PUT /api/v1/data`（缺少或错误的 `X-EndProtocol-Client` 头） |
| 401 | `UNAUTHORIZED` | 缺少或格式错误的 `Authorization: Bearer` 头 |
| 401 | `SESSION_INVALID` | Token 不存在、已过期或已登出 |
| 401 | `INVALID_CREDENTIALS` | 登录邮箱或密码错误 |
| 401 | `INVALID_PASSWORD` | 修改密码/删除账户时当前密码不正确 |
| 403 | `FORBIDDEN` | 调用 `/api/v1/admin/*` 但当前用户不是管理员（`is_admin = 0`） |
| 403 | `ACCOUNT_BANNED` | 账号已被管理员封禁：登录或使用有效会话访问受保护接口时返回，`error` 含封禁原因（如有） |
| 403 | `REGISTRATION_DISABLED` | 管理员已关闭新账号注册，`POST /api/v1/auth/register` 返回 |
| 404 | `NOT_FOUND` | API 路径不存在（含未匹配的 `/api/v1/admin/*` 子路径）或用户头像不存在（`GET /api/v1/users/{userId}/avatar`） |
| 404 | `ROLE_NOT_FOUND` | `PATCH /roles/{roleKey}` 或 `/game-data/{roleKey}/*`、`/gacha/roles/{roleKey}*` 找不到角色 |
| 404 | `ACCOUNT_NOT_FOUND` | `PUT /game-data/accounts/{accountUserId}/avatar` 找不到账号 |
| 404 | `RUN_NOT_FOUND` | 签到任务不存在或不属于当前用户 |
| 404 | `USER_NOT_FOUND` | 管理员操作的用户不存在 |
| 400 | `CANNOT_MODIFY_SELF` | 管理员尝试封禁自己 |
| 400 | `CANNOT_BAN_ADMIN` | 管理员尝试封禁另一个管理员账号 |
| 400 | `CANNOT_DELETE_SELF` | 管理员尝试删除自己 |
| 400 | `CANNOT_DELETE_ADMIN` | 管理员尝试删除管理员账号 |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在但 HTTP 方法不支持 |
| 409 | `EMAIL_TAKEN` | 注册邮箱已存在 |
| 405 | `MANUAL_CHECKIN_DISABLED` | 手动签到已禁用，`POST /api/v1/checkins` 返回 405 |
| 409 | `RUN_IN_PROGRESS` | 已有签到任务正在运行（`details[0].message` 为进行中的 `runId`） |
| 409 | `AMBIGUOUS_ROLE` | `PATCH /roles/{id}` 只传 `roleId` 时匹配到多个游戏角色，需改用 `game:roleId` |
| 409 | `DATA_NOT_UPLOADED` | 游戏数据会话/刷新/头像回写时云端尚无 profile 文件 |
| 409 | `CREDENTIAL_MISSING` | 云端 profile 缺少对应账号/角色、`cred`、签名 `token`、`hytoken` 或明日方舟绑定 UID |
| 403 | `GACHA_NOT_AUTHORIZED` | 角色在上传数据中显式 `u8Authorized: false`，拒绝签发抽卡令牌（旧数据缺少该字段按已授权兼容） |
| 502 | `GACHA_TOKEN_FAILED` | 用 `hytoken` 换取 u8token 失败 |
| 502 | `GACHA_UPSTREAM_FAILED` | 抽卡上游 webview 端点返回非 2xx 或业务失败 |
| 504 | `GACHA_UPSTREAM_TIMEOUT` | 抽卡上游 webview 端点请求超时（20s） |
| 500 | `GACHA_DATA_CORRUPTED` | 云端 R2 抽卡记录文件无法读取或解析 |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过上限（默认 1 MB；`PATCH /roles/{key}` 16 KB；头像文件 1 MB） |
| 429 | `RATE_LIMITED`（OpenAPI 占位） | 预留的限流响应；当前未启用，OpenAPI 带 `Retry-After` 头声明 |
| 500 | `DATA_CORRUPTED` | 云端 R2 配置文件无法读取或解析 |
| 502 | `CREDENTIAL_REFRESH_FAILED` | 用 `hytoken` 刷新 `cred`/`token` 失败（hytoken 失效或返回账号不一致） |
| 503 | `TURNSTILE_UNAVAILABLE` | 调用 Cloudflare Turnstile siteverify 失败或网络异常 |
| 500 | `INTERNAL_ERROR` | 未捕获的服务端错误 |

> 429 是 OpenAPI 的标准预留错误响应，当前未实现限流，不会主动返回。

---

## 3. 接口清单

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/v1` | 否 | 服务元信息 |
| `GET` | `/api/v1/health` | 否 | 健康检查、同意版本、Turnstile 公开配置、上传限制与计划配置 |
| `POST` | `/api/v1/auth/register` | 否 | 注册并返回会话（Turnstile 校验） |
| `POST` | `/api/v1/auth/login` | 否 | 登录并返回会话（Turnstile 校验） |
| `POST` | `/api/v1/auth/logout` | 是 | 登出当前会话 |
| `GET` | `/api/v1/me` | 是 | 当前用户与需要同意的版本 |
| `PATCH` | `/api/v1/me` | 是 | 修改显示名称、云端签到开关 |
| `DELETE` | `/api/v1/me` | 是 | 校验密码后删除账户与全部数据 |
| `POST` | `/api/v1/me/password` | 是 | 修改密码 |
| `PUT` | `/api/v1/me/avatar` | 是 | 上传自定义头像（multipart，Turnstile 校验） |
| `DELETE` | `/api/v1/me/avatar` | 是 | 移除自定义头像 |
| `GET` | `/api/v1/users/{userId}/avatar` | 否 | 公开读取用户自定义头像（URL 带 `?v=` 版本参数，可长期缓存） |
| `GET` | `/api/v1/data` | 是 | 脱敏后的云端数据摘要 |
| `PUT` | `/api/v1/data` | 是 | 同意并上传/覆盖云端数据（仅 EndProtocol 客户端） |
| `GET` | `/api/v1/data/profile` | 是 | 读取完整云端配置用于覆盖本地（仅 EndProtocol 客户端） |
| `DELETE` | `/api/v1/data` | 是 | 撤回同意并删除云端数据 |
| `GET` | `/api/v1/overview` | 是 | Dashboard 总览 |
| `GET` | `/api/v1/roles` | 是 | 角色索引列表（筛选/搜索/分页） |
| `PATCH` | `/api/v1/roles/{roleKey}` | 是 | 切换角色的云端签到开关 |
| `GET` | `/api/v1/checkins` | 是 | 签到任务历史（筛选/分页） |
| `POST` | `/api/v1/checkins` | 是 | 已禁用：手动签到返回 `405 MANUAL_CHECKIN_DISABLED` |
| `GET` | `/api/v1/checkins/{runId}` | 是 | 查询签到任务及逐角色结果 |
| `GET` | `/api/v1/game-data/roles` | 是 | 当前用户角色列表、头像与凭据状态 |
| `GET` | `/api/v1/game-data/{roleKey}/session` | 是 | 只读下发浏览器直连森空岛所需的 `cred`/`token`（不发起任何上游请求） |
| `POST` | `/api/v1/game-data/{roleKey}/refresh-credential` | 是 | 用 `hytoken` 做纯 OAuth 换票并写回 profile（仅签发凭据，不请求游戏数据） |
| `PUT` | `/api/v1/game-data/accounts/{accountUserId}/avatar` | 是 | 回写账号头像（森空岛个人头像）URL，仅更新账号级字段 |
| `PUT` | `/api/v1/game-data/roles/{roleKey}/avatar` | 是 | 回写单个角色的游戏内头像 URL（只影响该角色） |
| `GET` | `/api/v1/gacha` | 是 | 当前用户全部角色的抽卡记录摘要 |
| `GET` | `/api/v1/gacha/roles/{roleKey}` | 是 | 读取某角色的云端抽卡数据集（无数据时 `dataset: null`） |
| `PUT` | `/api/v1/gacha/roles/{roleKey}` | 是 | 上传抽卡记录：默认按 `seqId` 追加合并，`replaceExisting` 可整体覆盖 |
| `POST` | `/api/v1/gacha/roles/{roleKey}/token` | 是 | 用 `hytoken` 签发 u8token（仅签发凭据，不读取游戏数据） |
| `GET` | `/api/v1/gacha/roles/{roleKey}/relay/{endpoint}` | 是 | 同源转发抽卡上游端点（`X-Gacha-Token`，不落盘不缓存） |
| `GET` | `/api/v1/admin`、`/api/v1/admin/overview` | 管理员 | 全站统计与最近审计事件 |
| `GET`/`PUT` | `/api/v1/admin/settings` | 管理员 | 读取/修改注册开关 `{registrationEnabled}` |
| `GET` | `/api/v1/admin/users` | 管理员 | 用户列表（`search`/`status`/分页） |
| `GET`/`DELETE` | `/api/v1/admin/users/{userId}` | 管理员 | 用户详情（账号摘要、角色、最近任务）/ 永久删除 |
| `POST` | `/api/v1/admin/users/{userId}/ban` | 管理员 | 封禁用户（body 可选 `{reason}` ≤200） |
| `POST` | `/api/v1/admin/users/{userId}/unban` | 管理员 | 解封用户 |
| `GET` | `/api/v1/admin/roles` | 管理员 | 全站角色监管（`userId`/`game`/`status`/`search`） |
| `GET` | `/api/v1/admin/checkins` | 管理员 | 全站签到任务（`userId`/`kind`/`status`） |
| `GET` | `/api/v1/admin/checkins/{runId}` | 管理员 | 任意用户的签到任务详情 |
| `GET` | `/api/v1/admin/audit` | 管理员 | 审计日志（`action` 模糊、`userId`、分页） |

所有路径支持 `OPTIONS` 预检（返回 `204`）。`/api/v1/admin/*` 均需登录且 `users.is_admin = 1`，否则 `403 FORBIDDEN`。

---

### 3.1 系统

#### `GET /api/v1`

```json
{
  "service": "endprotocol-cloud",
  "version": "1.0.0",
  "health": "/api/v1/health"
}
```

#### `GET /api/v1/health`

公开。返回当前服务时间、同意版本、Turnstile 公开配置、上传限制与计划配置。

```json
{
  "status": "ok",
  "service": "endprotocol-cloud",
  "version": "1.0.0",
  "time": "2026-12-27T14:23:32.685Z",
  "consentVersion": "2026-12-27",
  "registration": {
    "enabled": true
  },
  "turnstile": {
    "enabled": true,
    "siteKey": "0x4AAAAAA..."
  },
  "upload": {
    "clientOnly": true,
    "header": "X-EndProtocol-Client",
    "value": "endprotocol"
  },
  "schedule": {
    "timezone": "Asia/Shanghai",
    "primaryClock": "08:00",
    "retryClock": "16:00",
    "primaryCron": "0 0 * * *",
    "retryCron": "0 8 * * *"
  }
}
```

---

### 3.2 认证与会话

#### `POST /api/v1/auth/register`

请求体：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `email` | string | 是 | 邮箱，最长 254，注册时转为小写 |
| `password` | string | 是 | 8–128 位 |
| `displayName` | string \| null | 否 | 最长 40 字符，去除首尾空白；空字符串视为 `null` |
| `turnstileToken` | string | 条件 | 服务端 `turnstile.enabled = true` 时必填；由 Turnstile 组件生成，`action` 为 `register` |

响应 `201`：

```json
{
  "token": "…32字节随机数的 base64url…",
  "tokenType": "Bearer",
  "expiresAt": "2027-01-26T14:20:36.791Z",
  "user": {
    "id": "usr_…",
    "email": "user@example.com",
    "displayName": "指挥官",
    "cloudEnabled": true,
    "consentGranted": false,
    "consentVersion": null,
    "consentGrantedAt": null,
    "consentRevokedAt": null,
    "dataUploadedAt": null,
    "dataRevision": 0,
    "accountCount": 0,
    "roleCount": 0,
    "isAdmin": false,
    "banned": false,
    "bannedAt": null,
    "banReason": null,
    "createdAt": "2026-12-27T14:20:36.747Z",
    "updatedAt": "2026-12-27T14:20:36.747Z"
  }
}
```

`PublicUser` 含 `isAdmin`、`banned`、`bannedAt`、`banReason` 字段（注册用户默认非管理员、未封禁），以及 `avatarUrl`（自定义头像相对路径，未上传时为 `null`）。

错误：`400 VALIDATION_ERROR`、`400 TURNSTILE_REQUIRED`、`403 REGISTRATION_DISABLED`（管理员关闭注册）、`403 TURNSTILE_FAILED`、`409 EMAIL_TAKEN`、`503 TURNSTILE_UNAVAILABLE`。

#### `POST /api/v1/auth/login`

请求体：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `email` | string | 是 | 注册邮箱 |
| `password` | string | 是 | 账户密码 |
| `turnstileToken` | string | 条件 | 服务端 `turnstile.enabled = true` 时必填；`action` 为 `login` |

响应 `200` 与注册的会话结构相同。错误：`400 VALIDATION_ERROR`、`400 TURNSTILE_REQUIRED`、`401 INVALID_CREDENTIALS`、`403 TURNSTILE_FAILED`、`403 ACCOUNT_BANNED`、`503 TURNSTILE_UNAVAILABLE`。未知邮箱也会执行一次哑密码校验以降低时序差异。

#### `POST /api/v1/auth/logout`

需要认证。删除当前 Token 对应会话，响应 `200`：`{ "ok": true }`。

---

### 3.3 当前用户

#### `GET /api/v1/me`

响应 `200`：

```json
{
  "user": { "id": "usr_…", "email": "…", "cloudEnabled": true, "consentGranted": true, "…": "…" },
  "requiredConsentVersion": "2026-12-27",
  "serverTime": "2026-12-27T14:20:36.827Z"
}
```

#### `PATCH /api/v1/me`

请求体至少包含一个字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `displayName` | string \| null | 最长 40 字符；`null` 或空白字符串表示清空 |
| `cloudEnabled` | boolean | 是否参与每日 08:00 自动签到（仍需已同意且已上传数据） |

响应 `200`：`{ "user": PublicUser }`。空对象或字段类型错误返回 `400 VALIDATION_ERROR`。

#### `PUT /api/v1/me/avatar`

上传当前用户的自定义头像（仅用于 Cloud 服务展示，与游戏数据获取无关）。请求体为 `multipart/form-data`：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `file` | 文件 | 是 | 头像图片，仅支持 JPEG / PNG / WebP（按文件头魔数校验），不超过 1 MB |
| `turnstileToken` | string | 条件 | 服务端 `turnstile.enabled = true` 时必填，由 Turnstile 组件生成，`action` 为 `avatar` |

服务端校验通过后覆盖写入 R2 `users/{userId}/avatar`，更新 `users.avatar_updated_at`（同时刷新 `updated_at`），并记录审计 `user.avatar.update`。响应 `200`：`{ "user": PublicUser }`，其中 `avatarUrl` 形如 `/api/v1/users/{userId}/avatar?v=<毫秒时间戳>`（每次更新都会变化，便于缓存击穿）。错误：`400 VALIDATION_ERROR`、`400 TURNSTILE_REQUIRED`、`401 UNAUTHORIZED`、`403 TURNSTILE_FAILED`、`413 PAYLOAD_TOO_LARGE`、`503 TURNSTILE_UNAVAILABLE`。

#### `DELETE /api/v1/me/avatar`

需要认证。删除 R2 `users/{userId}/avatar` 并清空 `users.avatar_updated_at`（`avatarUrl` 变为 `null`），记录审计 `user.avatar.delete`。响应 `200`：`{ "user": PublicUser }`。

#### `GET /api/v1/users/{userId}/avatar`

公开（无需认证）读取用户头像，供 Dashboard 与客户端 `<img>` 直接加载。响应为头像图片二进制，`Content-Type` 为 `image/jpeg` / `image/png` / `image/webp`，`Cache-Control: public, max-age=31536000, immutable`；用户不存在、未上传头像或对象缺失返回 `404 NOT_FOUND`。由于 URL 带 `v` 版本参数，更新头像后 URL 会变化，可安全长期缓存。

#### `POST /api/v1/me/password`

请求体：`{ "currentPassword": "…", "newPassword": "…" }`

- 新密码 8–128 位且不能与当前密码相同。
- 成功后更新 PBKDF2-SHA256 哈希（100,000 次迭代、随机盐），并失效其他会话；当前 Token 保留。
- 响应 `200`：`{ "ok": true }`。
- 错误：`400 VALIDATION_ERROR`、`401 INVALID_PASSWORD`。

#### `DELETE /api/v1/me`

请求体：`{ "password": "当前密码" }`

校验密码后删除该用户的 R2 前缀（`users/{userId}/`）以及 D1 中的 `run_items`、`runs`、`role_index`、`sessions`、`audit_log`、`users`。响应 `204` 无正文。错误：`400 VALIDATION_ERROR`、`401 INVALID_PASSWORD`。

---

### 3.4 云端数据与同意

#### 同意流程

1. `GET /api/v1/me` 或 `GET /api/v1/health` 获取 `requiredConsentVersion`。
2. 客户端向用户展示说明并取得明确同意。
3. 调用 `PUT /api/v1/data`，请求体必须同时带：
   - `"consent": true`
   - `"consentVersion": "<requiredConsentVersion>"`
4. 每次成功上传都会记录同意时间、清空撤回时间、`revision + 1`，并用新数据整体替换 R2 配置文件与 D1 `role_index`（历史 `runs` / `run_items` 保留）。重建时按 `role_key` 保留原行的最近签到状态（`last_status` / `last_run_id` / `last_run_date` / `last_checked_at` / `last_code` / `last_error`）与 `created_at`，因此签到完成后再次上传档案不会把当天「已签到」状态清空；真正新增的角色按全新状态处理。
5. 上传请求必须带 `X-EndProtocol-Client: endprotocol`；网页或脚本缺少该头会得到 `403 CLIENT_UPLOAD_REQUIRED`。该限制只用于确保数据由桌面客户端上传，部署者仍应保护好账户凭据。
6. `DELETE /api/v1/data` 撤回同意，删除 R2 前缀、`role_index`、`runs`、`run_items`，重置计数；账户与会话保留。

#### `GET /api/v1/data`

响应 `200`（永不含凭据明文）：

```json
{
  "uploaded": true,
  "uploadedAt": "2026-12-27T14:20:36.791Z",
  "revision": 1,
  "accountCount": 1,
  "roleCount": 2,
  "consent": {
    "requiredVersion": "2026-12-27",
    "granted": true,
    "version": "2026-12-27",
    "grantedAt": "2026-12-27T14:20:36.791Z",
    "revokedAt": null
  },
  "accounts": [
    {
      "userId": "acc-1",
      "nickname": "主账号",
      "roleCount": 2,
      "games": { "endfield": 1, "arknights": 1 },
      "credentialStatus": "ready"
    }
  ]
}
```

`credentialStatus`：

| 值 | 含义 |
| --- | --- |
| `ready` | 同时有 `cred` 与 `token` |
| `refreshable` | 缺少 `cred`/`token` 之一，但有 `hytoken` 可用于自动刷新 |
| `missing` | 三者均缺失（上传校验通常已阻止） |

如果 R2 文件损坏无法解析，返回 `500 DATA_CORRUPTED`。

#### `PUT /api/v1/data`

仅接受 EndProtocol 客户端上传：请求头必须包含 `X-EndProtocol-Client: endprotocol`（大小写不敏感），否则返回 `403 CLIENT_UPLOAD_REQUIRED`。请求体上限 1 MB。外围字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `consent` | boolean | 是 | 必须为 `true` |
| `consentVersion` | string | 是 | 必须等于服务端 `CONSENT_VERSION`（默认 `2026-12-27`） |
| `autoSignRoleIds` | string[] | 否 | 最多 1000 个 roleId；角色未显式提供 `cloudSign` 时用该集合决定默认开关 |
| `source` | object | 否 | `{ app?, appVersion?, exportedAt? }`，每个字符串最多 60 字符 |
| `accounts` | object[] | 是 | 1–50 个账号 |

账号对象：

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `userId` | string | 是 | 1–128 字符，所有账号间唯一 |
| `nickname` | string | 否 | ≤ 80 字符 |
| `avatar` | string | 否 | ≤ 1024 字符；账号头像 URL，仅接受 http/https 链接 |
| `cred` | string | 条件 | ≤ 8192 字符；`cred` 与 `hytoken` 不能同时为空（云端签到只依赖 `cred`，不再要求 `device_token`） |
| `token` | string | 否 | ≤ 8192 字符；签名密钥，缺失时若有 `hytoken` 会自动刷新 |
| `hytoken` | string | 条件 | ≤ 8192 字符；`cred`/`token` 缺失时用于换取新凭据 |
| `roles` | object[] | 否 | 每账号最多 200 个；缺省视为空数组 |

角色对象：

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| `roleId` | string | 是 | 1–128 字符；`roleKey = "{game}:{roleId}"` 在所有账号间唯一 |
| `game` | string | 是 | `endfield` 或 `arknights`（大小写不敏感） |
| `serverId` | string | 条件 | `endfield` 必填；≤ 64 字符 |
| `bindingUid` | string | 条件 | `arknights` 必填；≤ 128 字符 |
| `nickname` | string | 否 | ≤ 80 字符 |
| `level` | number | 否 | 0–9999 的有限数字，服务端截断为整数，默认 0 |
| `cloudSign` | boolean | 否 | 显式值优先；否则由 `autoSignRoleIds` 是否包含 `roleId` 决定；都未提供时默认 `true` |
| `u8Authorized` | boolean | 否 | 客户端抽卡记录授权开关；显式 `false` 时 `/gacha/roles/{roleKey}/token` 返回 `403 GACHA_NOT_AUTHORIZED`，缺省按已授权兼容 |

其他约束：

- 所有字符串去除首尾空白，不能包含控制字符（`\u0000-\u001f`、`\u007f`）。
- 总角色数（跨所有账号）最多 200。
- 校验错误一次性收集到 `details` 中返回 `400 VALIDATION_ERROR`。

完整示例：

```json
{
  "consent": true,
  "consentVersion": "2026-12-27",
  "autoSignRoleIds": ["1001"],
  "source": {
    "app": "EndProtocol",
    "appVersion": "0.1.7",
    "exportedAt": "2026-12-27T14:00:00Z"
  },
  "accounts": [
    {
      "userId": "local-account-id",
      "nickname": "主账号",
      "cred": "<SKLAND_CRED>",
      "token": "<SKLAND_TOKEN>",
      "hytoken": "<HYTOKEN>",
      "roles": [
        {
          "roleId": "1001",
          "game": "endfield",
          "serverId": "1",
          "nickname": "管理员",
          "level": 60,
          "cloudSign": true
        },
        {
          "roleId": "2002",
          "game": "arknights",
          "bindingUid": "300000001",
          "nickname": "博士",
          "level": 90,
          "cloudSign": false
        }
      ]
    }
  ]
}
```

响应 `200`：

```json
{
  "uploaded": true,
  "uploadedAt": "2026-12-27T14:20:36.791Z",
  "revision": 1,
  "accountCount": 1,
  "roleCount": 2,
  "consent": {
    "requiredVersion": "2026-12-27",
    "granted": true,
    "version": "2026-12-27",
    "grantedAt": "2026-12-27T14:20:36.791Z",
    "revokedAt": null
  },
  "user": { "id": "usr_…", "email": "…", "consentGranted": true, "dataRevision": 1, "…": "…" }
}
```

错误：`400 CONSENT_REQUIRED`、`400 CONSENT_VERSION_MISMATCH`、`400 VALIDATION_ERROR`、`403 CLIENT_UPLOAD_REQUIRED`、`413 PAYLOAD_TOO_LARGE`。

#### `DELETE /api/v1/data`

撤回同意并清理云端数据，响应 `200`：

```json
{
  "revoked": true,
  "user": { "id": "usr_…", "consentGranted": false, "dataRevision": 0, "accountCount": 0, "roleCount": 0, "…": "…" }
}
```

#### `GET /api/v1/data/profile`

仅接受 EndProtocol 客户端：必须携带 `X-EndProtocol-Client: endprotocol`，否则返回 `403 CLIENT_UPLOAD_REQUIRED`。用于 EndProtocol 客户端登录后的数据同步：读取云端完整配置，以便用户选择「覆盖本地」。

响应 `200`：

```json
{
  "uploaded": true,
  "uploadedAt": "2026-12-27T14:20:36.791Z",
  "revision": 1,
  "accounts": [
    {
      "userId": "local-account-id",
      "nickname": "主账号",
      "cred": "<SKLAND_CRED>",
      "token": "<SKLAND_TOKEN>",
      "hytoken": "<HYTOKEN>",
      "roles": [
        { "roleId": "1001", "game": "endfield", "serverId": "1", "nickname": "管理员", "level": 60, "cloudSign": true }
      ]
    }
  ],
  "source": { "app": "EndProtocol", "appVersion": "0.1.7", "exportedAt": "2026-12-27T14:00:00Z" }
}
```

错误：`403 CLIENT_UPLOAD_REQUIRED`、`500 DATA_CORRUPTED`。

---

### 3.5 总览

#### `GET /api/v1/overview`

响应 `200`：

```json
{
  "user": { "id": "usr_…", "email": "…", "cloudEnabled": true, "…": "…" },
  "requiredConsentVersion": "2026-12-27",
  "serverTime": "2026-12-27T14:20:37.000Z",
  "schedule": {
    "timezone": "Asia/Shanghai",
    "primaryClock": "08:00",
    "retryClock": "16:00",
    "primaryCron": "0 0 * * *",
    "retryCron": "0 8 * * *",
    "nextPrimaryAt": "2026-12-27T00:00:00.000Z",
    "nextRetryAt": "2026-12-27T08:00:00.000Z"
  },
  "roles": {
    "total": 2,
    "cloudSignEnabled": 1,
    "success": 0,
    "alreadySigned": 0,
    "failed": 2,
    "neverChecked": 0,
    "pendingToday": 1,
    "byGame": {
      "endfield": { "total": 1, "cloudSignEnabled": 1, "success": 0, "alreadySigned": 0, "failed": 1, "neverChecked": 0, "pendingToday": 1 },
      "arknights": { "total": 1, "cloudSignEnabled": 0, "success": 0, "alreadySigned": 0, "failed": 1, "neverChecked": 0, "pendingToday": 0 }
    }
  },
  "today": {
    "date": "2026-12-27",
    "primaryRun": null,
    "retryRun": null
  },
  "latestRun": null,
  "activeRun": null
}
```

- `pendingToday`：开启云端签到、且今日（UTC+8，零点换日）尚无签到结果的角色数。
- `success` / `alreadySigned` / `failed`：仅统计 `last_run_date` 等于今天（UTC+8）的角色；跨天后昨日结果不再计入，未跑当日任务的角色归入 `neverChecked`（与 `pendingToday` 对应）。
- `nextPrimaryAt` / `nextRetryAt`：严格晚于当前时刻的下一次 08:00 / 16:00（UTC）。
- `today.primaryRun` / `today.retryRun` 为当天对应 `kind` 的任务摘要（用于轮询进度）。

---

### 3.6 角色索引

#### `GET /api/v1/roles`

查询参数：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `game` | string | 全部 | `endfield` 或 `arknights` |
| `status` | string | 全部 | `success` / `already_signed` / `failed` / `never` |
| `cloudSign` | string | 全部 | `"true"` 或 `"false"` |
| `search` | string | - | ≤ 100 字符；匹配 `roleId`、`nickname`、`serverId`、`accountUserId`（前缀模糊） |
| `limit` | integer | 50 | 1–200 |
| `offset` | integer | 0 | ≥ 0 |

排序：`failed` 优先，其次 `success`、`already_signed`、未签到；同级按 `updated_at DESC, role_key ASC`。

响应 `200`：

```json
{
  "data": [
    {
      "key": "endfield:1001",
      "roleId": "1001",
      "game": "endfield",
      "serverId": "1",
      "nickname": "管理员",
      "level": 60,
      "accountUserId": "local-account-id",
      "cloudSign": true,
      "lastStatus": "failed",
      "lastRunId": "run_…",
      "lastRunDate": "2026-12-27",
      "lastCheckedAt": "2026-12-27T14:20:41.266Z",
      "lastCode": 10002,
      "lastError": "API error: code=10002, message=用户未登录",
      "updatedAt": "2026-12-27T14:20:41.266Z"
    }
  ],
  "meta": { "total": 2, "limit": 50, "offset": 0 }
}
```

#### `PATCH /api/v1/roles/{roleKey}`

路径参数 `roleKey` 推荐使用 `game:roleId`（如 `endfield:1001`、`arknights:2002`）。若不包含冒号则按 `roleId` 在当前用户内查找，命中多个返回 `409 AMBIGUOUS_ROLE`。

请求体：`{ "cloudSign": true }`

响应 `200`：

```json
{
  "role": {
    "key": "endfield:1001",
    "roleId": "1001",
    "game": "endfield",
    "serverId": "1",
    "nickname": "管理员",
    "level": 60,
    "accountUserId": "local-account-id",
    "cloudSign": true,
    "lastStatus": "failed",
    "lastRunId": "run_…",
    "lastRunDate": "2026-12-27",
    "lastCheckedAt": "2026-12-27T14:20:41.266Z",
    "lastCode": 10002,
    "lastError": "API error: code=10002, message=用户未登录",
    "updatedAt": "2026-12-27T14:20:45.000Z"
  }
}
```

> `cloudSign` 仅控制角色是否参与每日定时签到（08:00 / 16:00）；手动签到已禁用。

---

### 3.7 云端签到

#### `GET /api/v1/checkins`

查询参数：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `kind` | string | 全部 | `schedule` / `retry`（`manual` 仅用于历史记录） |
| `status` | string | 全部 | `running` / `completed` / `failed` / `skipped` |
| `limit` | integer | 20 | 1–100 |
| `offset` | integer | 0 | ≥ 0 |

响应 `200`：

```json
{
  "data": [
    {
      "id": "run_5e3dc77620df412b962abf0df29b61ac",
      "kind": "retry",
      "runDate": "2026-12-27",
      "status": "completed",
      "trigger": "cron:16:00",
      "total": 2,
      "succeeded": 0,
      "alreadySigned": 0,
      "failed": 2,
      "startedAt": "2026-12-27T14:21:36.734Z",
      "finishedAt": "2026-12-27T14:21:36.966Z",
      "durationMs": 232,
      "error": null
    }
  ],
  "meta": { "total": 1, "limit": 20, "offset": 0 }
}
```

#### `POST /api/v1/checkins`

手动签到已禁用，固定返回 `405`：

```json
{ "error": "手动签到已禁用，请使用每日定时签到", "code": "MANUAL_CHECKIN_DISABLED" }
```

每日 08:00 主签到与 16:00 失败重试由 Cron 自动触发；`cloudSign` 控制角色是否参与。

#### `GET /api/v1/checkins/{runId}`

只允许访问当前用户自己的任务，否则 `404 RUN_NOT_FOUND`。

响应 `200`：

```json
{
  "run": {
    "id": "run_97bdbd5e64ae4e7a865d7f4934243122",
    "kind": "schedule",
    "runDate": "2026-12-27",
    "status": "completed",
    "trigger": "cron:08:00",
    "total": 2,
    "succeeded": 0,
    "alreadySigned": 0,
    "failed": 2,
    "startedAt": "2026-12-27T14:20:40.925Z",
    "finishedAt": "2026-12-27T14:20:41.269Z",
    "durationMs": 344,
    "error": null
  },
  "items": [
    {
      "roleKey": "endfield:1001",
      "roleId": "1001",
      "game": "endfield",
      "accountUserId": "local-account-id",
      "nickname": "管理员",
      "status": "failed",
      "code": 10002,
      "message": "API error: code=10002, message=用户未登录",
      "durationMs": 43,
      "finishedAt": "2026-12-27T14:20:41.266Z",
      "credentialRefreshed": false,
      "response": null
    }
  ]
}
```

字段说明：

| 字段 | 说明 |
| --- | --- |
| `run.status` | `running` 执行中；`completed` 执行完成（即使有角色失败）；`failed` 运行中断；`skipped` 定时跳过 |
| `items[].status` | `success` 签到成功；`already_signed` 今日已签到（计为成功类结果）；`failed` 失败 |
| `items[].code` | 上游业务 `code`；本地/网络错误为 `-1` |
| `items[].message` | 已清洗（去控制字符、截断 500 字符）的消息 |
| `items[].credentialRefreshed` | 本次调用是否通过 `hytoken` 刷新过 `cred`/`token`（刷新的凭据会写回 R2） |
| `items[].response` | 成功或已签到时上游 `data` 摘要；序列化超过 16,000 字符时返回 `{ "truncated": true, "size": <原长度> }` |

运行中断时，尚未执行的 `items` 会被补记为 `failed`，`run.error` 为 `运行中断: <原因>`。

---

### 3.8 游戏数据

用于网页端复现 EndProtocol 客户端的数据展示。所有接口都需要登录，仅返回当前用户自己的数据。

> **全部在浏览器端请求**：游戏数据（终末地 `card/detail`、明日方舟 `player/info`）、账号头像（`/web/v1/user`）与设备指纹 `dId`（数美 `deviceprofile/v4`）均由 Dashboard **在浏览器中直连上游**拉取，并做 5 分钟内存缓存（刷新按钮强制重新拉取）。Worker **不请求任何游戏数据或指纹数据**，也不代理上游请求、不写入 R2 游戏数据缓存；它只负责登录鉴权、存储凭据、向已登录浏览器下发 `cred`/`token`，以及在凭据失效时用 `hytoken` 完成一次纯 OAuth 换票（`refresh-credential`）。
>
> 为完成浏览器端签名请求，`session` 接口会把当前用户自己账号的 `cred` 与签名 `token` 返回给其已登录的浏览器；`hytoken` **永不**返回给浏览器。`refresh-credential` 不调用任何游戏数据接口，仅访问鹰角通行证 OAuth 与森空岛 `generate_cred_by_code`（`as.hypergryph.com` 未开放浏览器跨域，故该凭据签发步骤保留在 Worker）。

#### `GET /api/v1/game-data/roles`

返回 `role_index` 中的角色以及对应账号凭据是否可用：

```json
{
  "data": [
    {
      "key": "endfield:1001",
      "roleId": "1001",
      "game": "endfield",
      "serverId": "1",
      "nickname": "管理员",
      "level": 80,
      "accountUserId": "acc_main",
      "avatar": "https://bbs.hycdn.cn/image/avatar/example.png",
      "credentialStatus": "ready"
    }
  ],
  "meta": { "total": 1, "hasProfile": true }
}
```

`avatar` 为**角色专属游戏内头像** URL（可能为 `null`）：终末地取 `card/detail` 的 `base.avatarUrl`、明日方舟取 `player/info` 的 `status.avatar.url`，由浏览器解析后回写 `role_index.avatar`。**不会**回退为森空岛账号头像（`profile.accounts[].avatar` 只用于账号级展示）；尚未解析时返回 `null`，角色页会由浏览器直连游戏数据逐个补全（缺失期间显示首字母占位）。与账号头像相同的旧值同样视为历史污染并返回 `null`。`credentialStatus`：`ready`（有 `cred` 与 `token`）、`refreshable`（有 `hytoken` 可刷新）、`missing`（云端 profile 缺少该账号或凭据）。

#### `GET /api/v1/game-data/{roleKey}/session`

按 `roleKey`（如 `endfield:1001`、`arknights:3001`，需 URL 编码）获取浏览器端直连森空岛所需的最小会话信息：

```json
{
  "role": {
    "key": "endfield:1001",
    "roleId": "1001",
    "game": "endfield",
    "serverId": "1",
    "nickname": "管理员",
    "level": 80,
    "accountUserId": "acc_main",
    "bindingUid": ""
  },
  "account": {
    "userId": "acc_main",
    "cred": "<SKLAND_CRED>",
    "token": "<SKLAND_TOKEN>"
  }
}
```

- 该接口只读取 D1 / R2，**不发起任何上游请求**。若账号缺少 `cred` 或 `token` 但存在 `hytoken`，会返回空字符串，由浏览器随后调用 `/refresh-credential` 换取新凭据；连 `hytoken` 也没有时返回 `409 CREDENTIAL_MISSING`。
- 设备指纹 `dId` 不再由 Worker 下发或申请：浏览器自行向 `https://fp-it.portal101.cn/deviceprofile/v4` 申请并缓存于 `localStorage`（键 `endprotocol-cloud-skland-did`），签名失败时在浏览器端本地轮换后重试；CSP `connect-src` 已允许 `zonai.skland.com` 与 `fp-it.portal101.cn`。
- 浏览器拿到会话后自行签名并请求上游：
  - 终末地：`GET https://zonai.skland.com/api/v1/game/endfield/card/detail?roleId={roleId}&serverId={serverId}&userId={account.userId}`，`data` 为 `{ "detail": { base, chars, spaceShip, domain, achieve, dungeon, bpSystem, dailyMission, weeklyMission, currentTs, … } }`；
  - 明日方舟：`GET https://zonai.skland.com/api/v1/game/player/info?uid={role.bindingUid}`，`data` 为 `{ status, chars, charInfoMap, routine, campaign, recruit, tower, building, activity, currentTs, … }`。
  - 请求头：`cred`、`dId`、`sign`、`timestamp`、`platform`、`vName`，其中 `sign = md5(hmac_sha256_hex(token, path + query + timestamp + headerJson))`，`headerJson = {"platform":"1","timestamp":"…","dId":"…","vName":"1.45.1"}`。

错误：`404 ROLE_NOT_FOUND`、`409 DATA_NOT_UPLOADED`、`409 CREDENTIAL_MISSING`（缺账号/角色、`cred`、签名 `token` 且无 `hytoken`）、`500 DATA_CORRUPTED`。

#### `POST /api/v1/game-data/{roleKey}/refresh-credential`

浏览器直连上游返回 `HTTP 401` / `code=10000`（请求异常）/ `code=10002`（用户未登录）等会话失效结果，或 `session` 返回空凭据时调用。服务端使用 R2 中的 `hytoken` 走 OAuth grant → `generate_cred_by_code` 换取新 `cred`/`token`，写回 `profile.json` 并返回。这是唯一的凭据签发接口，不访问任何游戏数据接口：

```json
{
  "account": { "userId": "acc_main", "cred": "<NEW_CRED>", "token": "<NEW_TOKEN>" }
}
```

错误：`404 ROLE_NOT_FOUND`、`409 DATA_NOT_UPLOADED`、`409 CREDENTIAL_MISSING`（无 `hytoken`）、`502 CREDENTIAL_REFRESH_FAILED`（含 hytoken 失效或刷新出的账号与云端账号不一致）。

#### `PUT /api/v1/game-data/accounts/{accountUserId}/avatar`

请求体 `{ "avatar": "https://…" }`（仅接受 http/https，≤1024 字符）。浏览器端通过森空岛 `GET /web/v1/user` 的 `data.user.avatar`（森空岛个人头像，`bbs.hycdn.cn/asset/avatar/…`）解析出账号头像后回写；**只更新** `profile.json` 的 `accounts[].avatar`（仅用于账号级展示，**不再作为角色列表兜底**），不写入 `role_index.avatar`，返回 `{ "accountUserId": "…", "avatar": "https://…" }`。错误：`400 VALIDATION_ERROR`、`404 ACCOUNT_NOT_FOUND`、`409 DATA_NOT_UPLOADED`。

#### `PUT /api/v1/game-data/roles/{roleKey}/avatar`

请求体 `{ "avatar": "https://…" }`（仅接受 http/https，≤1024 字符）。浏览器拉取该角色的游戏数据后解析出**角色专属头像**（终末地 `detail.base.avatarUrl`；明日方舟 `status.avatar.url`）回写，只更新 `role_index.avatar` 中该 `role_key` 对应的一行，不影响同账号其它角色，也不修改 `profile.json`。返回 `{ "roleKey": "…", "avatar": "https://…" }`。错误：`400 VALIDATION_ERROR`、`404 ROLE_NOT_FOUND`。

---

### 3.9 抽卡记录

云端按角色保存完整抽卡记录（与客户端本地 `gacha_records_*.json` / `gacha_weapon_records_*.json` / `arknights_gacha_records_*.json` 结构一致）。每个角色一份数据集存放在 R2 `users/{userId}/gacha/{encodeURIComponent(roleKey)}.json`，D1 `gacha_index` 只保存版本与统计元数据。

`GachaDataset` 结构：

```json
{
  "schemaVersion": 1,
  "roleKey": "endfield:1001",
  "roleId": "1001",
  "game": "endfield",
  "revision": 3,
  "updatedAt": "2026-12-29T10:00:00.000Z",
  "updatedBy": "web",
  "lastSyncTime": 1798454400000,
  "pools": { "pool-1": { "poolName": "角色寻访", "poolType": "E_CharacterGachaPoolType_Standard" } },
  "records": [
    { "kind": "draw", "poolId": "pool-1", "poolName": "角色寻访", "nameText": "……", "gachaTs": "1798454400000", "seqId": "100", "charId": "…", "charName": "…", "rarity": 6, "isNew": true }
  ],
  "weaponPools": {},
  "weaponRecords": [
    { "kind": "draw", "poolId": "wp-1", "poolName": "武器寻访", "nameText": "……", "gachaTs": "1798454400000", "seqId": "200", "weaponId": "…", "weaponName": "…", "weaponType": "…", "rarity": 6, "isNew": true }
  ]
}
```

- 终末地：`records` 为角色寻访、`weaponRecords` 为武器寻访；明日方舟只有 `records`（`rarity` 已 +1 等于星数，`seqId` 合成为 `{poolId}|{gachaTs}|{pos}`），`weaponPools` / `weaponRecords` 会被忽略并始终保持为空。
- 每条记录以 `seqId` 为唯一身份；服务端会清洗字段并丢弃未知字段与空字符串。
- 角色必须已存在于 `role_index`（即已通过 `PUT /api/v1/data` 上传），`roleKey = "{game}:{roleId}"`。

合并与冲突语义（`PUT` 时）：

| 情况 | 默认行为 | `conflictPolicy: "incoming"` |
| --- | --- | --- |
| 传入 `seqId` 在云端不存在 | 新增（`addedRecords` / `addedWeaponRecords`） | 同左 |
| 同 `seqId` 内容一致 | 不变（`unchangedRecords`） | 同左 |
| 同 `seqId` 内容不同，且仅云端缺失字段可补齐 | 补齐缺失字段并记录 `merged` 冲突 | 同左 |
| 同 `seqId` 字段真实分歧 | 保留云端旧值，记录 `existing` 冲突 | 采用传入值并记录 `incoming` 冲突（`overwritten: true`） |
| 传入缺少云端已有 `seqId` | 保留云端记录（`retainedExistingRecords`） | 同左 |
| `replaceExisting: true` | 以传入集合整体覆盖，缺少的云端记录计入 `removedExistingRecords`，同 `seqId` 分歧按 `incoming` 处理 | 同左 |

`merge.conflicts` 最多返回 50 条（超出时 `conflictsTruncated` 为 `true`），`conflictCount` 为冲突总数。`revision` 仅在记录或元数据发生变化时 +1；无变更时不写 R2/D1，`merge.changed` 为 `false`。

#### `GET /api/v1/gacha`

返回当前用户全部角色的抽卡摘要：`{ "data": GachaSummary[] }`。字段：`roleKey`、`roleId`、`game`、`nickname`、`revision`、`recordCount`、`weaponRecordCount`、`lastSyncTime`、`updatedAt`、`updatedBy`；尚未同步过抽卡记录的角色 `revision` 为 `0`。

#### `GET /api/v1/gacha/roles/{roleKey}`

返回 `{ role, summary, dataset }`；云端尚无该角色数据集时 `dataset` 为 `null`。角色不存在返回 `404 ROLE_NOT_FOUND`。

#### `PUT /api/v1/gacha/roles/{roleKey}`

请求体上限 8 MB：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `source` | string | 否 | `client` 或 `web`；缺省由 `X-EndProtocol-Client: endprotocol` 头判定，否则为 `web` |
| `lastSyncTime` | number\|null | 否 | 最近一次向游戏拉取的时间（毫秒），非负；非替换合并时取最大值 |
| `pools` | object | 否 | `poolId -> { poolName, poolType }`，最多 500 项 |
| `records` | object[] | 否 | 角色寻访记录，最多 50,000 条，`seqId` 不可重复 |
| `weaponPools` | object | 否 | 武器卡池表，最多 500 项 |
| `weaponRecords` | object[] | 否 | 武器寻访记录，最多 50,000 条 |
| `conflictPolicy` | string | 否 | `existing`（默认）或 `incoming` |
| `replaceExisting` | boolean | 否 | 默认 `false`；`true` 时整体覆盖云端已有记录与卡池 |

响应 `200`：`{ role, summary, dataset, merge }`，其中 `merge`：

```json
{
  "addedRecords": 2, "addedWeaponRecords": 0,
  "updatedRecords": 0, "updatedWeaponRecords": 0,
  "unchangedRecords": 100, "unchangedWeaponRecords": 0,
  "retainedExistingRecords": 0, "retainedExistingWeaponRecords": 0,
  "removedExistingRecords": 0, "removedExistingWeaponRecords": 0,
  "conflictCount": 0, "conflicts": [], "conflictsTruncated": false,
  "replaced": false, "changed": true
}
```

发生变更时记录审计 `gacha.upload`。校验错误返回 `400 VALIDATION_ERROR`（`details` 含字段路径与原因）。

#### `POST /api/v1/gacha/roles/{roleKey}/token`

用云端保存的 `hytoken` 换取 u8token（只签发凭据，不请求任何游戏数据），响应 `{ role, token }`。角色缺少 `bindingUid` 或 `hytoken` 返回 `409 CREDENTIAL_MISSING`；上传数据中显式 `u8Authorized: false` 返回 `403 GACHA_NOT_AUTHORIZED`；换取失败返回 `502 GACHA_TOKEN_FAILED`。

#### `GET /api/v1/gacha/roles/{roleKey}/relay/{endpoint}`

供 Dashboard 在浏览器端同步抽卡记录使用的同源转发（上游 webview 域名不返回跨域头，Worker 不缓存、不落盘，只透传）。请求头 `X-Gacha-Token` 传入上述 u8token。允许的 `endpoint` 与查询参数白名单：

| 游戏 | `endpoint` | 转发上游路径 | 允许的查询参数 |
| --- | --- | --- | --- |
| endfield | `meta` | `/api/record/char/meta` | 无 |
| endfield | `char` | `/api/record/char` | `pool_type`、`pool_id`、`seq_id` |
| endfield | `weapon` | `/api/record/weapon` | `seq_id` |
| arknights | `cate` | `/api/gacha/cate` | 无 |
| arknights | `history` | `/api/gacha/history` | `category`、`gachaTs`、`pos` |

成功时原样返回上游解析后的 JSON；上游非 2xx 或业务失败返回 `502 GACHA_UPSTREAM_FAILED`，超时（20s）返回 `504 GACHA_UPSTREAM_TIMEOUT`，不在白名单的 `endpoint` 返回 `404 NOT_FOUND`。浏览器端按 `seqId` / `category` 逐页拉取并归一化后，通过 `PUT /api/v1/gacha/roles/{roleKey}`（`source: "web"`）写回云端。

---

### 3.10 管理员后台

以下接口均要求 `users.is_admin = 1`，否则 `403 FORBIDDEN`；被封禁的管理员也无法通过认证。管理员不能封禁/删除自己，也不能封禁/删除其他管理员。管理操作写入 `audit_log`（`user_id` 为操作管理员，`detail` 为 JSON 字符串）。

#### `GET /api/v1/admin` 或 `GET /api/v1/admin/overview`

```json
{
  "users": { "total": 1, "active": 1, "banned": 0, "admins": 1 },
  "roles": { "total": 14, "failed": 2 },
  "runs": { "total": 32, "today": 2, "running": 0 },
  "registrationEnabled": true,
  "today": "2026-12-28",
  "recentAudit": [
    {
      "id": 12,
      "userId": "usr_…",
      "userEmail": "admin@example.com",
      "userDisplayName": "管理员",
      "action": "admin.settings.update",
      "detail": "{\"registrationEnabled\":false}",
      "createdAt": "2026-12-28T15:58:57.587Z"
    }
  ]
}
```

#### `GET /api/v1/admin/settings` · `PUT|PATCH /api/v1/admin/settings`

`GET` 返回 `{ "registrationEnabled": true }`。`PUT`/`PATCH` 请求体 `{ "registrationEnabled": boolean }`（缺失或非布尔返回 `400 VALIDATION_ERROR`），写入 `site_settings` 表并记录审计 `admin.settings.update`；关闭后 `POST /api/v1/auth/register` 返回 `403 REGISTRATION_DISABLED`，`/api/v1/health` 的 `registration.enabled` 变为 `false`，现有账号登录与签到不受影响。

#### `GET /api/v1/admin/users`

查询参数：`limit`（默认 20，最大 100）、`offset`、`status`（`active` / `inactive` / `banned` / `admin`）、`search`（≤100，匹配邮箱、显示名或用户 ID）。返回 `Paginated<PublicUser>`（含 `isAdmin`、`banned`、`bannedAt`、`banReason`）。

#### `GET /api/v1/admin/users/{userId}`

返回 `{ user: PublicUser, accounts: DataAccountSummary[], roles: RoleView[], runs: RunSummary[] }`（最近 10 条签到任务）。用户不存在返回 `404 USER_NOT_FOUND`。

#### `POST /api/v1/admin/users/{userId}/ban`

请求体可选 `{ "reason": "≤200 字符" }`（空 body 也允许）。将 `banned_at` 设为当前时间、`ban_reason` 记录原因、删除该用户全部 `sessions`，记录审计 `admin.user.ban`。响应 `200`：`{ "user": PublicUser }`。被封禁用户登录返回 `403 ACCOUNT_BANNED`，已有会话立即失效，且不再被定时签到选中。错误：`404 USER_NOT_FOUND`、`400 CANNOT_MODIFY_SELF`、`400 CANNOT_BAN_ADMIN`、`400 VALIDATION_ERROR`。

#### `POST /api/v1/admin/users/{userId}/unban`

清空 `banned_at`/`ban_reason`，记录审计 `admin.user.unban`，响应 `200`：`{ "user": PublicUser }`。

#### `DELETE /api/v1/admin/users/{userId}`

永久删除账号及其全部数据：R2 前缀 `users/{userId}/`（profile 与游戏数据缓存）与 D1 `run_items`、`runs`、`role_index`、`sessions`、`audit_log`、`users`。记录审计 `admin.user.delete`（在删除后写入，保留操作者信息）。响应 `204`。错误：`404 USER_NOT_FOUND`、`400 CANNOT_DELETE_SELF`、`400 CANNOT_DELETE_ADMIN`。

#### `GET /api/v1/admin/roles`

查询参数：`userId`、`game`、`status`、`search`（≤100）、`limit`（默认 50，最大 200）、`offset`。返回 `Paginated<RoleView & { userId, userEmail, userDisplayName }>`。

#### `GET /api/v1/admin/checkins` · `GET /api/v1/admin/checkins/{runId}`

列表支持 `userId`、`kind`、`status`、`limit`（默认 20，最大 100）、`offset`，返回 `Paginated<RunSummary & { userId, userEmail, userDisplayName }>`。详情返回 `{ run, user: { id, email, displayName }, items }`，可查询任意用户的任务。

#### `GET /api/v1/admin/audit`

查询参数：`action`（模糊匹配）、`userId`、`limit`（默认 50，最大 200）、`offset`。返回 `Paginated<{ id, userId, userEmail, userDisplayName, action, detail, createdAt }>`（用户字段通过 LEFT JOIN `users` 得到）。

---

## 4. 签到实现说明

云端签到逻辑移植自桌面端 Rust 实现（`src-tauri/src/services/skland_service.rs`、`arknights_service.rs`、`utils/api_health.rs`）。

### 4.1 上游请求

| 游戏 | 方法与 URL | 请求体 | 关键额外请求头 |
| --- | --- | --- | --- |
| 终末地 | `POST https://zonai.skland.com/web/v1/game/endfield/attendance` | `{}` | `sk-game-role: 3_{roleId}_{serverId}`、`token` |
| 明日方舟 | `POST https://zonai.skland.com/api/v1/game/attendance` | `{"gameId":1,"uid":"<bindingUid>"}` | - |

两者都携带：`cred`、`dId`、`sign`、`timestamp`、`platform: "1"`、`vName: "1.45.1"`、`Content-Type: application/json`、`Origin: https://game.skland.com`、`Referer: https://game.skland.com/`、`X-Requested-With: com.hypergryph.skland` 及 Android WebView + SKLand User-Agent。

签名算法：

```text
headerJson = {"platform":"1","timestamp":"<ts>","dId":"<did>","vName":"1.45.1"}
sign       = md5_hex( hmac_sha256_hex(token, path + signInput + ts + headerJson) )
```

- `ts` 为秒级 Unix 时间戳；`signInput` 为 POST 请求体原文（GET 时为 query）。
- 设备指纹 `dId`（`"B" + deviceId`）优先使用环境变量 `SKLAND_DID`，否则从 R2 `system/did.json` / 隔离内存缓存读取，缓存缺失时向数美 `deviceprofile/v4` 生成并回写；指纹请求地址可通过 `FINGERPRINT_URL` 覆盖。
- **每个任务只取一次 dId**：一次签到任务（`executeRun`）开始时获取一个 dId 并在所有角色间复用；定时 tick（`runScheduledTick`）获取一次后传给并发执行的所有任务；每次游戏数据请求也只获取一次。仅当上游返回签名类/时钟偏差错误时才轮换一次 dId 重试。
- **仅依赖 `cred`**：签到不再要求 `device_token`（客户端上传本来也不包含该字段）。缺少 `cred` 且无 `hytoken` 时返回“缺少 cred，且没有可用的 hytoken”；缺少签名 `token` 且无 `hytoken` 时返回“缺少签名 token，且没有可用的 hytoken 刷新”。

### 4.2 响应判定与重试

单次上游调用最多 5 次尝试：

- `code === 0`：`success`。
- 业务消息包含“重复签到 / 已签到 / 已经签到 / already signed”，或 `code === 10001` 且消息包含“签到”：`already_signed`（不算失败，不参与 16:00 重试）。
- 参数错误类（`bad_request`）：直接失败，不重试。
- 会话失效（`code === 10000` / “请求异常” / “unauthorized”）：若提供 `hytoken`，通过以下流程刷新一次并重试：
  1. `POST https://as.hypergryph.com/user/oauth2/v2/grant`，body `{ "token": hytoken, "appCode": "4ca99fa6b56cc2ba", "type": 0 }`，要求 `status === 0`，取 `data.code`；
  2. `POST https://zonai.skland.com/api/v1/user/auth/generate_cred_by_code`，body `{ "kind": 1, "code": "<code>" }`，要求 `code === 0`，取 `data.cred` / `data.token`；
  3. 用新凭据重试原请求，并把新凭据写回 R2 `profile.json`。
- 签名类/时钟偏差类（消息含 sign/timestamp/expire/过期/签名/时间，或响应 `Date` 与服务端偏差 ≥ 180 秒）：轮换一次 `dId` 后重试（设置了 `SKLAND_DID` 时不轮换）。
- 网络/解析/服务端错误：各重试一次（网络与服务端重试前等待 500 ms）。
- 其他认证类、未知错误：失败并记录上游 `code`/`message`。

> 请求失败不会影响其他角色继续执行；失败角色写入 `role_index.last_status = 'failed'` 和 `last_run_date = 当天`，从而被 16:00 重试轮次选中。

---

## 5. cURL 快速上手

```bash
# 托管服务；自托管时替换为你的域名
BASE="https://cloud.msk-network.cn/api/v1"

# 若服务端启用 Turnstile，需要先通过前端/Turnstile 组件获取一次性 token；
# 本地测试可临时保留 TURNSTILE_SECRET_KEY 为空以关闭校验。
TURNSTILE_TOKEN="<turnstile-token>"

# 1. 注册（保存 token）
REG=$(curl -s -X POST "$BASE/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"user@example.com\",\"password\":\"strong-password\",\"displayName\":\"指挥官\",\"turnstileToken\":\"$TURNSTILE_TOKEN\"}")
TOKEN=$(printf '%s' "$REG" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).token))')

# 2. 查看当前同意版本
curl -s "$BASE/me" -H "Authorization: Bearer $TOKEN"

# 3. 同意并上传数据（仅客户端请求头允许上传）
curl -s -X PUT "$BASE/data" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-EndProtocol-Client: endprotocol" \
  -H "Content-Type: application/json" \
  -d '{
    "consent": true,
    "consentVersion": "2026-12-27",
    "accounts": [{
      "userId": "local-acc-1",
      "cred": "<CRED>",
      "token": "<TOKEN>",
      "hytoken": "<HYTOKEN>",
      "roles": [
        {"roleId":"1001","game":"endfield","serverId":"1","nickname":"管理员","level":60,"cloudSign":true},
        {"roleId":"2002","game":"arknights","bindingUid":"300000001","nickname":"博士","level":90,"cloudSign":false}
      ]
    }]
  }'

# 4. 开启定时云端签到（可选，默认即为 true）
curl -s -X PATCH "$BASE/me" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"cloudEnabled":true}'

# 5. 撤回同意并删除云端数据
curl -s -X DELETE "$BASE/data" -H "Authorization: Bearer $TOKEN"

# 6. 删除账户
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE "$BASE/me" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"password":"strong-password"}'
```

---

## 6. Dashboard（HeroUI + ECharts）

Dashboard 位于 `dashboard/`，使用 React 19 + HeroUI v2（Tailwind CSS 3 + framer-motion）+ Apache ECharts 6 + Vite 7 + react-router-dom 7，构建输出到 `dashboard/dist/`，由 Worker 静态资源绑定直接提供。

| 路由 | 页面 | 主要操作 |
| --- | --- | --- |
| `/login` | 登录/注册 | 邮箱密码登录、注册、Turnstile 人机验证、查看服务状态与计划时间 |
| `/` | 仪表盘 | 查看运行中进度、当日 08:00/16:00 任务状态、云端签到总开关、最近任务与按游戏角色概览 |
| `/roles` | 角色 | 按当前游戏（侧栏游戏开关）展示角色；搜索（`/` 聚焦）、按最近状态/云端开关筛选、分页、切换 `cloudSign` |
| `/runs` | 签到记录 | 按类型/状态筛选、分页、打开任务详情抽屉（自动轮询、逐角色结果、展开上游响应）；不受游戏开关影响 |
| `/analytics` | 数据分析 | 14/30/60 日趋势、任务状态分布、35 天签到日历热力图、任务耗时、各游戏/账号角色分布、失败原因排行、洞察提示、导出 CSV；不受游戏开关影响 |
| `/data` | 服务状态 | 只读查看脱敏摘要、同意状态、撤回同意并清除云端数据；不支持网站上传或粘贴凭据，不受游戏开关影响 |
| `/game-data` | 游戏数据 · 总览 | 选择（当前游戏的）角色后展示玩家信息与概况；浏览器端直连森空岛拉取，5 分钟缓存与手动强制刷新 |
| `/game-data/characters` | 游戏数据 · 干员 | 干员列表、搜索与筛选、详情弹窗（终末地含武器/技能/天赋；明日方舟含技能/模组） |
| `/game-data/spaceship` | 终末地 · 帝江号 | 舱室等级与派驻干员的心情、信赖状态 |
| `/game-data/domain` | 终末地 · 地区 | 据点等级、调度券库存与驻守干员 |
| `/game-data/medals` | 终末地 · 奖章 | 成就奖章收集与分类 |
| `/game-data/building` | 明日方舟 · 基建 | 无人机、设施排班、干员心情/疲劳与会客室、办公室、训练室状态 |
| `/game-data/recruitment` | 明日方舟 · 公开招募 | 招募位状态与完成倒计时 |
| `/game-data/activities` | 明日方舟 · 活动进度 | 限时活动关卡通关进度 |
| `/admin` | 管理员面板 · 总览 | 独立管理员壳层（与普通用户面板完全分开，不含游戏开关与个人导航）：全站统计、注册开关、审计摘要 |
| `/admin/users` | 管理员面板 · 用户管理 | 用户搜索/筛选、详情、封禁/解封、永久删除 |
| `/admin/roles` | 管理员面板 · 角色监管 | 全站角色、云端签到开关与最近签到结果 |
| `/admin/runs` | 管理员面板 · 签到记录 | 全站签到任务与逐角色结果 |
| `/admin/audit` | 管理员面板 · 审计日志 | 管理员操作留痕查询 |
| `/settings` | 设置 | 修改显示名称、上传/移除自定义头像（Turnstile 验证）、云端签到开关、修改密码、深色/浅色主题切换、删除账户 |

实现要点：

- Token 存储在 `localStorage`（键 `endprotocol-cloud-token`），收到 `401` 自动清理并跳转登录页。
- 主题支持深色/浅色切换，偏好保存在 `localStorage`（键 `endprotocol-cloud-theme`）；基于 HeroUI 组件与玻璃拟态样式，桌面侧栏 + 移动端抽屉导航。
- 界面与本地客户端保持一致：侧栏账户卡片、品牌区、玻璃卡片、`PageHeader` 标题层级与主色调（`#fafafa` / `#171717` / `#6366f1`）。不同栏目拆分到独立页面；游戏数据按本地客户端的栏目拆分（终末地：总览/干员/帝江号/地区/奖章；明日方舟：总览/干员/基建/公开招募/活动进度），不再把所有内容堆在同一个长页面。
- 侧栏「当前游戏」分段开关（`endfield` / `arknights`，`localStorage` 键 `endprotocol-cloud-active-game`）只作用于「角色」与游戏数据页面（并决定侧栏显示哪些游戏专属栏目）；仪表盘、签到记录、数据分析、服务状态、设置均不受影响。管理员面板使用独立壳层与路由，不渲染游戏开关。
- **管理员面板与普通用户面板分开**：管理员同时保留普通用户身份，`/` 等路由仍是其个人面板；`/admin/*` 使用独立的 `AdminLayout`（深色管理侧栏、独立顶栏、独立导航与「返回用户面板」入口），各管理栏目拆分到独立路由，不再复用普通侧栏的页签布局。
- 图表使用按需引入的 Apache ECharts（`Bar` / `Line` / `Pie` + `Grid` / `Tooltip` / `Legend` / `MarkLine`），统一跟随深浅主题配色。
- 覆盖空状态、骨架加载、错误重试、最后更新时间提示与 Toast 反馈；表格/卡片双视图、分页与筛选。
- 响应头由 `dashboard/public/_headers` 定义（CSP `connect-src` 允许 `zonai.skland.com` 与 `fp-it.portal101.cn`，并允许 `challenges.cloudflare.com`；含 `X-Frame-Options`、`Referrer-Policy` 等）。
- 网站不提供账号数据上传入口；`PUT /data` 只由 EndProtocol 桌面客户端携带 `X-EndProtocol-Client` 头发起。
- 「管理面板」入口仅管理员可见：非管理员访问 `/admin` 会被重定向回首页；管理员可从普通面板侧栏进入独立管理面板，并在管理面板中返回用户面板。游戏数据页在浏览器端直连森空岛拉取数据（5 分钟内存缓存），设备指纹 `dId` 与头像解析同样由浏览器直连上游完成；Cloudflare Worker 在面板链路上不请求任何外部数据接口，只负责鉴权、读取/下发 `cred`/`token`，以及用 `hytoken` 做纯 OAuth 换票的凭据签发（`refresh-credential`）；`hytoken` 始终留在服务端。角色/账号头像均只保存 URL 字符串、不保存图片二进制：账号头像来自上传时保存的 `avatar` 或浏览器通过 `/web/v1/user` 解析后回写，仅用于账号级展示；角色头像由浏览器从各自游戏数据中解析（终末地 `base.avatarUrl` / 明日方舟 `status.avatar.url`）并按 `roleKey` 单独回写。角色页（`/roles`）与签到记录角色明细在缺少角色头像时由浏览器直连游戏数据逐个解析，**绝不拿森空岛账号头像当角色头像**。
- **图片全部交由客户端加载**：Worker 不代理、不缓存、不转存任何图片（头像、干员立绘、图标等均不落 R2/D1）。页面内所有远端图片统一经 `SmartImage` 以 `<img loading="lazy" decoding="async" referrerPolicy="no-referrer">` 由浏览器直连源站，CSP `img-src` 为 `'self' data: https:`；静态资源仅对 `/*.js` 设置长缓存，图片不设服务端缓存。
- **`Referrer-Policy` 必须是 `no-referrer`**（`dashboard/public/_headers` 与 `dashboard/index.html` 的 `<meta name="referrer">` 双保险）。图源 `bbs.hycdn.cn` / `web.hycdn.cn` 按 Referer ACL 拒绝控制台域名（带 `Referer: https://cloud.msk-network.cn/` 直接 403 `denied by Referer ACL`），不仅 `<img>` 受影响，**ECharts canvas 内 `new Image()` 加载的干员/武器头像同样遵循文档的 Referrer 策略**——若改回 `strict-origin-when-cross-origin` 等会发送站外 Referer 的策略，寻访保底图里的六星头像会全部退回首字占位（且不会有任何报错）。
- 登录/注册页会读取 `/api/v1/health` 的 `registration.enabled`：注册关闭时隐藏注册 Tab 并展示提示。

---

## 7. 本地开发与部署

前置：Node.js ≥ 24、Wrangler 已登录（`npx wrangler login`）。工作目录为仓库根目录。完整部署步骤（创建 D1/R2、Turnstile、自定义域、Worker Secret）见 [README.md](README.md)。

```bash
# 复制配置模板并填写自己的资源 ID / 域名 / Turnstile sitekey
cp wrangler.example.jsonc wrangler.jsonc

# 安装 Worker 与 Dashboard 依赖
npm install
npm run dashboard:install

# 本地 D1 迁移并构建 Dashboard
npm run db:migrate:local
npm run dashboard:build

# 启动本地 Worker（http://127.0.0.1:8787，同时服务静态 Dashboard）
npx wrangler dev --port 8787 --ip 127.0.0.1

# 另开终端启动 Dashboard 开发服务器（http://127.0.0.1:5173，/api 代理到 8787）
npm --prefix dashboard run dev
```

手动触发本地定时任务（Wrangler 本地开发不会按 cron 自动触发）：

```bash
# 主签到（UTC+8 08:00）
curl "http://127.0.0.1:8787/cdn-cgi/local/scheduled?cron=0+0+*+*+*&time=$(node -e 'console.log(Date.now())')"

# 失败重试（UTC+8 16:00）
curl "http://127.0.0.1:8787/cdn-cgi/local/scheduled?cron=0+8+*+*+*&time=$(node -e 'console.log(Date.now())')"
```

验证：

```bash
npm run typecheck       # Worker tsc + Dashboard tsc
npm test                # Vitest 单元测试
npm run build           # 构建 Dashboard + wrangler deploy --dry-run
```

部署（生产环境还需要通过 `wrangler secret put TURNSTILE_SECRET_KEY` 写入 Turnstile Secret）：

```bash
npm run db:migrate:remote
npm run dashboard:build
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler deploy

# 迁移 0002 后把指定账户设为管理员
npx wrangler d1 execute endprotocol-cloud-db --remote \
  --command "UPDATE users SET is_admin = 1 WHERE email = 'admin@example.com'"
```

D1 迁移：`0001_init.sql` 初始化基础表；`0002_admin_and_settings.sql` 为 `users` 增加 `is_admin`、`banned_at`、`ban_reason`（及 `idx_users_banned`），并创建 `site_settings` 表（默认 `registration_enabled = '1'`）；`0003_role_avatar.sql` 为 `role_index` 增加 `avatar` 列（角色专属游戏内头像 URL；缺失为 `NULL`，绝不用森空岛账号头像兜底，由浏览器在角色页/游戏数据页直连游戏数据解析后回写）。

资源配置位于本地 `wrangler.jsonc`（已 gitignore，模板为 `wrangler.example.jsonc`）：

- D1：`endprotocol-cloud-db`（`DB`）
- R2：`endprotocol-cloud-data`（`DATA`）
- 静态资源：`./dashboard/dist`（`ASSETS`，SPA fallback，`/api/*` 优先进 Worker）
- 变量：`CONSENT_VERSION`（默认 `2026-12-27`）、`ALLOWED_ORIGINS`（逗号分隔来源白名单）、`TURNSTILE_SITE_KEY`（公开 sitekey）
- Secret：`TURNSTILE_SECRET_KEY`（仅通过 `wrangler secret put` 或本地 `.dev.vars` 提供，绝不可提交）
- 可选变量：`SKLAND_DID`（固定设备指纹，跳过指纹请求与轮换）、`FINGERPRINT_URL`（覆盖数美指纹端点）
- Cron：`0 0 * * *`、`0 8 * * *`

---

## 8. 安全与限制

- 密码使用 PBKDF2-SHA256（100,000 次迭代、每用户随机盐）；未知邮箱登录执行哑校验。
- Bearer Token 为 32 字节随机值，服务端仅存 SHA-256；比较使用恒定时间实现。
- R2 凭据文件不通过静态路径暴露；静态资源仅来自 `dashboard/dist`。
- Turnstile Secret 只保存在 Worker Secret / 本地 `.dev.vars`；公开仓库不包含任何真实账户 ID、D1 ID、Secret 或 `.dev.vars`。
- `PUT /data` 仅接受带 `X-EndProtocol-Client: endprotocol` 的请求，网站与浏览器直传返回 `403 CLIENT_UPLOAD_REQUIRED`。
- 请求日志为结构化 JSON（`api_request`），只记录 requestId、方法、路径、状态码、耗时，不记录请求体、邮箱或 Token。
- 同意版本变更时可通过修改 `CONSENT_VERSION` 强制所有用户重新确认后再上传；旧数据仍可通过 `DELETE /data` 撤回。
- 单账号上传限制：≤ 50 账号、≤ 200 角色（总/单账号）、字段长度与数值范围见 §3.4。
- 同一用户同时只运行一个签到任务；手动签到已禁用，签到仅由每日 Cron 触发。
- 管理员权限由 `users.is_admin` 控制，只能通过 D1 SQL 授予（无自助提权接口）；`/api/v1/admin/*` 全部经 `requireAdmin` 校验。
- 封禁立即删除该用户全部会话并使其登录返回 `403 ACCOUNT_BANNED`；定时任务查询候选用户时排除 `banned_at IS NOT NULL`。管理员不能被封禁或删除，也不能删除自己。
- 新账号注册开关存于 `site_settings.registration_enabled`，读取异常时回退为开放；关闭后仅影响 `POST /auth/register`。
- 游戏数据在浏览器端直连森空岛拉取并缓存 5 分钟；Worker 不保存游戏数据缓存，仅在 `/game-data/*` 接口中下发会话凭据、刷新凭据，并按角色回写由浏览器解析出的头像 URL。
- Worker 不缓存任何图片：头像与游戏立绘均由浏览器直接向源站请求（`referrerPolicy="no-referrer"`），服务端只保存头像 URL 字符串。
- 删除账号（用户自助或管理员）都会清理 R2 前缀与全部关联 D1 记录。
- 用户头像：`PUT /me/avatar` 仅接受 JPEG/PNG/WebP 且 ≤ 1 MB，服务端启用 Turnstile 时强制校验（`action=avatar`）；`GET /users/{userId}/avatar` 为公开只读，URL 不可枚举之外不暴露其他信息。
- 抽卡记录：`PUT /gacha/roles/{roleKey}` 请求体上限 8 MB、记录各 ≤ 50,000 条；`/gacha/roles/{roleKey}/relay/*` 仅转发白名单端点与参数，且仅把 u8token 经 `X-Gacha-Token` 传给上游，Worker 不持久化任何上游响应。
