import { Alert, App, Button, Popconfirm, Space, Tag, Typography } from 'antd';
import { resetDemoState } from '../services/api';

/** 常驻提示：明确告知 User 当前所有数据与操作都是模拟的。 */
export function DemoBanner() {
  const { message } = App.useApp();

  const reset = () => {
    resetDemoState();
    message.success('演示数据已恢复初始状态');
    window.setTimeout(() => window.location.reload(), 400);
  };

  return (
    <div className="demo-banner">
      <Alert
        banner
        showIcon
        type="warning"
        message={
          <Space wrap size={8}>
            <Tag color="orange" className="demo-banner__tag">DEMO 演示模式</Tag>
            <Typography.Text strong>在线交互演示 · 所有服务器、作业与部署记录均为模拟数据</Typography.Text>
          </Space>
        }
        description="无需安装、无需登录、不会操作真实服务器，也不会保存任何 SSH 凭据。修改保存在浏览器本地，刷新后仍然保留。"
        action={
          <Popconfirm
            title="恢复初始演示数据？"
            description="你在演示中新增或修改的数据将被清除。"
            okText="确认重置"
            cancelText="取消"
            onConfirm={reset}
          >
            <Button size="small">重置演示数据</Button>
          </Popconfirm>
        }
      />
    </div>
  );
}
