import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ProLayout } from '@ant-design/pro-components';
import { Avatar, Button, Dropdown, message } from 'antd';
import {
  AppstoreOutlined,
  CloudUploadOutlined,
  ClusterOutlined,
  DashboardOutlined,
  LogoutOutlined,
  SettingOutlined,
  ToolOutlined,
  UnorderedListOutlined,
  UserOutlined
} from '@ant-design/icons';
import { api } from '../services/api';
import { ServerSwitcher } from '../components/ServerSwitcher';

const menuItems = [
  { path: '/', name: '工作台', icon: <DashboardOutlined /> },
  { path: '/marketplace', name: '服务包市场', icon: <AppstoreOutlined /> },
  { path: '/jobs', name: '作业中心', icon: <UnorderedListOutlined /> },
  { path: '/deploy', name: '应用部署', icon: <CloudUploadOutlined /> },
  { path: '/components', name: '组件管理', icon: <ToolOutlined /> },
  { path: '/servers', name: '服务器管理', icon: <ClusterOutlined /> },
  { path: '/settings', name: '系统设置', icon: <SettingOutlined /> }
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
                { key: 'profile', icon: <UserOutlined />, label: '账号与安全', onClick: () => navigate('/settings') },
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
