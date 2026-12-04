# knoshop-web

knoshop 执行体的 Web 控制台（四个仓库之一），Vite 7 + React 19 + antd 6 + ProComponents。

页面：首次引导 `/setup`、登录 `/login`、仪表盘、服务包市场、作业中心（SSE 实时日志）、服务器管理、设置。

## 开发

```bash
pnpm install
pnpm dev          # http://localhost:5173，/api 代理到 http://localhost:8899
```

## 构建

```bash
pnpm build        # tsc --noEmit && vite build → dist/
```

产物为自包含静态文件（无运行时外部 CDN），复制到 knoshop 执行体的 `assets/web/` 即可随二进制分发：

```bash
cp -r dist/* ../knoshop/assets/web/
```

## 与共享契约

`src/types.ts` 由 knoshop 仓库的 `contracts/ts/index.ts` 派生（内联副本）。契约变更视为破坏性变更，需同步更新本文件。

## License

Apache-2.0
