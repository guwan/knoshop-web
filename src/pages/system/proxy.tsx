import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, Descriptions, Input, InputNumber, Space, Spin, Table, Tag, Typography } from 'antd';
import { ApiOutlined, PoweroffOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ProxyModuleStatus, ProxyStatus } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';

const moduleColumns: ColumnsType<ProxyModuleStatus> = [
  { title: '模块', dataIndex: 'label', key: 'label', width: 180 },
  {
    title: '状态',
    dataIndex: 'configured',
    key: 'configured',
    width: 110,
    render: (configured: boolean) =>
      configured ? <Tag color="success">已配置</Tag> : <Tag>未配置</Tag>
  },
  { title: '详情', dataIndex: 'detail', key: 'detail', ellipsis: true }
];

export function SystemProxyPage() {
  const { message, modal } = App.useApp();
  const [status, setStatus] = useState<ProxyStatus>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState<number | null>(10808);
  const [busy, setBusy] = useState<'on' | 'off' | 'check' | null>(null);
  const [jobId, setJobId] = useState<string>();
  const [logOpen, setLogOpen] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string>();

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.proxyStatus()
      .then((s) => {
        setStatus(s);
        if (s.host) setHost(s.host);
        if (s.port) setPort(Number(s.port) || 10808);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const toggle = (action: 'on' | 'off') => {
    const target = host.trim();
    if (action === 'on') {
      if (!target) {
        message.error('请先填写代理服务器地址');
        return;
      }
      if (!port || port < 1 || port > 65535) {
        message.error('端口必须是 1-65535');
        return;
      }
    }
    modal.confirm({
      title: action === 'on' ? '开启系统代理？' : '关闭系统代理？',
      content:
        action === 'on'
          ? `将把本机环境变量/apt/git/pip/npm/docker 等代理指向 ${target}:${port}；系统级模块需要 knoshop 进程具备 root 或免密 sudo 权限。`
          : '将按最近一次开启的记录还原各模块配置（无记录时仅做兜底清理）。',
      okText: action === 'on' ? '开启' : '关闭',
      okButtonProps: { danger: action === 'off' },
      onOk: async () => {
        setBusy(action);
        try {
          const job = await api.proxyToggle({
            serverId: 'local',
            action,
            host: target,
            port: port ?? 0
          });
          setJobId(job.id);
          setLogOpen(true);
        } catch (caught) {
          message.error(caught instanceof Error ? caught.message : String(caught));
        } finally {
          setBusy(null);
        }
      }
    });
  };

  const check = async () => {
    const target = host.trim();
    if (!target) {
      message.error('请先填写代理服务器地址');
      return;
    }
    setBusy('check');
    try {
      const result = await api.proxyCheck({ host: target, port: port ?? 0 });
      setCheckMsg(
        result.ok
          ? `代理可用：${result.proxyUrl} → HTTP ${result.code}`
          : `代理不通：${result.error ?? `HTTP ${result.code}`}`
      );
    } catch (caught) {
      setCheckMsg(`检查失败：${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return <AppError error={error} onRetry={load} />;
  }

  return (
    <Spin spinning={loading}>
      <Card
        title="网络代理"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
            <Button
              icon={<ApiOutlined />}
              loading={busy === 'check'}
              onClick={check}
            >
              测试连通性
            </Button>
            <Button
              danger
              icon={<PoweroffOutlined />}
              loading={busy === 'off'}
              onClick={() => toggle('off')}
            >
              关闭代理
            </Button>
            <Button
              type="primary"
              loading={busy === 'on'}
              onClick={() => toggle('on')}
            >
              开启代理
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {status && (
            <Descriptions
              size="small"
              column={3}
              items={[
                {
                  key: 'state',
                  label: '当前状态',
                  children: status.envOn ? (
                    <Tag color="processing">已开启</Tag>
                  ) : (
                    <Tag>未开启</Tag>
                  )
                },
                {
                  key: 'proxy',
                  label: '生效代理',
                  children: status.envOn
                    ? status.httpProxy || '-'
                    : status.httpProxy && status.httpProxy !== '未初始化'
                      ? `${status.httpProxy}（已关闭）`
                      : '-'
                },
                {
                  key: 'applied',
                  label: '已启用模块',
                  children: status.applied || '无'
                }
              ]}
            />
          )}

          <Space wrap>
            <Typography.Text>代理服务器：</Typography.Text>
            <Input
              style={{ width: 240 }}
              placeholder="如 192.16.17.122"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              allowClear
            />
            <InputNumber
              style={{ width: 130 }}
              min={1}
              max={65535}
              value={port}
              onChange={(v) => setPort(v)}
              placeholder="端口"
            />
            <Typography.Text type="secondary">
              v2rayN 混合端口同时支持 HTTP 与 SOCKS5（默认 10808）
            </Typography.Text>
          </Space>

          {checkMsg && (
            <Alert
              type={checkMsg.startsWith('代理可用') ? 'success' : 'warning'}
              showIcon
              message={checkMsg}
            />
          )}

          <Alert
            type="info"
            showIcon
            message="生效范围说明"
            description={
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                <li>仅支持本机（knoshop 面板所在服务器）；远端服务器暂不支持。</li>
                <li>
                  开启/关闭对「新开的终端、apt、git、pip、npm」等即刻生效；已运行的进程（包括
                  knoshop 面板自身）需要重启后才会读到新代理变量。
                </li>
                <li>
                  系统级模块（apt、/etc/environment、docker、snap、proxychains）需要 knoshop
                  进程具备 root 或免密 sudo，否则自动跳过（见下方模块状态）。
                </li>
              </ul>
            }
          />

          <Table
            size="small"
            rowKey="name"
            columns={moduleColumns}
            dataSource={status?.modules ?? []}
            pagination={false}
          />
        </Space>
      </Card>
      <JobLogDrawer
        jobId={jobId}
        open={logOpen}
        onClose={() => setLogOpen(false)}
        onChanged={load}
      />
    </Spin>
  );
}
