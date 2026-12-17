import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Descriptions,
  Drawer,
  Form,
  Input,
  Popconfirm,
  Progress,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography
} from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SyncOutlined,
  ToolOutlined,
  ArrowUpOutlined
} from '@ant-design/icons';
import type {
  ComponentAction,
  ComponentCategory,
  ComponentConfigField,
  ComponentConfigV2,
  ComponentConfigView,
  ComponentSchemaV2,
  ComponentUpdateCheck,
  InstalledComponentVersion,
  JobInfo,
  ManagedComponent,
  SslCertInfo
} from '../../types';
import { api, currentServerId } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { ServerSwitcher } from '../../components/ServerSwitcher';
import { NginxSiteEditor } from './NginxSiteEditor';
import { GenericConfigEditor } from './GenericConfigEditor';
import { ConfigHistoryPanel } from './ConfigHistoryPanel';

const actionLabels: Record<ComponentAction, string> = {
  probe: '探测状态',
  install: '安装',
  uninstall: '卸载',
  'switch-version': '切换版本',
  start: '启动',
  stop: '停止',
  restart: '重启',
  enable: '启用',
  disable: '禁用',
  'allow-port': '放行端口',
  'deny-ip': '封禁 IP',
  'ban-ip': '封禁 IP',
  'unban-ip': '解封 IP',
  'set-option': '设置参数',
  select: '应用 Shell',
  configure: '应用配置',
  render: '预览渲染',
  rollback: '回滚配置',
  versions: '版本列表',
  use: '使用版本',
  default: '设为默认',
  'remove-version': '移除版本',
  'enable-site': '启用站点',
  'disable-site': '停用站点',
  'delete-site': '删除站点'
};

const categoryLabels: Record<ComponentCategory, string> = {
  runtime: '运行时',
  service: '系统服务',
  shell: 'Shell'
};

const categoryColors: Record<ComponentCategory, string> = {
  runtime: 'blue',
  service: 'gold',
  shell: 'purple'
};

function stateTag(component: ManagedComponent) {
  const state = component.state;
  if (!state) return <Tag icon={<QuestionCircleOutlined />}>未探测</Tag>;
  if (state.error) return <Tag color="error" icon={<CloseCircleOutlined />}>{state.error}</Tag>;
  if (state.installed) {
    return (
      <Tag color={state.running === false ? 'default' : 'success'} icon={<CheckCircleOutlined />}>
        {state.running === false ? '已安装·未运行' : '已安装'}
      </Tag>
    );
  }
  return <Tag>未安装</Tag>;
}

function fieldControl(field: ComponentConfigField, versions: string[]) {
  if (field.type === 'select') {
    return (
      <Select
        allowClear
        placeholder={field.placeholder}
        options={field.options?.map((option) => ({ value: option.value, label: option.label }))}
      />
    );
  }
  if (field.key === 'version' && versions.length > 0) {
    return (
      <AutoComplete
        options={versions.map((version) => ({ value: version }))}
        filterOption={(input, option) => (option?.value ?? '').includes(input)}
        placeholder={field.placeholder}
      />
    );
  }
  return <Input placeholder={field.placeholder} />;
}

// 用 schema 默认值补齐配置文档中缺失的顶层字段（列表项默认值由编辑器内部处理）。
function withDefaults(schema: ComponentSchemaV2, config: ComponentConfigV2): Record<string, unknown> {
  const result: Record<string, unknown> = { ...config };
  for (const field of schema.fields) {
    if (result[field.key] === undefined && field.default !== undefined) result[field.key] = field.default;
  }
  return result;
}

