import { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Col, Descriptions, Form, Row, Select, Space, Tag, Typography, Alert } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CheckCircleOutlined, CloseCircleOutlined, QuestionCircleOutlined, ReloadOutlined, ToolOutlined } from '@ant-design/icons';
import type { JobInfo, ManagedComponent } from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { ServerSwitcher } from '../../components/ServerSwitcher';
import { waitForJob } from './jobUtils';

const SHELL_OPTIONS = [
  { value: 'bash', label: 'bash（默认）' },
  { value: 'sh', label: 'sh' },
  { value: 'dash', label: 'dash' },
  { value: 'zsh', label: 'zsh' },
  { value: 'fish', label: 'fish（回退 sh 执行作业脚本）' }
];

function stateTag(component?: ManagedComponent) {
  const state = component?.state;
  if (!state) return <Tag icon={<QuestionCircleOutlined />}>未探测</Tag>;
  if (state.error) return <Tag color="error" icon={<CloseCircleOutlined />}>{state.error}</Tag>;
  if (state.installed) {
    return <Tag color="success" icon={<CheckCircleOutlined />}>可用</Tag>;
  }
  return <Tag>未检测到</Tag>;
}

export function ShellConfigPage() {
  const { message } = App.useApp();
  const serverId = currentServerId();
  const [component, setComponent] = useState<ManagedComponent>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [jobId, setJobId] = useState<string>();
  const [jobOpen, setJobOpen] = useState(false);
  const [form] = Form.useForm<{ shell: string }>();

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.component('shell', serverId)
      .then((value) => {
        setComponent(value);
        form.setFieldsValue({ shell: value.config?.shell || 'bash' });
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))))
      .finally(() => setLoading(false));
  }, [serverId, form]);

  useEffect(() => { load(); }, [load]);

  const probe = async () => {
    setProbing(true);
    try {
      const job: JobInfo = await api.componentAction('shell', { action: 'probe' }, serverId);
      if (await waitForJob(job.id) === 'succeeded') {
        message.success('探测完成');
        load();
      } else {
        message.warning('探测未成功，请查看作业日志');
      }
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setProbing(false);
    }
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      await api.saveComponentConfig('shell', { config: { shell: values.shell } }, serverId);
      const job: JobInfo = await api.componentAction('shell', { action: 'select', params: { shell: values.shell } }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success('Shell 配置已保存，应用作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  const currentShell = component?.config?.shell || 'bash';

  return (
    <PageContainer
      header={{
        title: 'Shell 配置',
        extra: [
          <ServerSwitcher key="switcher" compact />,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>,
          <Button key="probe" icon={<ToolOutlined />} onClick={probe} loading={probing}>探测</Button>
        ]
      }}
      subTitle="设置组件作业与部署脚本使用的解释器（按服务器保存）"
      content="此页仅配置作业解释器，不会打开交互式终端；如需终端请前往服务器管理。"
    >
      <AppError error={error} onRetry={load} />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Shell 配置 ≠ 进入终端"
        description="这里选择的是管理组件脚本的作业解释器：支持 bash/sh/dash/zsh，fish 自动回退 sh。内置服务包与应用部署脚本固定使用 bash 以保证兼容。"
      />
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={14}>
          <Card title="解释器设置" extra={<Tag color="blue">按服务器保存</Tag>}>
            <Form form={form} layout="vertical" requiredMark={false}>
              <Form.Item
                name="shell"
                label="作业解释器"
                extra="保存后经作业管道应用；fish 将以 sh 执行脚本，避免语法不兼容。"
              >
                <Select
                  options={(component?.configSchema ?? [])
                    .find((field) => field.key === 'shell')?.options ?? SHELL_OPTIONS}
                  placeholder="选择解释器"
                />
              </Form.Item>
              <Space>
                <Button type="primary" onClick={save} loading={saving}>保存并应用</Button>
                <Button onClick={() => form.setFieldsValue({ shell: currentShell })} disabled={saving}>
                  恢复已保存值
                </Button>
              </Space>
            </Form>
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="当前状态">
            <Descriptions column={1} size="small" bordered items={[
              { key: 'server', label: '服务器', children: serverId === 'local' ? '本机' : serverId.slice(0, 8) },
              { key: 'shell', label: '已保存解释器', children: <Typography.Text code>{currentShell}</Typography.Text> },
              { key: 'state', label: '探测状态', children: stateTag(component) },
              {
                key: 'checked',
                label: '上次探测',
                children: component?.state?.checkedAt ? new Date(component.state.checkedAt).toLocaleString() : '—'
              },
              { key: 'detail', label: '说明', children: component?.description || '—' }
            ]} />
          </Card>
          <Card title="使用说明" style={{ marginTop: 16 }}>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
              该配置仅影响组件安装/启停/部署等作业脚本的解释器，与登录终端无关。修改后如有运行中的作业，请等待其完成后再应用。
            </Typography.Paragraph>
          </Card>
        </Col>
      </Row>
      <JobLogDrawer
        jobId={jobId}
        open={jobOpen}
        onClose={() => { setJobOpen(false); load(); }}
        onChanged={load}
      />
    </PageContainer>
  );
}
