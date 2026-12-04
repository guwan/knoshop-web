import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, App as AntdApp, type ThemeConfig } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } }
});

const theme: ThemeConfig = {
  token: {
    colorPrimary: '#2563eb',
    colorInfo: '#2563eb',
    colorSuccess: '#12b76a',
    colorWarning: '#f79009',
    colorError: '#f04438',
    colorBgLayout: '#f5f7fb',
    colorText: '#101828',
    colorTextSecondary: '#667085',
    colorBorderSecondary: '#e7eaf0',
    borderRadius: 10,
    borderRadiusLG: 14,
    fontSize: 14,
    controlHeight: 38,
    wireframe: false
  },
  components: {
    Button: { controlHeight: 38, fontWeight: 500, primaryShadow: '0 6px 16px rgba(37, 99, 235, 0.22)' },
    Card: { headerFontSize: 16 },
    Table: { headerBg: '#f8fafc', headerColor: '#475467', rowHoverBg: '#f8fafc', cellPaddingBlock: 14 },
    Input: { activeShadow: '0 0 0 3px rgba(37, 99, 235, 0.10)' },
    Modal: { titleFontSize: 18 }
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider locale={zhCN} theme={theme}>
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  </StrictMode>
);
