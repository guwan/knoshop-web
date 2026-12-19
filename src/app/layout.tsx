import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ProLayout } from '@ant-design/pro-components';
import { Avatar, Button, Dropdown, message } from 'antd';
import {
  CloudUploadOutlined,
  ClusterOutlined,
  DashboardOutlined,
  LogoutOutlined,
  SettingOutlined,
  UserOutlined
} from '@ant-design/icons';
import { api } from '../services/api';
import { ServerSwitcher } from '../components/ServerSwitcher';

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
      { path: '/system/security', name: '账号安全' }
    ]
  }
];

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [, contextHolder] = message.useMessage();

  return (
    <>
      <ProLayout
        title="knoshop"
        layout="mix"
        fixedHeader
        fixSiderbar
        logo={<img src="/favicon.svg" alt="knoshop" className="app-brand-logo" />}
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
              items: [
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
        footerRender={() => <div className="app-app-footer">knoshop 执行体控制台 · 自包含静态资源 · 本地优先</div>}
      >
        <div className="app-content-shell">
          <Outlet />
        </div>
      </ProLayout>
      {contextHolder}
    </>
  );
}
