import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ProLayout } from '@ant-design/pro-components';
import { Avatar, Button, Dropdown, message } from 'antd';
import {
  CloudUploadOutlined,
  ClusterOutlined,
  DashboardOutlined,
  LogoutOutlined,
  ReloadOutlined,
  SettingOutlined,
  UserOutlined
} from '@ant-design/icons';
import { api, DEMO_MODE, resetDemoState } from '../services/api';
import { ServerSwitcher } from '../components/ServerSwitcher';
import { DemoBanner } from '../components/DemoBanner';

const menuItems = [
  { path: '/', name: '工作台', icon: <DashboardOutlined /> },
  {
    path: '/delivery',
    name: '交付中心',
    icon: <CloudUploadOutlined />,
    routes: [
      { path: '/marketplace', name: '服务包市场' },
      { path: '/deploy', name: '应用部署' },
      { path: '/jobs', name: '作业中心' }
    ]
  },
  {
    path: '/ops',
    name: '运维中心',
    icon: <ClusterOutlined />,
    routes: [
      { path: '/components/runtime', name: '运行时组件' },
      { path: '/components/service', name: '系统服务' },
      { path: '/components/shell', name: 'Shell 配置' },
      { path: '/servers', name: '服务器管理' },
      { path: '/certs', name: 'SSL 证书' }
    ]
  },
  {
    path: '/system',
    name: '系统',
    icon: <SettingOutlined />,
    routes: [
      { path: '/system/runtime', name: '运行配置' },
      { path: '/system/git', name: 'Git 配置' },
      { path: '/system/proxy', name: '网络代理' },
      { path: '/system/mirrors', name: '镜像源' },
      { path: '/system/notify', name: '通知配置' },
      { path: '/system/monitor', name: '监控告警' },
      { path: '/system/security', name: '账号安全' }
    ]
  }
];

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [version, setVersion] = useState<string>();
  const [, contextHolder] = message.useMessage();

  useEffect(() => {
    api.systemInfo().then((info) => setVersion(info.knoshopVersion)).catch(() => undefined);
  }, []);

  return (
    <>
      <ProLayout
        title="knoshop"
        layout="mix"
        fixedHeader
        fixSiderbar
        logo={<img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="knoshop" className="app-brand-logo" />}
        location={{ pathname: location.pathname }}
        collapsed={collapsed}
        onCollapse={setCollapsed}
        route={{ path: '/', routes: menuItems }}
        menuItemRender={(item, dom) => <Link to={item.path ?? '/'}>{dom}</Link>}
        actionsRender={() => [
          <ServerSwitcher key="switcher" compact />,
          <Dropdown
            key="user"
            trigger={['click']}
            menu={{
              items: DEMO_MODE
                ? [
                    { key: 'profile', icon: <UserOutlined />, label: '演示账号（无需登录）', onClick: () => navigate('/system/security') },
                    { type: 'divider' },
                    {
                      key: 'reset',
                      icon: <ReloadOutlined />,
                      label: '重置演示数据',
                      onClick: () => { resetDemoState(); window.location.reload(); }
                    }
                  ]
                : [
                    { key: 'profile', icon: <UserOutlined />, label: '账号与安全', onClick: () => navigate('/system/security') },
                    { type: 'divider' },
                    {
                      key: 'logout',
                      icon: <LogoutOutlined />,
                      label: '退出登录',
                      danger: true,
                      onClick: () => api.logout().finally(() => navigate('/login'))
                    }
                  ]
            }}
          >
            <Button type="text" className="app-user-chip">
              <Avatar size={26} icon={<UserOutlined />} />
              管理员
            </Button>
          </Dropdown>
        ]}
        footerRender={() => (
          <div className="app-app-footer">
            {DEMO_MODE
              ? 'knoshop 在线交互演示 · 所有操作均为模拟 · 静态托管，无后端服务'
              : `knoshop 执行体控制台${version ? ` · v${version}` : ''} · 自包含静态资源 · 本地优先`}
          </div>
        )}
      >
        <div className="app-content-shell">
          {DEMO_MODE ? <DemoBanner /> : null}
          <Outlet />
        </div>
      </ProLayout>
      {contextHolder}
    </>
  );
}
