import { App, Alert, Button, Card, Form, Input, Tag } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { api } from '../../services/api';
import { passwordIssues } from '../../utils/password';

export function SystemSecurityPage() {
  const { message } = App.useApp();

  return (
    <PageContainer
      header={{ title: '账号安全' }}
      content="管理员密码与会话安全"
    >
      <Card title="修改密码" extra={<Tag color="orange">立即生效</Tag>}>
        <Alert
          type="info"
          showIcon
          title="密码至少 8 位，需包含大写、小写、数字、符号中的至少三类。"
          style={{ marginBottom: 20 }}
        />
        <Form
          layout="vertical"
          requiredMark={false}
          onFinish={async (values) => {
            try {
              await api.changePassword(values.currentPassword, values.newPassword);
              message.success('密码已修改，所有会话已失效，请重新登录');
              window.location.href = '/login';
            } catch (caught) {
              message.error(caught instanceof Error ? caught.message : String(caught));
            }
          }}
        >
          <Form.Item name="currentPassword" label="当前密码" rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item name="newPassword" label="新密码" rules={[
            { required: true, message: '请输入新密码' },
            { validator: (_rule, value) => passwordIssues(value ?? '').length === 0
              ? Promise.resolve()
              : Promise.reject(new Error(`密码不满足要求：${passwordIssues(value ?? '').join('；')}`)) }
          ]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button danger htmlType="submit">修改密码</Button>
        </Form>
      </Card>
    </PageContainer>
  );
}
