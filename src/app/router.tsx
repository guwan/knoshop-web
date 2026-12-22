import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createBrowserRouter, createHashRouter, Navigate } from 'react-router-dom';
import { Spin } from 'antd';
import { api, DEMO_MODE } from '../services/api';
import { AppLayout } from './layout';
import { SetupPage } from '../pages/setup';
import { LoginPage } from '../pages/login';
import { DashboardPage } from '../pages/dashboard';

// 非首屏页面路由级懒加载（手册首屏预算 <600KB gzip）：xterm 等重组件随页面分包。
const MarketplacePage = lazy(() => import('../pages/marketplace').then((m) => ({ default: m.MarketplacePage })));
const JobsPage = lazy(() => import('../pages/jobs').then((m) => ({ default: m.JobsPage })));
const DeployPage = lazy(() => import('../pages/deploy').then((m) => ({ default: m.DeployPage })));
const ComponentsPage = lazy(() => import('../pages/components').then((m) => ({ default: m.ComponentsPage })));
const SystemServicePage = lazy(() => import('../pages/components/SystemServicePage').then((m) => ({ default: m.SystemServicePage })));
const ShellConfigPage = lazy(() => import('../pages/components/ShellConfigPage').then((m) => ({ default: m.ShellConfigPage })));
const ComponentConfigPage = lazy(() => import('../pages/components/ComponentConfigPage').then((m) => ({ default: m.ComponentConfigPage })));
const ServersPage = lazy(() => import('../pages/servers').then((m) => ({ default: m.ServersPage })));
const SslCertsPage = lazy(() => import('../pages/certs').then((m) => ({ default: m.SslCertsPage })));
const SystemRuntimePage = lazy(() => import('../pages/system/runtime').then((m) => ({ default: m.SystemRuntimePage })));
const SystemGitPage = lazy(() => import('../pages/system/git').then((m) => ({ default: m.SystemGitPage })));
const SystemMirrorsPage = lazy(() => import('../pages/system/mirrors').then((m) => ({ default: m.SystemMirrorsPage })));
const SystemSecurityPage = lazy(() => import('../pages/system/security').then((m) => ({ default: m.SystemSecurityPage })));
const SystemProxyPage = lazy(() => import('../pages/system/proxy').then((m) => ({ default: m.SystemProxyPage })));
const NotifyConfigPage = lazy(() => import('../pages/system/notify').then((m) => ({ default: m.NotifyConfigPage })));
const MonitorPage = lazy(() => import('../pages/system/monitor').then((m) => ({ default: m.MonitorPage })));
const HelpPage = lazy(() => import('../pages/help').then((m) => ({ default: m.HelpPage })));

function LazyFallback() {
  return <div style={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}><Spin size="large" /></div>;
}

function lazyElement(node: ReactNode) {
  return (
    <Suspense fallback={<LazyFallback />}>
      {node}
    </Suspense>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ok' | 'no'>('loading');
  useEffect(() => {
    api.me().then(() => setState('ok')).catch(() => setState('no'));
  }, []);
  if (state === 'loading') return <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}><Spin size="large" /></div>;
  if (state === 'no') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

// GitHub Pages 子路径部署使用 HashRouter，避免刷新深层路由 404。
const createRouter = DEMO_MODE ? createHashRouter : createBrowserRouter;

export const router = createRouter([
  { path: '/setup', element: <SetupPage /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/help', element: lazyElement(<HelpPage />) },
  {
    path: '/',
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'marketplace', element: lazyElement(<MarketplacePage />) },
      { path: 'jobs', element: lazyElement(<JobsPage />) },
      { path: 'deploy', element: lazyElement(<DeployPage />) },
      { path: 'components', element: <Navigate to="/components/runtime" replace /> },
      { path: 'components/runtime', element: lazyElement(<ComponentsPage category="runtime" />) },
      { path: 'components/service', element: lazyElement(<SystemServicePage />) },
      { path: 'components/shell', element: lazyElement(<ShellConfigPage />) },
      { path: 'components/:key/config', element: lazyElement(<ComponentConfigPage />) },
      { path: 'servers', element: lazyElement(<ServersPage />) },
      { path: 'certs', element: lazyElement(<SslCertsPage />) },
      { path: 'system/runtime', element: lazyElement(<SystemRuntimePage />) },
      { path: 'system/git', element: lazyElement(<SystemGitPage />) },
      { path: 'system/mirrors', element: lazyElement(<SystemMirrorsPage />) },
      { path: 'system/security', element: lazyElement(<SystemSecurityPage />) },
      { path: 'system/proxy', element: lazyElement(<SystemProxyPage />) },
      { path: 'system/notify', element: lazyElement(<NotifyConfigPage />) },
      { path: 'system/monitor', element: lazyElement(<MonitorPage />) },
      // 旧入口兼容：/settings 重定向到系统-运行配置
      { path: 'settings', element: <Navigate to="/system/runtime" replace /> }
    ]
  }
]);
