import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Checkbox, Form, Input, Typography } from 'antd';
import { CheckCircleOutlined, CloudServerOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { api, DEMO_MODE, RequestError } from '../../services/api';
import { AuthShell } from '../../components/AuthShell';

const LOCK_KEY = 'knoshop:login-failures';

export function LoginPage() {
  const navigate = useNavigate();
  const [failures, setFailures] = useState(Number(localStorage.getItem(LOCK_KEY) ?? 0));
  const [lockedUntil, setLockedUntil] = useState(Number(localStorage.getItem('knoshop:lock-until') ?? 0));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // 演示模式保留登录页作为快捷入口，不自动跳转。
    if (DEMO_MODE) return;
    api.me().then(() => navigate('/', { replace: true })).catch(() => undefined);
    api.setupStatus().then((status) => { if (!status.initialized) navigate('/setup', { replace: true }); }).catch(() => undefined);
  }, [navigate]);

  const remaining = Math.max(0, 5 - failures);
  const locked = lockedUntil > Date.now();

  return (
    <AuthShell
      brand="KNOSHOP · 执行体控制台"
      title="让每台机器，都按同一份契约部署"
      description="集中管理服务包、SSH 目标机与安装作业；解析、校验、执行全过程可追踪。"
      features={[
        { icon: <CloudServerOutlined />, text: '本机与远程目标机统一管理' },
        { icon: <ThunderboltOutlined />, text: '作业状态实时推送，日志在线查看' },
        { icon: <CheckCircleOutlined />, text: '脚本 sha256 校验，拒绝不可信产物' }
      ]}
      terminal={[
        '$ knoshop status',
        '  › catalog ........ connected',
        '  › local node ..... ready',
        '  › policy ......... verified'
      ]}
    >
      <Card className="auth-card" title="登录控制台">
        {DEMO_MODE ? (
          <Alert
            type="info"
            showIcon
            title="在线交互演示"
            description="无需账号与密码，直接进入演示控制台体验全部功能。所有数据均为模拟。"
            action={<Button type="primary" onClick={() => navigate('/', { replace: true })}>进入演示</Button>}
            style={{ marginBottom: 16 }}
          />
        ) : null}
        {locked ? (
          <Alert type="error" showIcon title={`账号已锁定，请 ${Math.ceil((lockedUntil - Date.now()) / 60000)} 分钟后再试`} />
        ) : (
          <Form
            layout="vertical"
            requiredMark={false}
            onFinish={async (values) => {
              setBusy(true);
              setError(undefined);
              try {
                await api.login({ username: values.username, password: values.password });
                localStorage.removeItem(LOCK_KEY);
                localStorage.removeItem('knoshop:lock-until');
                navigate('/', { replace: true });
              } catch (caught) {
                const next = failures + 1;
                setFailures(next);
                localStorage.setItem(LOCK_KEY, String(next));
                if (next >= 5) {
                  const until = Date.now() + 5 * 60_000;
                  setLockedUntil(until);
                  localStorage.setItem('knoshop:lock-until', String(until));
                }
                setError(caught instanceof RequestError ? caught.message : String(caught));
              } finally {
                setBusy(false);
              }
            }}
          >
            {error ? <Alert type="error" showIcon title={error} description={`剩余尝试次数：${remaining}`} style={{ marginBottom: 16 }} /> : null}
            <Form.Item name="username" label="账号" rules={[{ required: true }]}><Input size="large" autoComplete="username" placeholder="请输入管理员账号" /></Form.Item>
            <Form.Item name="password" label="密码" rules={[{ required: true }]}><Input.Password size="large" autoComplete="current-password" placeholder="请输入密码" /></Form.Item>
            <Form.Item name="remember" valuePropName="checked"><Checkbox>记住我</Checkbox></Form.Item>
            <Button type="primary" htmlType="submit" block size="large" loading={busy} disabled={locked}>登录控制台</Button>
            <Typography.Paragraph className="auth-card__hint">
              连续失败 5 次将锁定 5 分钟。首次使用请先完成初始化。
            </Typography.Paragraph>
          </Form>
        )}
      </Card>
    </AuthShell>
  );
}
