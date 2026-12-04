import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Form, Input, Progress, Typography } from 'antd';
import { ApiOutlined, SafetyCertificateOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { api } from '../../services/api';
import { passwordIssues, passwordStrength } from '../../utils/password';
import { AuthShell } from '../../components/AuthShell';

export function SetupPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.setupStatus().then((status) => { if (status.initialized) navigate('/', { replace: true }); }).catch(() => undefined);
  }, [navigate]);

  return (
    <AuthShell
      brand="KNOSHOP · 首次初始化"
      title="三步接入，开始统一管理"
      description="创建管理员账号后即可使用本地控制台。此页面仅在首次启动时出现。"
      features={[
        { icon: <ThunderboltOutlined />, text: '创建管理员凭据' },
        { icon: <ApiOutlined />, text: '连接版本知识中台' },
        { icon: <SafetyCertificateOutlined />, text: '开始分发服务包' }
      ]}
      terminal={[
        '$ knoshop init --wizard',
        '  › checking port ....... ok',
        '  › loading catalog .... ready',
        '  › awaiting admin ...'
      ]}
    >
      <Card className="auth-card" title="创建管理员">
        <Typography.Paragraph type="secondary">
          密码至少 8 位，且需包含大写、小写、数字、符号中的至少三类。
        </Typography.Paragraph>
        <Form
          layout="vertical"
          requiredMark={false}
          onFinish={async (values) => {
            setBusy(true);
            setError(undefined);
            try {
              await api.init({ username: values.username, password: values.password, token: values.token });
              navigate('/', { replace: true });
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : String(caught));
            } finally {
              setBusy(false);
            }
          }}
        >
          {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
          <Form.Item name="username" label="用户名" rules={[{ required: true, min: 3, max: 64 }]}>
            <Input size="large" autoComplete="username" placeholder="至少 3 个字符" />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[
            { required: true, message: '请输入密码' },
            { validator: (_rule, value) => passwordIssues(value ?? '').length === 0 ? Promise.resolve() : Promise.reject(new Error(`密码不满足要求：${passwordIssues(value ?? '').join('；')}`)) }
          ]}>
            <Input.Password size="large" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="设置一个强密码" />
          </Form.Item>
          <Progress percent={passwordStrength(password)} showInfo={false} strokeColor={passwordStrength(password) < 60 ? '#ef4444' : '#12b76a'} />
          <Form.Item name="confirm" label="确认密码" dependencies={['password']} rules={[
            { required: true, message: '请再次输入密码' },
            ({ getFieldValue }) => ({ validator: (_rule, value) => value === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('两次密码不一致')) })
          ]}>
            <Input.Password size="large" autoComplete="new-password" placeholder="再次输入密码" />
          </Form.Item>
          <Form.Item name="token" label="初始化令牌（可选）">
            <Input placeholder="安装脚本已生成时填写" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={busy}>创建管理员并进入控制台</Button>
        </Form>
      </Card>
    </AuthShell>
  );
}