export function ComponentsPage() {
  const { message, modal } = App.useApp();
  const serverId = currentServerId();
  const [components, setComponents] = useState<ManagedComponent[]>([]);
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<ComponentCategory>('runtime');
  const [drawerKey, setDrawerKey] = useState<string>();
  const [versions, setVersions] = useState<string[]>([]);
  const [installedVersions, setInstalledVersions] = useState<InstalledComponentVersion[]>([]);
  const [nginxConfig, setNginxConfig] = useState<ComponentConfigV2>();
  const [nginxPreview, setNginxPreview] = useState<string>();
  const [nginxCerts, setNginxCerts] = useState<SslCertInfo[]>([]);
  const [nginxBusy, setNginxBusy] = useState(false);
  const [genericView, setGenericView] = useState<ComponentConfigView>();
  const [genericDraft, setGenericDraft] = useState<Record<string, unknown>>({});
  const [genericPreview, setGenericPreview] = useState<string>();
  const [genericBusy, setGenericBusy] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [updateCheck, setUpdateCheck] = useState<ComponentUpdateCheck>();
  const [checking, setChecking] = useState(false);
  const [jobId, setJobId] = useState<string>();
  const [jobOpen, setJobOpen] = useState(false);
  const [form] = Form.useForm<Record<string, string>>();

  const load = useCallback(() => {
    setLoading(true);
    setError(undefined);
    api.components(serverId)
      .then(setComponents)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught : new Error(String(caught))))
      .finally(() => setLoading(false));
  }, [serverId]);

  useEffect(() => { load(); }, [load]);

  const loadInstalledVersions = useCallback((key: string) => {
    if (key !== 'node' && key !== 'jdk') {
      setInstalledVersions([]);
      return;
    }
    api.installedComponentVersions(key, serverId)
      .then(setInstalledVersions)
      .catch(() => setInstalledVersions([]));
  }, [serverId]);

  const loadNginxConfig = useCallback(() => {
    api.componentConfigView('nginx', serverId)
      .then((view) => setNginxConfig(view.config))
      .catch(() => setNginxConfig(undefined));
    api.sslCerts(serverId)
      .then(setNginxCerts)
      .catch(() => setNginxCerts([]));
  }, [serverId]);

  const loadGenericConfig = useCallback((key: string) => {
    api.componentConfigView(key, serverId)
      .then((view) => {
        setGenericView(view);
        setGenericDraft(withDefaults(view.schema, view.config));
      })
      .catch(() => {
        setGenericView(undefined);
        setGenericDraft({});
      });
  }, [serverId]);

  const selected = useMemo(
    () => components.find((component) => component.key === drawerKey),
    [components, drawerKey]
  );

  const openDrawer = (component: ManagedComponent) => {
    const initial: Record<string, string> = { ...component.config };
    for (const field of component.configSchema ?? []) {
      if (!initial[field.key] && field.default) initial[field.key] = field.default;
    }
    form.setFieldsValue(initial);
    setDrawerKey(component.key);
    setVersions([]);
    setInstalledVersions([]);
    setNginxConfig(undefined);
    setNginxPreview(undefined);
    setGenericView(undefined);
    setGenericDraft({});
    setGenericPreview(undefined);
    setUpdateCheck(undefined);
    if (component.key === 'node' || component.key === 'jdk') {
      api.componentVersions(component.key)
        .then(setVersions)
        .catch(() => setVersions([]));
      loadInstalledVersions(component.key);
    }
    if (component.key === 'nginx') loadNginxConfig();
    else loadGenericConfig(component.key);
  };

  const runUpdateCheck = (component: ManagedComponent) => {
    setChecking(true);
    api.checkComponentUpdate(component.key, serverId)
      .then((result) => {
        setUpdateCheck(result);
        if (result.upToDate === undefined) {
          message.info(result.note || '无法比较版本');
        } else if (result.upToDate) {
          message.success(`${component.name} 已是最新版本`);
        } else {
          message.warning(`${component.name} 有新版本 ${result.latestVersion}`);
        }
      })
      .catch((caught: unknown) => {
        message.error(caught instanceof Error ? caught.message : String(caught));
        setUpdateCheck(undefined);
      })
      .finally(() => setChecking(false));
  };

  // 用检查结果中的最新版本回填表单并下发安装/切换作业。
  const upgradeTo = (component: ManagedComponent, version: string) => {
    form.setFieldsValue({ version });
    const action: ComponentAction = component.state?.installed ? 'switch-version' : 'install';
    runAction(component, action);
  };

  const runAction = async (component: ManagedComponent, action: ComponentAction) => {
    try {
      const needsForm = [
        'install', 'switch-version', 'allow-port', 'deny-ip', 'ban-ip', 'unban-ip', 'set-option', 'select'
      ].includes(action);
      // 通用渲染器接管抽屉表单时，参数从其草稿合并；否则回退旧版表单。
      const values: Record<string, string> = needsForm && !genericView
        ? await form.validateFields()
        : ({ ...form.getFieldsValue(), ...genericDraft } as Record<string, string>);
      const params: Record<string, string> = {};
      switch (action) {
        case 'install':
        case 'switch-version':
          params.version = values.version ?? '';
          break;
        case 'allow-port':
          params.port = values.port ?? '';
          break;
        case 'deny-ip':
        case 'ban-ip':
        case 'unban-ip':
          params.ip = values.ip ?? '';
          if (values.jail) params.jail = values.jail;
          break;
        case 'set-option':
          params.option = values.option ?? '';
          params.value = values.value ?? '';
          if (values.jail) params.jail = values.jail;
          break;
        case 'select':
          params.shell = values.shell ?? '';
          await api.saveComponentConfig(component.key, { config: params }, serverId);
          break;
        default:
          break;
      }
      const job: JobInfo = await api.componentAction(component.key, { action, params }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success(`${actionLabels[action]}作业已下发`);
      window.setTimeout(load, 2500);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const runVersionAction = async (
    component: ManagedComponent,
    action: 'use' | 'default' | 'remove-version',
    version: string
  ) => {
    try {
      const job = await api.componentAction(component.key, { action, params: { version } }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success(`${actionLabels[action]}作业已下发`);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const saveConfig = async (component: ManagedComponent) => {
    try {
      const values = await form.validateFields();
      await api.saveComponentConfig(component.key, { config: values }, serverId);
      message.success('配置已保存');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const waitForJob = async (id: string) => {
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const job = await api.job(id);
      if (['succeeded', 'failed', 'cancelled'].includes(job.status)) return job.status;
      await new Promise((resolve) => window.setTimeout(resolve, 800));
    }
    return 'running';
  };

  const saveNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      message.success('nginx 配置已保存');
      load();
    } finally {
      setNginxBusy(false);
    }
  };

  const renderNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      const job = await api.renderComponentConfig('nginx', serverId);
      setJobId(job.id);
      setJobOpen(true);
      await waitForJob(job.id);
      const finished = await api.job(job.id);
      setNginxPreview(String(finished.result?.configText ?? ''));
      message.success('渲染预览已生成');
    } finally {
      setNginxBusy(false);
    }
  };

  const configureNginx = async (config: ComponentConfigV2) => {
    setNginxBusy(true);
    try {
      await api.saveComponentConfigV2('nginx', config, serverId);
      setNginxConfig(config);
      const job = await api.componentAction('nginx', { action: 'configure' }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success('nginx 配置应用作业已下发');
    } finally {
      setNginxBusy(false);
    }
  };

  const buildGenericConfig = (view: ComponentConfigView): ComponentConfigV2 => ({
    ...genericDraft,
    schemaVersion: view.schema.schemaVersion
  });

  const saveGeneric = async () => {
    if (!selected || !genericView) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(selected.key, buildGenericConfig(genericView), serverId);
      message.success('配置已保存');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const renderGeneric = async () => {
    if (!selected || !genericView) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(selected.key, buildGenericConfig(genericView), serverId);
      const job = await api.renderComponentConfig(selected.key, serverId);
      setJobId(job.id);
      setJobOpen(true);
      await waitForJob(job.id);
      const finished = await api.job(job.id);
      setGenericPreview(String(finished.result?.configText ?? ''));
      message.success('渲染预览已生成');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const configureGeneric = async () => {
    if (!selected || !genericView) return;
    setGenericBusy(true);
    try {
      await api.saveComponentConfigV2(selected.key, buildGenericConfig(genericView), serverId);
      const job = await api.componentAction(selected.key, { action: 'configure' }, serverId);
      setJobId(job.id);
      setJobOpen(true);
      message.success('配置应用作业已下发');
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setGenericBusy(false);
    }
  };

  const runNginxSiteAction = (action: 'enable-site' | 'disable-site' | 'delete-site', site: string) => {
    api.componentAction('nginx', { action, params: { site } }, serverId)
      .then((job) => {
        setJobId(job.id);
        setJobOpen(true);
        message.success(`${actionLabels[action]}作业已下发`);
      })
      .catch((caught: unknown) => {
        message.error(caught instanceof Error ? caught.message : String(caught));
      });
  };

  // 同一服务器同时只允许 1 个作业，因此逐个等待完成后再下发下一个探测。
  const [probeState, setProbeState] = useState<{ current: string; done: number; total: number }>();

  const probeAll = async () => {
    const probeable = components.filter((component) => component.capabilities.includes('probe'));
    if (probeState) return;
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

  const refreshAfterJob = () => {
    load();
    setHistoryKey((key) => key + 1);
    if (drawerKey) loadInstalledVersions(drawerKey);
    if (drawerKey === 'nginx') loadNginxConfig();
    else if (drawerKey) loadGenericConfig(drawerKey);
  };

  const visible = components.filter((component) => component.category === category);
  const tabs = (Object.keys(categoryLabels) as ComponentCategory[]).map((key) => ({
    key,
    label: `${categoryLabels[key]} (${components.filter((component) => component.category === key).length})`
  }));

  const primaryActions: ComponentAction[] = [
    'install',
    'switch-version',
    'allow-port',
    'deny-ip',
    'ban-ip',
    'unban-ip',
    'set-option',
    'select'
  ];

  return (
    <PageContainer
      header={{
        title: '组件管理',
        extra: [
          <ServerSwitcher key="switcher" compact />,
          <Button key="refresh" icon={<ReloadOutlined />} onClick={load}>刷新</Button>,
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
      subTitle={`当前节点 ${serverId === 'local' ? '本机' : serverId.slice(0, 8)} · 统一管理已安装应用与系统服务`}
      content="运行时与系统服务共用同一套契约；安装/卸载/配置经作业管道执行，可查看实时日志与审计。"
    >
      <AppError error={error} onRetry={load} />
      {probeState && (
        <Alert
          type="info"
          showIcon
          icon={<LoadingOutlined />}
          style={{ marginBottom: 16 }}
          message={`正在探测：${probeState.current || '准备中'}（${probeState.done}/${probeState.total}）`}
          description="同一服务器同时只允许一个作业，探测按组件逐个执行；请在下方表格关注当前组件状态。"
        />
      )}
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
        message="Shell 与作业解释器"
        description="Shell 配置按服务器保存；管理组件脚本支持 bash/sh/dash/zsh，fish 自动回退 sh。内置服务包与应用部署脚本固定使用 bash 以保证兼容。"
      />
      <Tabs
        activeKey={category}
        onChange={(key) => setCategory(key as ComponentCategory)}
        items={tabs.map((tab) => ({
          key: tab.key,
          label: tab.label,
          children: (
            <Table<ManagedComponent>
              rowKey="key"
              loading={loading}
              dataSource={visible}
              columns={[
                { title: '组件', dataIndex: 'name', key: 'name', width: 180, render: (_: string, row) => (
                  <Space orientation="vertical" size={0}>
                    <Typography.Text strong>{row.name}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{row.key}</Typography.Text>
                  </Space>
                ) },
                { title: '状态', key: 'status', width: 150, render: (_: unknown, row) => (
                  probeState && probeState.current === row.name
                    ? <Tag icon={<LoadingOutlined />} color="processing">探测中</Tag>
                    : stateTag(row)
                ) },
                { title: '版本', key: 'version', width: 180, render: (_: unknown, row) => row.state?.version ?? '—' },
                { title: '详情', key: 'detail', render: (_: unknown, row) => row.state?.detail || row.state?.path || '—' },
                {
                  title: '操作',
                  key: 'actions',
                  width: 170,
                  render: (_: unknown, row) => (
                    <Space size={4} wrap>
                      <Button type="link" size="small" onClick={() => openDrawer(row)}>管理</Button>
                      {row.capabilities.includes('uninstall') && row.state?.installed ? (
                        <Popconfirm title={`确认卸载 ${row.name}？`} onConfirm={() => runAction(row, 'uninstall')}>
                          <Button type="link" size="small" danger>卸载</Button>
                        </Popconfirm>
                      ) : null}
                    </Space>
                  )
                }
              ]}
              pagination={false}
              scroll={{ x: 860 }}
            />
          )
        }))}
      />

      <Drawer
        title={selected ? `${selected.name} · 管理` : '组件管理'}
        width={620}
        open={Boolean(selected)}
        onClose={() => setDrawerKey(undefined)}
        extra={(
          <Space size={4}>
            {selected?.capabilities.includes('probe') ? (
              <Button icon={<ReloadOutlined />} onClick={() => runAction(selected, 'probe')}>探测</Button>
            ) : null}
            <Button
              icon={<SyncOutlined spin={checking} />}
              loading={checking}
              onClick={() => { if (selected) runUpdateCheck(selected); }}
            >
              检查更新
            </Button>
          </Space>
        )}
      >
        {selected ? (
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="组件标识">{selected.key}</Descriptions.Item>
              <Descriptions.Item label="说明">{selected.description}</Descriptions.Item>
              <Descriptions.Item label="当前状态">{stateTag(selected)}</Descriptions.Item>
              <Descriptions.Item label="版本 / 路径">
                {selected.state?.version || '—'} {selected.state?.path ? `/ ${selected.state.path}` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="上次探测">{selected.state?.checkedAt ? new Date(selected.state.checkedAt).toLocaleString() : '—'}</Descriptions.Item>
              <Descriptions.Item label="更新检查">
                {updateCheck ? (
                  <Space size={8} wrap>
                    {updateCheck.upToDate === true ? (
                      <Tag color="success" icon={<CheckCircleOutlined />}>已最新{updateCheck.latestVersion ? `（${updateCheck.latestVersion}）` : ''}</Tag>
                    ) : updateCheck.upToDate === false ? (
                      <>
                        <Tag color="warning" icon={<ArrowUpOutlined />}>
                          可升级到 {updateCheck.latestVersion}
                        </Tag>
                        {selected.capabilities.includes('install') || selected.capabilities.includes('switch-version') ? (
                          <Button
                            type="primary"
                            size="small"
                            icon={<ArrowUpOutlined />}
                            onClick={() => upgradeTo(selected, updateCheck.latestVersion ?? '')}
                          >
                            升级
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <Typography.Text type="secondary">{updateCheck.note || '无法比较版本'}</Typography.Text>
                    )}
                    {updateCheck.installedVersion ? (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        已装 {updateCheck.installedVersion}
                      </Typography.Text>
                    ) : null}
                  </Space>
                ) : (
                  <Typography.Text type="secondary">点击右上角「检查更新」比对官方最新版本</Typography.Text>
                )}
              </Descriptions.Item>
            </Descriptions>

            {(selected.key === 'node' || selected.key === 'jdk') ? (
              <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                  <Typography.Text strong>本地已安装版本</Typography.Text>
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    onClick={() => loadInstalledVersions(selected.key)}
                  >
                    刷新
                  </Button>
                </Space>
                <Table<InstalledComponentVersion>
                  rowKey="version"
                  size="small"
                  pagination={false}
                  dataSource={installedVersions}
                  columns={[
                    { title: '版本', dataIndex: 'version', key: 'version', width: 90 },
                    { title: '安装路径', dataIndex: 'installPath', key: 'installPath', ellipsis: true },
                    {
                      title: '来源',
                      dataIndex: 'source',
                      key: 'source',
                      width: 90,
                      render: (source: string) => <Tag>{source === 'pack' ? '服务包' : '组件'}</Tag>
                    },
                    {
                      title: '状态',
                      key: 'flags',
                      width: 130,
                      render: (_: unknown, row) => (
                        <Space size={4} wrap>
                          {row.isActive ? <Tag color="success">当前</Tag> : null}
                          {row.isDefault ? <Tag color="blue">默认</Tag> : null}
                        </Space>
                      )
                    },
                    {
                      title: '操作',
                      key: 'actions',
                      width: 210,
                      render: (_: unknown, row) => (
                        <Space size={4} wrap>
                          <Button
                            type="link"
                            size="small"
                            disabled={row.isActive}
                            onClick={() => runVersionAction(selected, 'use', row.version)}
                          >
                            使用
                          </Button>
                          <Button
                            type="link"
                            size="small"
                            disabled={row.isDefault}
                            onClick={() => runVersionAction(selected, 'default', row.version)}
                          >
                            默认
                          </Button>
                          {installedVersions.length > 1 ? (
                            <Popconfirm
                              title={`移除版本 ${row.version}？`}
                              onConfirm={() => runVersionAction(selected, 'remove-version', row.version)}
                            >
                              <Button type="link" size="small" danger>移除</Button>
                            </Popconfirm>
                          ) : (
                            <Button type="link" size="small" danger disabled>移除</Button>
                          )}
                        </Space>
                      )
                    }
                  ]}
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  「使用」立即切换当前软链；「默认」记录重启后生效版本；移除当前版本会自动回退到默认或其他已装版本。
                </Typography.Text>
              </Space>
            ) : null}

            {selected.key === 'nginx' ? (
              <NginxSiteEditor
                config={nginxConfig}
                certs={nginxCerts}
                currentText={selected.state?.configText}
                preview={nginxPreview}
                busy={nginxBusy}
                onSave={saveNginx}
                onRender={renderNginx}
                onConfigure={configureNginx}
                onSiteAction={runNginxSiteAction}
              />
            ) : genericView && genericView.schema.fields.length > 0 ? (
              <GenericConfigEditor
                schema={genericView.schema}
                value={genericDraft}
                onChange={setGenericDraft}
                busy={genericBusy}
                preview={genericPreview}
                currentText={selected.state?.configText}
                onSave={saveGeneric}
                onRender={renderGeneric}
                onConfigure={configureGeneric}
              />
            ) : (selected.configSchema ?? []).length > 0 ? (
              <Form form={form} layout="vertical" size="small">
                {(selected.configSchema ?? []).map((field) => (
                  <Form.Item
                    key={field.key}
                    name={field.key}
                    label={field.label}
                    rules={field.required ? [{ required: true, message: `请填写${field.label}` }] : []}
                    extra={field.help}
                  >
                    {fieldControl(field, versions)}
                  </Form.Item>
                ))}
                <Button onClick={() => saveConfig(selected)}>仅保存配置</Button>
              </Form>
            ) : (
              <Typography.Text type="secondary">该组件没有可配置参数。</Typography.Text>
            )}

            <ConfigHistoryPanel
              componentKey={selected.key}
              serverId={serverId}
              currentConfig={selected.key === 'nginx' ? nginxConfig : genericView?.config}
              reloadKey={historyKey}
              onJob={(job) => { setJobId(job.id); setJobOpen(true); }}
            />

            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <Typography.Text strong>可用操作</Typography.Text>
              <Space wrap>
                {selected.capabilities
                  .filter((action) => action !== 'probe' && !primaryActions.includes(action) && action !== 'uninstall')
                  .map((action) => (
                    <Button key={action} onClick={() => runAction(selected, action)}>{actionLabels[action]}</Button>
                  ))}
                {primaryActions
                  .filter((action) => selected.capabilities.includes(action))
                  .map((action) => (
                    <Button
                      key={action}
                      type={action === 'select' || action === 'install' ? 'primary' : 'default'}
                      danger={action === 'uninstall'}
                      onClick={() => runAction(selected, action)}
                    >
                      {actionLabels[action]}
                    </Button>
                  ))}
              </Space>
            </Space>
          </Space>
        ) : null}
      </Drawer>

      <JobLogDrawer
        jobId={jobId}
        open={jobOpen}
        onClose={() => { setJobOpen(false); refreshAfterJob(); }}
        onChanged={refreshAfterJob}
      />
    </PageContainer>
  );
}
