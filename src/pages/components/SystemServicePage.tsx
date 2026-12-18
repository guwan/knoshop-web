import { useCallback, useEffect, useState } from 'react';
import { App, Alert, Button, Card, Col, Descriptions, Drawer, Form, Input, Progress, Row, Select, Space, Tag, Typography } from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SettingOutlined,
  ToolOutlined
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import type { ComponentAction, JobInfo, ManagedComponent } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { ServerSwitcher } from '../../components/ServerSwitcher';
import { waitForJob } from './jobUtils';

const actionLabels: Partial<Record<ComponentAction, string>> = {
  enable: '启用',
  disable: '禁用',
  start: '启动',
  stop: '停止',
  restart: '重启',
  'allow-port': '放行端口',
  'deny-ip': '封禁 IP',
  'ban-ip': '封禁 IP',
  'unban-ip': '解封 IP',
  'set-option': '设置参数',
  probe: '探测状态'
};

// 无需参数、一键执行的动作
const simpleActions: ComponentAction[] = ['enable', 'disable', 'start', 'stop', 'restart'];
// 需要填写参数的动作，走抽屉表单
const paramActions: ComponentAction[] = ['allow-port', 'deny-ip', 'ban-ip', 'unban-ip', 'set-option'];

function serviceStateTag(component: ManagedComponent) {
  const state = component.state;
  if (!state) return <Tag icon={<QuestionCircleOutlined />}>未探测</Tag>;
  if (state.error) return <Tag color="error" icon={<CloseCircleOutlined />}>{state.error}</Tag>;
  if (state.running === true) return <Tag color="success" icon={<CheckCircleOutlined />}>运行中</Tag>;
  if (state.running === false) return <Tag icon={<CloseCircleOutlined />}>已停止</Tag>;
  return <Tag color="success" icon={<CheckCircleOutlined />}>可用</Tag>;
}

function actionFields(action: ComponentAction) {
  switch (action) {
    case 'allow-port':
      return [{ key: 'port', label: '端口', placeholder: '8080' }];
    case 'deny-ip':
      return [{ key: 'ip', label: 'IP / CIDR', placeholder: '192.168.1.10' }];
    case 'ban-ip':
    case 'unban-ip':
      return [
        { key: 'ip', label: 'IP', placeholder: '1.2.3.4' },
        { key: 'jail', label: 'Jail', placeholder: 'sshd' }
      ];
    case 'set-option':
      return [
        {
          key: 'option',
          label: '参数',
          placeholder: 'bantime',
          options: [
            { value: 'bantime', label: 'bantime（封禁秒数）' },
            { value: 'maxretry', label: 'maxretry（最大重试）' },
            { value: 'findtime', label: 'findtime（统计窗口）' }
          ]
        },
        { key: 'value', label: '参数值', placeholder: '3600' },
        { key: 'jail', label: 'Jail', placeholder: 'sshd' }
      ];
    default:
      return [];
  }
}

