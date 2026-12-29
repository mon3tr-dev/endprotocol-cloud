# AGENTS.md

Guidance for AI agents working in this repository.

**Project**: EndProtocol Cloud — 云端托管服务（账号/角色数据托管、定时签到、抽卡记录同步、头像）与管理员 Dashboard。
**Stack**: Hono + Cloudflare Workers（`src/`，D1 `DB` + R2 存储 + Cron），React 19 + HeroUI + ECharts 的 `dashboard/` 子项目（Vite），vitest 单元测试。

---

## 1. 结构速览

| 目录/文件 | 内容 |
|-----------|------|
| `src/index.ts` | 路由注册入口；`src/gacha.ts` / `src/avatar.ts` / `src/profile.ts` / `src/skland.ts` 等为各领域路由 |
| `src/db.ts` / `migrations/*.sql` | D1 schema；新增表/列一律加迁移文件（编号顺延） |
| `openapi.yaml` / `API.md` | 对外 API 契约文档，**改路由必须同步更新** |
| `dashboard/` | 管理面板（独立 package，`npm --prefix dashboard`） |
| `test/` | vitest（57 用例），改 Worker 逻辑必须跑通 |

## 2. 验证命令

```bash
npm run typecheck   # tsc --noEmit（Worker + dashboard）
npm test            # vitest run
npm run build       # dashboard 构建 + wrangler --dry-run
```

部署（`npm run deploy`、`db:migrate:remote`）与对线上 D1/R2 的任何写操作，仅在用户当前明确要求时执行。

## 3. 跨仓库契约

- 抽卡记录 `seqId` 语义、冲突判定（`compare_and_merge` 的 `existing`/`incoming`/`merged`/`remote`）与桌面客户端 `src-tauri/src/services/cloud_gacha.rs` 保持一致；改任一侧都要核对另一侧。
- 客户端仅经带 `X-EndProtocol-Client: endprotocol` 头的路径上传数据；网页控制台不提供上传入口的约束不要打破。

## 4. 禁忌

- 不读取/修改：`node_modules/`、`dist/`、`wrangler-dry-run/`、`.wrangler/`。
- `wrangler.jsonc` 含线上资源绑定；示例配置写 `wrangler.example.jsonc`，真实密钥/账号绝不入库。

## 5. Git 约定（全 EndProtocol 仓库通用）

- 提交规范沿袭主仓库 `F:/endprotocol/AGENTS.md` §9：Conventional Commits，`type(scope): 小写祈使句摘要，无句号`。
- **改好并验证后即提交**（代码 + 相应文档更新在一个提交内）；**默认不推送远端**，`git push`/PR/tag 只在用户当前会话明确要求时执行。
