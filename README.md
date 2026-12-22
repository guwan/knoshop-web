# knoshop-web

[![deploy-demo](https://github.com/guwan/knoshop-web/actions/workflows/deploy-demo.yml/badge.svg)](https://github.com/guwan/knoshop-web/actions/workflows/deploy-demo.yml) [![ci](https://github.com/guwan/knoshop-web/actions/workflows/ci.yml/badge.svg)](https://github.com/guwan/knoshop-web/actions/workflows/ci.yml)

knoshop 执行体的 Web 控制台（四个仓库之一），Vite 7 + React 19 + antd 6 + ProComponents。本仓库的 Demo 构建也是整个 knoshop 项目的官网。

> **官网 · 在线体验**：<https://guwan.github.io/knoshop-web/>

页面：首次引导 `/setup`、登录 `/login`、仪表盘、服务包市场、作业中心（SSE 实时日志）、服务器管理、组件管理、应用部署、SSL 证书、系统配置（运行配置 / Git / 网络代理 / 镜像源 / 通知配置 / 监控告警 / 账号安全）。

本仓库同时提供两种运行模式：

| 模式 | 数据源 | 构建命令 | 部署位置 |
| --- | --- | --- | --- |
| 生产模式 | 真实 knoshop 执行体 HTTP API | `pnpm build` | 执行体 `assets/web/` |
| Demo 模式 | 纯前端 Mock API | `pnpm build:demo` | GitHub Pages |

## 官网与在线交互演示

官网地址：<https://guwan.github.io/knoshop-web/>

Demo 模式复用**同一套页面**，只是把数据层换成内存 Mock。用户打开网页即可操作，无需安装、无需登录、不产生服务器成本；页面中的横幅明确标注演示状态并提供一键重置。

### 本地启动

```bash
pnpm install
pnpm dev:demo     # http://localhost:5173，全部数据来自 Mock
```

普通开发模式仍然是 `pnpm dev`（`/api` 代理到 `http://localhost:8899`）。

### 构建

```bash
pnpm typecheck
pnpm test
pnpm build        # 生产构建，base=/
pnpm build:demo   # Demo 构建，base=/knoshop-web/，VITE_DEMO_MODE=true
```

生产构建产物为自包含静态文件，复制到执行体的 `assets/web/` 即可随二进制分发：

```bash
cp -r dist/* ../knoshop/assets/web/
```

## Mock API 架构

页面始终只 import `src/services/api.ts`，不写任何 `if (demoMode)` 分支：

```
src/services/
├── api.ts          # 统一 Adapter：按 VITE_DEMO_MODE 选择数据源 + resetDemoState
├── shared.ts       # DEMO_MODE / RequestError / 目标机上下文（两侧共用）
├── realApi.ts      # 真实 HTTP 实现（fetch + CSRF + EventSource）
└── mock/
    ├── index.ts    # Mock API 全部端点 + 模拟 SSE，签名与 realApi 一致
    ├── store.ts    # 内存状态 + localStorage 持久化 + 作业引擎 + 事件总线
    └── seed.ts     # 互相关联的初始数据集
```

`api.ts` 中 `export const api: Api = DEMO_MODE ? createMockApi() : realApi`。Vite 在构建期折叠该常量，生产产物不包含 Mock 数据与作业引擎代码。

Mock 返回值严格遵循 `src/types.ts`（由 `../knoshop/contracts/ts/index.ts` 派生的共享契约）；`Api = typeof realApi` 在编译期强制两侧签名一致。

### 模拟交互

作业引擎按「排队 → 执行中（步骤 + 日志逐步输出）→ 成功/失败」推进，并通过事件总线驱动 `streamJobLogs`，因此页面中的日志抽屉、进度、状态标签、作业中心记录都是真实变化，而非静态文案。作业完成后会回写组件状态、服务运行状态、概况统计与配置历史。

- 安装 Nginx / Node / JDK 等服务包：创建作业 → 日志流 → 组件状态变为已安装 → 仪表盘统计同步变化。
- 组件安装、卸载、启停、版本切换、防火墙规则、Shell 选择、配置渲染与回滚均有状态回写。
- 应用部署、启动、停止、重启模拟 Git 拉取 / 依赖 / 构建 / 发布的完整步骤。
- 预设失败场景：`mysql`、`mariadb` 安装失败；`test-01` 为离线节点，并预置服务器离线与 SSL 临期告警。
- 「通知配置」页支持 Webhook 多格式、SMTP 邮件、钉钉加签与短信（Twilio / 自定义网关）的保存与测试；「监控告警」页支持巡检规则调整、当前告警 / 历史记录查看及手动检查。Demo 中密钥只以「是否已配置」标记回显，不保存也不展示明文。
- 状态保存在 `localStorage`（键 `knoshop:demo-state`），刷新后保留；顶部横幅与用户菜单均可一键重置。不保存任何真实密码、SSH 私钥或 Token。
- 运行中作业在刷新后从**中断的步骤**继续：逐条回放剩余日志、推进步骤状态，并依据持久化的作业参数回写组件/应用状态，而不是直接跳到终态。

### 初始数据

- 4 台服务器（本机 / production-01 / staging-01 / 离线 test-01），多种发行版与 SSH 认证方式。
- 18 个内置服务包 + 1 个自定义包，含一个「版本不可用」包用于演示筛选。
- 3 个应用（Java 后端 / Node 前端 / Node 服务）、2 张 SSL 证书、1 条 Git 凭据。
- 6 条历史作业（成功 / 失败 / 运行中），运行时长约 12 小时，60 个资源趋势采样点。

### Demo UI

- 顶部常驻橙色横幅，明确标注「DEMO 演示模式」并提供重置入口。
- Demo 构建使用 `HashRouter`（如 `/#/dashboard`），适配 GitHub Pages 子路径，刷新深层路由不会 404。
- 登录页提供「进入演示」快捷按钮；用户菜单中的「退出登录」替换为「重置演示数据」。

## GitHub Pages 部署

`.github/workflows/deploy-demo.yml` 在 push 到 `main` 时自动执行：

1. `pnpm install --frozen-lockfile`
2. `pnpm test`
3. `pnpm build:demo`（注入 `VITE_DEMO_MODE=true`，Vite base 设为 `/knoshop-web/`）
4. 上传 `dist/` 并通过 `actions/deploy-pages@v4` 发布

无需配置 GitHub Secrets。`configure-pages` 的 `enablement` 选项需要 PAT，因此首次使用需手动开启一次：仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**。之后每次 push 到 `main` 自动更新站点。

本地预览线上构建（需先执行 `pnpm build:demo`）：

```bash
pnpm preview --mode demo --port 4173   # http://localhost:4173/knoshop-web/
```

> 注意：`pnpm preview` 必须带 `--mode demo`，否则 Vite 使用生产 base `/`，Demo 资源路径会 404。

## 与共享契约

`src/types.ts` 由 knoshop 仓库的 `contracts/ts/index.ts` 派生（内联副本）。契约变更视为破坏性变更，需同步更新本文件以及 Mock 实现。

## License

Apache-2.0
