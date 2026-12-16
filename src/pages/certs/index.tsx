import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import {
  SafetyCertificateOutlined,
  ReloadOutlined,
  SyncOutlined
} from '@ant-design/icons';
import type { JobInfo, SslCa, SslCertInfo } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { ServerSwitcher } from '../../components/ServerSwitcher';

const caLabels: Record<SslCa, string> = {
  letsencrypt: "Let's Encrypt",
  zerossl: 'ZeroSSL'
};

function expiryInfo(expiresAt?: string): { text: string; days: number | null; color: string } {
  if (!expiresAt) return { text: '未检测', days: null, color: 'default' };
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) {
    // openssl 原文（非 RFC3339）直接展示
    return { text: expiresAt, days: null, color: 'blue' };
  }
  const days = Math.floor((parsed.getTime() - Date.now()) / 86400000);
  if (days < 0) return { text: `已过期 ${-days} 天`, days, color: 'error' };
  if (days <= 30) return { text: `${days} 天后到期`, days, color: 'warning' };
  return { text: `${days} 天后到期`, days, color: 'success' };
}

export function SslCertsPage() {
  const { message, modal } = App.useApp();
  const serverId = currentServerId();
  const [certs, setCerts] = useState<SslCertInfo[]>([]);
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [nginxTarget, setNginxTarget] = useState<SslCertInfo>();
  const [nginxForm] = Form.useForm();
  const [jobId, setJobId] = useState<string>();
  const [jobOpen, setJobOpen] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.sslCerts(serverId)
      .then(setCerts)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))))
      .finally(() => setLoading(false));
  }, [serverId]);

  useEffect(() => { load(); }, [load]);

  const trackJob = (job: JobInfo, note: string) => {
    setJobId(job.id);
    setJobOpen(true);
    message.success(note);
    window.setTimeout(load, 3000);
  };

  const openIssue = () => {
    form.resetFields();
    form.setFieldsValue({ ca: 'letsencrypt', appPort: 0, autoRenew: true, email: '' });
    setIssueOpen(true);
  };

  const submitIssue = async () => {
    try {
      const values = await form.validateFields();
      const job = await api.createSslCert({
        serverId,
        domain: values.domain.trim().toLowerCase(),
        ca: values.ca,
        email: (values.email ?? '').trim(),
        eabKid: values.ca === 'zerossl' ? (values.eabKid ?? '') : '',
        eabHmacKey: values.ca === 'zerossl' ? (values.eabHmacKey ?? '') : '',
        appPort: values.appPort ?? 0,
        autoRenew: values.autoRenew ?? true
      });
      setIssueOpen(false);
      trackJob(job, '签发作业已下发，签发通常需要 1-3 分钟');
    } catch (caught) {
      if (caught instanceof Error && caught.message) message.error(caught.message);
      else if (caught && typeof caught === 'object' && 'errorFields' in caught) return; // 表单校验错误
      else message.error(String(caught));
    }
  };

  const runAction = async (cert: SslCertInfo, action: 'renew' | 'detect', note: string) => {
    try {
      const job = await api.sslCertAction(cert.id, action);
      trackJob(job, note);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const openNginxConfig = (cert: SslCertInfo) => {
    setNginxTarget(cert);
  };

  const submitNginxConfig = async () => {
    if (!nginxTarget) return;
    const port = Number(nginxForm.getFieldValue('appPort') ?? 0);
    try {
      const job = await api.sslCertAction(nginxTarget.id, 'nginx-config', { appPort: port });
      setNginxTarget(undefined);
      trackJob(job, 'nginx 配置作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const toggleAutoRenew = async (cert: SslCertInfo, checked: boolean) => {
    try {
      await api.patchSslCert(cert.id, { autoRenew: checked });
      message.success(checked ? '已开启自动续期' : '已关闭自动续期');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const removeCert = async (cert: SslCertInfo) => {
    try {
      await api.deleteSslCert(cert.id);
      message.success('证书记录已删除（服务器上的证书文件与 acme.sh 续期任务保留）');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <PageContainer
      header={{
        title: 'SSL 证书',
        extra: [
          <ServerSwitcher key="switcher" compact />,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load}>刷新</Button>,
          <Button key="issue" type="primary" icon={<SafetyCertificateOutlined />} onClick={openIssue}>签发证书</Button>
        ]
      }}
      subTitle={`当前节点 ${serverId === 'local' ? '本机' : serverId.slice(0, 8)} · Let's Encrypt / ZeroSSL`}
      content="基于 acme.sh 签发与续期证书，安装到 /etc/nginx/ssl/<域名>/ 并自动重载 nginx；距到期 ≤30 天时自动续期。"
    >
      <AppError error={error} onRetry={load} />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="自动续期说明"
        description="acme.sh 安装后自带 cron 每日检查；执行体另设 6 小时一轮的到期巡检，距到期 ≤30 天自动下发续期作业。ZeroSSL 需要在签发时提供 EAB kid / hmac key。"
      />
      <Table<SslCertInfo>
        rowKey="id"
        loading={loading}
        dataSource={certs}
        locale={{ emptyText: '暂无证书，点击右上角"签发证书"开始' }}
        columns={[
          { title: '域名', dataIndex: 'domain', key: 'domain', render: (domain: string) => (
            <Space orientation="vertical" size={0}>
              <Typography.Text strong>{domain}</Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{certs.find((c) => c.domain === domain)?.certPath ?? ''}</Typography.Text>
            </Space>
          ) },
          { title: 'CA', dataIndex: 'ca', key: 'ca', width: 120, render: (ca: SslCa) => <Tag color="blue">{caLabels[ca] ?? ca}</Tag> },
          { title: '到期', dataIndex: 'expiresAt', key: 'expiresAt', width: 180, render: (_: unknown, row) => {
            const info = expiryInfo(row.expiresAt);
            return <Tag color={info.color}>{info.text}</Tag>;
          } },
          { title: '签发者', dataIndex: 'issuer', key: 'issuer', width: 200, ellipsis: true, render: (issuer?: string) => issuer ?? '—' },
          { title: '自动续期', dataIndex: 'autoRenew', key: 'autoRenew', width: 100, render: (checked: boolean, row) => (
            <Switch size="small" checked={checked} onChange={(value) => toggleAutoRenew(row, value)} />
          ) },
          { title: '操作', key: 'actions', width: 300, render: (_: unknown, row) => (
            <Space size={4} wrap>
              <Button size="small" icon={<SyncOutlined />} onClick={() => runAction(row, 'detect', '检测作业已下发')}>检测</Button>
              <Popconfirm title="强制续期该证书？" onConfirm={() => runAction(row, 'renew', '续期作业已下发')}>
                <Button size="small">续期</Button>
              </Popconfirm>
              <Button size="small" onClick={() => openNginxConfig(row)}>配置 Nginx</Button>
              <Popconfirm title="仅删除证书记录，服务器上的文件保留。确认删除？" onConfirm={() => removeCert(row)}>
                <Button size="small" danger>删除</Button>
              </Popconfirm>
            </Space>
          ) }
        ]}
      />

      <Modal
        title="签发 SSL 证书"
        open={issueOpen}
        onOk={submitIssue}
        onCancel={() => setIssueOpen(false)}
        okText="开始签发"
        width={520}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="ca" label="证书颁发机构" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'letsencrypt', label: "Let's Encrypt（免费，无需注册凭据）" },
                { value: 'zerossl', label: 'ZeroSSL（需要 EAB kid / hmac key）' }
              ]}
            />
          </Form.Item>
          <Form.Item
            name="domain"
            label="域名"
            rules={[
              { required: true, message: '请输入域名' },
              { pattern: /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/, message: '域名格式不合法' }
            ]}
            extra="域名需已解析到该服务器（80/443 可达）"
          >
            <Input placeholder="example.com" />
          </Form.Item>
          <Form.Item name="email" label="联系邮箱" rules={[{ type: 'email', message: '邮箱格式不合法' }]} extra="CA 到期提醒与账号恢复用">
            <Input placeholder="admin@example.com" />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.ca !== cur.ca}>
            {({ getFieldValue }) =>
              getFieldValue('ca') === 'zerossl' ? (
                <>
                  <Form.Item name="eabKid" label="ZeroSSL EAB Kid" rules={[{ required: true, message: 'ZeroSSL 需要 EAB Kid' }]}>
                    <Input placeholder="在 ZeroSSL 控制台生成 ACME EAB 后粘贴" />
                  </Form.Item>
                  <Form.Item name="eabHmacKey" label="ZeroSSL EAB HMAC Key" rules={[{ required: true, message: 'ZeroSSL 需要 EAB HMAC Key' }]}>
                    <Input.Password placeholder="EAB HMAC Key" />
                  </Form.Item>
                </>
              ) : null
            }
          </Form.Item>
          <Form.Item name="appPort" label="nginx 反代后端端口" extra="0 = 仅生成 80→443 跳转；填写后 443 反代到该端口">
            <InputNumber min={0} max={65535} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="autoRenew" label="自动续期" valuePropName="checked" extra="距到期 ≤30 天时自动下发续期作业">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`配置 Nginx：${nginxTarget?.domain ?? ''}`}
        open={!!nginxTarget}
        onCancel={() => setNginxTarget(undefined)}
        onOk={submitNginxConfig}
        okText="下发配置作业"
        width={480}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="将覆盖 /etc/nginx/conf.d/knoshop-ssl-<域名>.conf"
          description="写入 80→443 跳转与 443 SSL 配置（证书取自已安装路径），nginx -t 校验后重载。已有同名配置会被覆盖。"
        />
        <Form form={nginxForm} layout="vertical" initialValues={{ appPort: nginxTarget?.appPort ?? 0 }}>
          <Form.Item name="appPort" label="反代后端端口" extra="0 = 仅 80→443 跳转，不含反代规则">
            <InputNumber min={0} max={65535} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <JobLogDrawer jobId={jobId} open={jobOpen} onClose={() => setJobOpen(false)} />
    </PageContainer>
  );
}