export function SystemServicePage() {
  const { message } = App.useApp();
  const serverId = currentServerId();
  const [components, setComponents] = useState<ManagedComponent[]>([]);
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [probeState, setProbeState] = useState<{ current: string; done: number; total: number }>();
  const [drawer, setDrawer] = useState<{ component: ManagedComponent; action: ComponentAction }>();
  const [form] = Form.useForm<Record<string, string>>();
  const [jobId, setJobId] = useState<string>();
  const [jobOpen, setJobOpen] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.components(serverId)
      .then((all) => setComponents(all.filter((component) => component.category === 'service')))
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))))
      .finally(() => setLoading(false));
  }, [serverId]);

  useEffect(() => { load(); }, [load]);

  const runAction = async (component: ManagedComponent, action: ComponentAction, params: Record<string, string> = {}) => {
    try {
      const job: JobInfo = await api.componentAction(component.key, { action, params }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success(`${actionLabels[action] ?? action}作业已下发`);
      window.setTimeout(load, 2500);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const openParamDrawer = (component: ManagedComponent, action: ComponentAction) => {
    form.resetFields();
    const defaults = component.config ?? {};
    const initial: Record<string, string> = {};
    for (const field of actionFields(action)) {
      if (defaults[field.key]) initial[field.key] = defaults[field.key];
    }
    form.setFieldsValue(initial);
    setDrawer({ component, action });
  };

  const submitParamAction = async () => {
    if (!drawer) return;
    try {
      const values = await form.validateFields();
      const params: Record<string, string> = {};
      for (const field of actionFields(drawer.action)) {
        if (values[field.key]) params[field.key] = values[field.key];
      }
      await runAction(drawer.component, drawer.action, params);
      setDrawer(undefined);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const probeAll = async () => {
    if (probeState) return;
    const probeable = components.filter((component) => component.capabilities.includes('probe'));
    setProbeState({ current: '', done: 0, total: probeable.length });
    try {
      let done = 0;
      for (const component of probeable) {
        setProbeState((state) => (state ? { ...state, current: component.name } : state));
        const job = await api.componentAction(component.key, { action: 'probe' }, serverId);
        if (await waitForJob(job.id) === 'succeeded') done += 1;
        setProbeState((state) => (state ? { ...state, done: state.done + 1 } : state));
      }
      message.success(`探测完成 ${done}/${probeable.length} 项`);
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setProbeState(undefined);
    }
  };

  return (
    <PageContainer
      header={{
        title: '系统服务',
        extra: [
          <ServerSwitcher key="switcher" compact />,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>,
          <Button
            key="probe"
            type="primary"
            icon={probeState ? <LoadingOutlined /> : <ToolOutlined />}
            onClick={probeAll}
            disabled={!!probeState}
          >
            {probeState ? `探测中 ${probeState.done}/${probeState.total}` : '全部探测'}
          </Button>
        ]
      }}
      subTitle={`当前节点 ${serverId === 'local' ? '本机' : serverId.slice(0, 8)} · 启停、端口放行、IP 封禁与参数调整`}
      content="服务启停、端口/IP 与参数调整经作业管道执行，可查看实时日志与审计。"
    >
      <AppError error={error} onRetry={load} />
      {probeState && (
        <Progress
          percent={Math.round((probeState.done / Math.max(probeState.total, 1)) * 100)}
          size="small"
          style={{ marginBottom: 16 }}
          status="active"
        />
      )}
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="系统服务由发行版初始化系统管理"
        description="启用/禁用对应开机自启与当前运行；防火墙放行端口、封禁 IP 与 Fail2Ban 参数调整均按服务器保存并即时执行。"
      />
      <Row gutter={[16, 16]}>
        {components.map((component) => {
          const simples = component.capabilities.filter((action) => simpleActions.includes(action));
          const params = component.capabilities.filter((action) => paramActions.includes(action));
          return (
            <Col xs={24} md={12} xl={8} key={component.key}>
              <Card
                title={<Space size={8}><span>{component.name}</span>{serviceStateTag(component)}</Space>}
                extra={
                  component.capabilities.includes('probe') ? (
                    <Button
                      type="text"
                      size="small"
                      icon={<ReloadOutlined />}
                      onClick={() => runAction(component, 'probe')}
                    />
                  ) : undefined
                }
                style={{ height: '100%' }}
              >
                <Typography.Paragraph type="secondary" style={{ minHeight: 40, marginBottom: 12 }}>
                  {component.description}
                </Typography.Paragraph>
                <Descriptions column={1} size="small" style={{ marginBottom: 12 }} items={[
                  {
                    key: 'detail',
                    label: '状态详情',
                    children: component.state?.detail || component.state?.path || '—'
                  },
                  {
                    key: 'checked',
                    label: '上次探测',
                    children: component.state?.checkedAt ? new Date(component.state.checkedAt).toLocaleString() : '—'
                  }
                ]} />
                <Space wrap size={4}>
                  {simples.map((action) => (
                    <Button key={action} size="small" onClick={() => runAction(component, action)}>
                      {actionLabels[action]}
                    </Button>
                  ))}
                  {params.map((action) => (
                    <Button
                      key={action}
                      size="small"
                      icon={<SettingOutlined />}
                      onClick={() => openParamDrawer(component, action)}
                    >
                      {actionLabels[action]}
                    </Button>
                  ))}
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Drawer
        title={drawer ? `${drawer.component.name} · ${actionLabels[drawer.action]}` : '服务操作'}
        open={Boolean(drawer)}
        width={420}
        onClose={() => setDrawer(undefined)}
        extra={<Button type="primary" onClick={submitParamAction}>执行</Button>}
      >
        {drawer ? (
          <Form form={form} layout="vertical" requiredMark={false}>
            <Typography.Paragraph type="secondary">
              填写参数后执行「{actionLabels[drawer.action]}」作业，可在作业日志中查看结果。
            </Typography.Paragraph>
            {actionFields(drawer.action).map((field) => (
              <Form.Item
                key={field.key}
                name={field.key}
                label={field.label}
                rules={[{ required: true, message: `请填写${field.label}` }]}
              >
                {'options' in field && field.options ? (
                  <Select options={field.options} placeholder={field.placeholder} />
                ) : (
                  <Input placeholder={field.placeholder} />
                )}
              </Form.Item>
            ))}
          </Form>
        ) : null}
      </Drawer>

      <JobLogDrawer
        jobId={jobId}
        open={jobOpen}
        onClose={() => { setJobOpen(false); load(); }}
        onChanged={load}
      />
    </PageContainer>
  );
}
