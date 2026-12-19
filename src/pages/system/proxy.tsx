import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, Descriptions, Input, InputNumber, Space, Spin, Table, Tag, Typography } from 'antd';
import { ApiOutlined, PlusOutlined, PoweroffOutlined, ReloadOutlined } from '@ant-design/icons';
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

// 常用直连域名预设：国内站点不走代理
const bypassPresets = ['gitee.com', '.aliyuncs.com', 'npmmirror.com', 'mirrors.tuna.tsinghua.edu.cn'];
const bypassPattern = /^\.?[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

export function SystemProxyPage() {
  const { message, modal } = App.useApp();
  const [status, setStatus] = useState<ProxyStatus>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState<number | null>(10808);
  const [bypassDomains, setBypassDomains] = useState<string[]>([]);
  const [bypassInput, setBypassInput] = useState('');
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
        setBypassDomains(s.bypass ?? []);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const addBypass = (raw?: string) => {
    const value = (raw ?? bypassInput).trim().toLowerCase();
    if (!value) return;
    if (!bypassPattern.test(value)) {
      message.error(`域名格式不合法：${value}（如 gitee.com 或 .aliyuncs.com）`);
      return;
    }
    if (bypassDomains.includes(value)) {
      message.info('该域名已在直连列表中');
      return;
    }
    setBypassDomains([...bypassDomains, value]);
    setBypassInput('');
  };

  const removeBypass = (domain: string) => {
    setBypassDomains(bypassDomains.filter((d) => d !== domain));
  };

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
      title: action === 'on' ? '开启 / 重新应用代理？' : '关闭系统代理？',
      content:
        action === 'on'
          ? `将把本机环境变量/apt/git/pip/npm/docker 等代理指向 ${target}:${port}；${
              bypassDomains.length ? `${bypassDomains.length} 个直连域名将不走代理` : '直连域名列表为空'
            }。系统级模块需要 knoshop 进程具备 root 或免密 sudo 权限。`
          : '将按最近一次开启的记录还原各模块配置（无记录时仅做兜底清理）。',
      okText: action === 'on' ? '应用' : '关闭',
      okButtonProps: { danger: action === 'off' },
      onOk: async () => {
        setBusy(action);
        try {
          const job = await api.proxyToggle({
            serverId: 'local',
            action,
            host: target,
            port: port ?? 0,
            bypass: bypassDomains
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
              {status?.envOn ? '重新应用' : '开启代理'}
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

          <Card
            size="small"
            type="inner"
            title="直连域名（这些域名不走代理）"
            extra={
              <Space wrap>
                {bypassPresets.map((preset) => (
                  <Button key={preset} size="small" onClick={() => addBypass(preset)}>
                    + {preset}
                  </Button>
                ))}
              </Space>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }} size="small">
              <Typography.Text type="secondary">
                例如让 gitee.com、阿里云镜像源直连，仅 GitHub 等国外站点走代理。修改后点「重新应用」生效。
              </Typography.Text>
              <Space wrap>
                {bypassDomains.map((domain) => (
                  <Tag
                    key={domain}
                    color="blue"
                    closable
                    onClose={(e) => {
                      e.preventDefault();
                      removeBypass(domain);
                    }}
                  >
                    {domain}
                  </Tag>
                ))}
                <Input
                  style={{ width: 240 }}
                  placeholder="输入域名回车添加，如 gitee.com"
                  value={bypassInput}
                  onChange={(e) => setBypassInput(e.target.value)}
                  onPressEnter={() => addBypass()}
                  suffix={
                    <Button
                      type="link"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => addBypass()}
                    />
                  }
                />
              </Space>
            </Space>
          </Card>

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
                  直连域名通过 no_proxy（环境变量）、git 按 URL 置空代理、apt DIRECT、npm
                  noproxy、docker noProxy 全链路生效。
                </li>
                <li>
                  开启/关闭对「新开的终端、apt、git、pip、npm」等即刻生效；已运行的进程（包括
                  knoshop 面板自身）需要重启后才会读到新代理变量。已开启状态下修改主机/端口/直连域名后点「重新应用」即可。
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
