import { useEffect, useState } from 'react';
import { Alert, App, Button, Col, Empty, Form, Input, InputNumber, Modal, Row, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { SearchOutlined, CopyOutlined, CodeOutlined, CheckCircleOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { AgentStatusInfo, CreateServerRequest, ServerInfo, TestServerResult } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { TerminalDrawer } from '../../components/TerminalDrawer';

export function ServersPage() {
  const { message, modal } = App.useApp();
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [error, setError] = useState<unknown>();
  const [keyword, setKeyword] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'local' | 'ssh'>('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ServerInfo>();
  const [terminal, setTerminal] = useState<ServerInfo>();
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestServerResult>();
  const [agentStatuses, setAgentStatuses] = useState<Record<string, AgentStatusInfo>>({});
  const [agentModal, setAgentModal] = useState<AgentStatusInfo>();
  const [agentChecking, setAgentChecking] = useState(false);
  const [repair, setRepair] = useState<{ jobId: string; serverId: string }>();
  const [form] = Form.useForm<CreateServerRequest>();
  const authType = Form.useWatch('authType', form);

  const load = () => {
    setError(undefined);
    api.servers().then(setServers).catch(setError);
  };
  useEffect(load, []);

  const checkAgent = async (server: ServerInfo, showModal = false) => {
    setAgentChecking(true);
    try {
      const status = await api.agentStatus(server.id);
      setAgentStatuses((prev) => ({ ...prev, [server.id]: status }));
      if (showModal) setAgentModal(status);
    } catch (caught) {
      if (showModal) message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setAgentChecking(false);
    }
  };

  /** 仅自动检查在线目标机，避免离线服务器拖慢页面加载。 */
  useEffect(() => {
    const online = servers.filter((server) => server.status === 'online');
    if (online.length === 0) return;
    void Promise.allSettled(online.map((server) =>
      api.agentStatus(server.id).then((status) =>
        setAgentStatuses((prev) => ({ ...prev, [server.id]: status }))
      )
    ));
  }, [servers]);

  const repairAgent = async (serverId: string, force: boolean) => {
    try {
      const job = await api.repairAgent(serverId, force);
      setAgentModal(undefined);
      setRepair({ jobId: job.id, serverId });
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const edit = (server?: ServerInfo) => {
    setEditing(server);
    setTestResult(undefined);
    form.resetFields();
    if (server) form.setFieldsValue({
      name: server.name, kind: server.kind, host: server.host, port: server.port,
      username: server.username, authType: server.authType, sudoMode: server.sudoMode,
      hostKeyFp: server.hostKeyFp
    });
    else form.setFieldsValue({ kind: 'ssh', port: 22, authType: 'password', sudoMode: 'nopasswd' });
    setOpen(true);
  };

  const copyServer = (server: ServerInfo) => {
    edit();
    form.setFieldsValue({
      name: `${server.name}-copy`,
      kind: server.kind,
      host: server.host,
      port: server.port,
      username: server.username,
      authType: server.authType,
      sudoMode: server.sudoMode,
      hostKeyFp: server.hostKeyFp
    });
  };

  const submit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      if (editing) await api.updateServer(editing.id, values);
      else await api.createServer(values);
      message.success('已保存');
      setOpen(false);
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSubmitting(false);
    }
  };

  /** 不关闭弹窗直接用表单当前值测试连接；编辑时 secret 留空回退已保存凭据。 */
  const runDraftTest = async () => {
    const values = await form.validateFields();
    setTesting(true);
    setTestResult(undefined);
    try {
      setTestResult(await api.testServerDraft({ ...values, id: editing?.id }));
    } catch (caught) {
      setTestResult({
        ok: false,
        latencyMs: 0,
        sudoAvailable: false,
        error: caught instanceof Error ? caught.message : String(caught)
      });
    } finally {
      setTesting(false);
    }
  };

  const columns: ColumnsType<ServerInfo> = [
    { title: '名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '类型', dataIndex: 'kind', render: (value: string) => <Tag color={value === 'local' ? 'blue' : 'default'}>{value === 'local' ? '本机' : 'SSH'}</Tag> },
    { title: '地址', render: (_: unknown, row) => row.kind === 'local' ? '本机' : `${row.username}@${row.host}:${row.port}` },
    { title: '状态', dataIndex: 'status', render: (value: string) => <Tag color={value === 'online' ? 'success' : 'default'}>{value === 'online' ? '在线' : '未检测'}</Tag> },
    {
      title: 'Agent', key: 'agent',
      render: (_: unknown, row) => {
        const info = agentStatuses[row.id];
        if (!info) return <Typography.Text type="secondary">未检查</Typography.Text>;
        const color = info.status === 'healthy' ? 'success' : info.status === 'outdated' ? 'warning' : 'error';
        const label = info.status === 'healthy' ? `v${info.version}` : info.status === 'outdated' ? `待升级 ${info.version ?? '-'}` : info.status === 'missing' ? '未安装' : '异常';
        return <Tooltip title={info.detail ?? info.path}><Tag color={color}>{label}</Tag></Tooltip>;
      }
    },
    { title: '指纹', dataIndex: 'hostKeyFp', render: (value?: string) => <Typography.Text code>{value ? `${value.slice(0, 20)}…` : '-'}</Typography.Text> },
    {
      title: '操作', key: 'actions',
      render: (_: unknown, row) => (
        <Space size={0}>
          <Button type="link" icon={<CodeOutlined />} onClick={() => setTerminal(row)}>终端</Button>
          {row.kind !== 'local' ? <Button type="link" onClick={() => edit(row)}>编辑</Button> : null}
          <Button type="link" onClick={async () => {
            try {
              const result: TestServerResult = await api.testServer(row.id);
              modal.info({
                title: result.ok ? '连接成功' : '连接失败',
                content: (
                  <div>
                    <div>耗时：{result.latencyMs} ms</div>
                    <div>指纹：{result.fingerprint ? `${result.fingerprint.family} ${result.fingerprint.version} / ${result.fingerprint.arch}` : '-'}</div>
                    <div>Host Key：{result.hostKeyFp ?? '-'}</div>
                    <div>sudo：{result.sudoAvailable ? '可用' : '不可用'}</div>
                    {result.error ? <div style={{ color: '#f04438' }}>{result.error}</div> : null}
                  </div>
                )
              });
              load();
            } catch (caught) {
              message.error(caught instanceof Error ? caught.message : String(caught));
            }
          }}>测试连接</Button>
          <Button type="link" icon={<CheckCircleOutlined />} loading={agentChecking} onClick={() => checkAgent(row, true)}>Agent 诊断</Button>
          {row.kind !== 'local' ? <Button type="link" onClick={() => copyServer(row)}>复制</Button> : null}
          {row.kind !== 'local' ? (
            <Button type="link" danger onClick={() => modal.confirm({
              title: `删除 ${row.name}？`,
              content: '删除后相关作业记录仍会保留，但无法再向该目标机下发任务。',
              onOk: async () => { await api.deleteServer(row.id); load(); }
            })}>删除</Button>
          ) : null}
        </Space>
      )
    }
  ];

  const normalized = keyword.trim().toLowerCase();
  const dataSource = servers.filter((server) => {
    const matchesKind = kindFilter === 'all' || server.kind === kindFilter;
    const matchesKeyword = !normalized || [server.name, server.host, server.username].some((value) => value?.toLowerCase().includes(normalized));
    return matchesKind && matchesKeyword;
  });

  return (
    <PageContainer
      header={{
        title: '服务器管理',
        extra: [
          <Input
            key="search"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索名称或地址"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            style={{ width: 220 }}
          />,
          <Button key="reload" onClick={load}>刷新</Button>,
          <Button key="add" type="primary" onClick={() => edit()}>新增服务器</Button>
        ]
      }}
      subTitle={`共 ${servers.length} 台服务器`}
      content="本机与 SSH 远程机的接入配置；修改凭据后建议重新测试连接"
      tabList={[
        { key: 'all', tab: '全部' },
        { key: 'local', tab: '本机' },
        { key: 'ssh', tab: 'SSH 远程机' }
      ]}
      tabActiveKey={kindFilter}
      onTabChange={(key) => setKindFilter(key as 'all' | 'local' | 'ssh')}
      footer={[
        <Typography.Text key="hint" type="secondary">
          提示：新增 SSH 目标机后请先“测试连接”，确认指纹与 sudo 可用再下发作业。
        </Typography.Text>
      ]}
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        {error ? <AppError error={error} onRetry={load} /> : null}
        <Table
          rowKey="id"
          dataSource={dataSource}
          columns={columns}
          pagination={{ pageSize: 20, showTotal: (total) => `共 ${total} 台服务器` }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={normalized ? '没有匹配的服务器' : '尚未接入任何服务器'} /> }}
          scroll={{ x: 900 }}
        />

        <Modal
          title={editing ? '编辑服务器' : '新增服务器'}
          open={open}
          onCancel={() => setOpen(false)}
          destroyOnHidden
          width={640}
          footer={[
            <Button key="test" onClick={runDraftTest} loading={testing}>测试连接</Button>,
            <Button key="cancel" onClick={() => setOpen(false)}>取消</Button>,
            <Button key="ok" type="primary" loading={submitting} onClick={submit}>确定</Button>
          ]}
        >
          <Form form={form} layout="vertical" requiredMark={false} style={{ marginTop: 8 }}>
            <Row gutter={12}>
              <Col span={16}><Form.Item name="name" label="名称" rules={[{ required: true }]}><Input placeholder="例如：生产节点 01" /></Form.Item></Col>
              <Col span={8}>
                <Form.Item name="kind" label="类型" rules={[{ required: true }]} initialValue="ssh">
                  <Select options={[{ value: 'ssh', label: 'SSH 远程机' }]} />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={12}>
              <Col span={16}><Form.Item name="host" label="主机" rules={[{ required: true }]}><Input placeholder="10.0.0.5" /></Form.Item></Col>
              <Col span={8}><Form.Item name="port" label="SSH 端口" rules={[{ required: true }]}><InputNumber min={1} max={65535} style={{ width: '100%' }} /></Form.Item></Col>
            </Row>
            <Row gutter={12}>
              <Col span={12}><Form.Item name="username" label="用户名" rules={[{ required: true }]}><Input placeholder="root" /></Form.Item></Col>
              <Col span={12}>
                <Form.Item name="authType" label="认证方式">
                  <Select options={[{ value: 'privateKey', label: '私钥' }, { value: 'password', label: '密码' }, { value: 'none', label: '无' }]} />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item
              name="secret"
              label={authType === 'privateKey' ? '私钥内容或私钥文件路径（保存后不可逆读）' : authType === 'password' ? 'SSH 密码（保存后不可逆读）' : '凭据（保存后不可逆读）'}
              extra="根据填写内容自动切换「密码 / 私钥」认证方式；编辑时留空表示沿用已保存的凭据"
              rules={!editing && authType !== 'none' ? [{ required: true, message: '请填写密码或私钥' }] : []}
            >
              <Input.Password
                placeholder={authType === 'privateKey' ? '-----BEGIN OPENSSH PRIVATE KEY----- 或 /root/.ssh/id_rsa' : '输入 SSH 登录密码'}
                onChange={(event) => {
                  const value = event.target.value.trim();
                  if (!value) return;
                  const keyLike = value.includes('-----BEGIN')
                    || value.startsWith('PuTTY-User-Key-File-')
                    || value.startsWith('/')
                    || value.startsWith('~')
                    || /^[A-Za-z]:[\\/]/.test(value);
                  form.setFieldValue('authType', keyLike ? 'privateKey' : 'password');
                }}
              />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="sudoMode" label="sudo 模式">
                  <Select options={[{ value: 'nopasswd', label: 'NOPASSWD' }, { value: 'password', label: '密码（stdin）' }, { value: 'none', label: '不使用 sudo' }]} />
                </Form.Item>
              </Col>
              <Col span={12}><Form.Item name="hostKeyFp" label="Host Key 指纹"><Input placeholder="SHA256:..." /></Form.Item></Col>
            </Row>
          </Form>
          {testResult ? (
            <Alert
              type={testResult.ok ? 'success' : 'error'}
              showIcon
              message={testResult.ok ? `连接成功（耗时 ${testResult.latencyMs} ms）` : '连接失败'}
              description={
                <div style={{ fontSize: 12 }}>
                  <div>系统：{testResult.fingerprint ? `${testResult.fingerprint.family} ${testResult.fingerprint.version} / ${testResult.fingerprint.arch}` : '-'}</div>
                  <div>Host Key：{testResult.hostKeyFp ?? '-'}</div>
                  <div>sudo：{testResult.sudoAvailable ? '可用' : '不可用（root 或 NOPASSWD 账号可直接下发）'}</div>
                  {testResult.error ? <div style={{ color: '#f04438' }}>{testResult.error}</div> : null}
                </div>
              }
            />
          ) : null}
        </Modal>

        <Modal
          title="Agent 诊断与修复"
          open={Boolean(agentModal)}
          onCancel={() => setAgentModal(undefined)}
          destroyOnHidden
          width={560}
          footer={[
            <Button key="recheck" loading={agentChecking} onClick={() => {
              const server = servers.find((item) => item.id === agentModal?.serverId);
              if (server) void checkAgent(server, true);
            }}>重新检查</Button>,
            <Button key="force" onClick={() => agentModal && repairAgent(agentModal.serverId, true)}>强制重装</Button>,
            <Button key="repair" type="primary" onClick={() => agentModal && repairAgent(agentModal.serverId, false)}>修复 / 升级 Agent</Button>
          ]}
        >
          {agentModal ? (
            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <div>状态：<Tag color={agentModal.status === 'healthy' ? 'success' : agentModal.status === 'outdated' ? 'warning' : 'error'}>{agentModal.status}</Tag></div>
              <div>目标版本：{agentModal.expectedVersion}（协议 v{agentModal.expectedProtocol}）</div>
              <div>当前版本：{agentModal.version ?? '-'}（协议 {agentModal.protocol ?? '-'}，架构 {agentModal.arch ?? '-'}）</div>
              <div>安装路径：<Typography.Text code>{agentModal.path ?? '-'}</Typography.Text></div>
              <div>nginx：{agentModal.nginxVersion ?? '未安装'}{agentModal.nginxAvailableDir ? `（${agentModal.nginxAvailableDir}）` : ''}</div>
              {agentModal.detail ? <Alert type="info" showIcon message={agentModal.detail} /> : null}
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                修复/升级会先备份目标机现有二进制、校验 sha256 并做 version 冒烟校验，失败自动回滚；全过程输出统一作业事件。
              </Typography.Text>
            </Space>
          ) : null}
        </Modal>

        <JobLogDrawer
          jobId={repair?.jobId}
          open={Boolean(repair)}
          onClose={() => setRepair(undefined)}
          onChanged={() => {
            if (repair) {
              const server = servers.find((item) => item.id === repair.serverId);
              if (server) void checkAgent(server);
            }
            load();
          }}
        />

        <TerminalDrawer server={terminal} open={Boolean(terminal)} onClose={() => setTerminal(undefined)} />
      </Space>
    </PageContainer>
  );
}
