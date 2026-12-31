import { useCallback, useEffect, useRef, useState } from 'react';
import { App, Alert, Button, Collapse, Drawer, Empty, Form, Input, InputNumber, Modal, Popconfirm, Progress, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CloudUploadOutlined, CopyOutlined, FileTextOutlined, LoadingOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { CreateDeployAppRequest, DeployAppInfo, DeployMirrorChoice, DeployProjectType, NginxSite, RepoProbeProgress, RepoProbeResult, ServerInfo } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';
import { ErrorDetailAlert } from '../../components/ErrorDetailAlert';
import { JobLogDrawer } from '../../components/JobLogDrawer';
import { waitForJob } from '../components/jobUtils';

const typeLabel: Record<DeployProjectType, string> = { backend: 'Java 后端', kotlin: 'Kotlin 后端', go: 'Go 服务', python: 'Python 服务', 'node-service': 'Node 服务', frontend: 'Node 前端' };
const isServerSide = (type: DeployProjectType) => type !== 'frontend';
const isJavaType = (type: DeployProjectType) => type === 'backend' || type === 'kotlin';
const isNodeService = (type: DeployProjectType) => type === 'node-service';
const defaultCodePath = (type: DeployProjectType) =>
  type === 'backend' || type === 'kotlin' ? '/data/codes/backend' : `/data/codes/${type}`;

const gradleMirrorOptions = [
  { value: 'official', label: 'Gradle 官网' },
  { value: 'tencent', label: '腾讯云镜像' }
];
const javaRepoMirrorOptions = [
  { value: 'official', label: '官方源（Maven Central）' },
  { value: 'tencent', label: '腾讯云镜像' },
  { value: 'aliyun', label: '阿里云镜像' }
];
const npmRegistryMirrorOptions = [
  { value: 'official', label: 'npm 官方源' },
  { value: 'npmmirror', label: 'npmmirror（淘宝）' },
  { value: 'tencent', label: '腾讯云镜像' }
];

export function DeployPage() {
  const { message } = App.useApp();
  const [apps, setApps] = useState<DeployAppInfo[]>([]);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [statuses, setStatuses] = useState<Record<string, { running: boolean; pid?: number }>>({});
  const [error, setError] = useState<unknown>();
  const [probeError, setProbeError] = useState<unknown>();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DeployAppInfo>();
  const [projectType, setProjectType] = useState<DeployProjectType>('backend');
  const [logJobId, setLogJobId] = useState<string>();
  const [logApp, setLogApp] = useState<DeployAppInfo>();
  const [logContent, setLogContent] = useState<string>('');
  const [logFile, setLogFile] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [autoPath, setAutoPath] = useState(true);
  const [probing, setProbing] = useState(false);
  const [nginxSites, setNginxSites] = useState<Record<string, NginxSite[]>>({});
  const probedServersRef = useRef<Record<string, boolean>>({});
  const [probeProgress, setProbeProgress] = useState<RepoProbeProgress>();
  const [probeElapsed, setProbeElapsed] = useState(0);
  const [probeResult, setProbeResult] = useState<RepoProbeResult>();
  const [form] = Form.useForm<CreateDeployAppRequest>();
  const appName = Form.useWatch('name', form);

  const load = useCallback(() => {
    setError(undefined);
    api.deployApps().then(setApps).catch(setError);
    api.servers().then(setServers).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  // 新建时，部署/日志目录随应用名自动生成（用户手动改过则不再覆盖）
  useEffect(() => {
    if (!open || editing || !autoPath) return;
    const trimmed = (appName ?? '').trim();
    form.setFieldsValue({
      appHome: trimmed ? `/app/${trimmed}` : '/app',
      logPath: trimmed ? `/var/backend/logs/${trimmed}` : '/var/backend/logs'
    });
  }, [appName, open, editing, autoPath, form]);

  // 探测耗时计时：让用户明确知道后台仍在进行，而非界面卡住
  useEffect(() => {
    if (!probing) return;
    const start = Date.now();
    const timer = setInterval(() => setProbeElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [probing]);

  const refreshStatuses = useCallback((list: DeployAppInfo[]) => {
    list
      .filter((app) => isServerSide(app.projectType))
      .forEach((app) => {
        api.deployAppStatus(app.id)
          .then((status) => setStatuses((prev) => ({ ...prev, [app.id]: status })))
          .catch(() => undefined);
      });
  }, []);
  useEffect(() => refreshStatuses(apps), [apps, refreshStatuses]);
  useEffect(() => {
    const timer = setInterval(() => refreshStatuses(apps), 5000);
    return () => clearInterval(timer);
  }, [apps, refreshStatuses]);

  const edit = (app?: DeployAppInfo) => {
    setEditing(app);
    const type = app?.projectType ?? 'backend';
    setProjectType(type);
    form.resetFields();
    setAutoPath(true);
    setProbeResult(undefined);
    setProbeError(undefined);
    setProbeProgress(undefined);
    if (app) {
      form.setFieldsValue({ ...app });
    } else {
      form.setFieldsValue({
        projectType: type,
        serverId: 'local',
        gitBranch: 'main',
        codePath: defaultCodePath(type),
        appHome: '/app',
        logPath: '/var/backend/logs',
        springProfile: 'prod',
        pkgManager: 'pnpm',
        distDir: 'dist'
      });
    }
    setOpen(true);
  };

  // 一键自动配置：拉取仓库信息并回填表单
  const autoConfigure = async () => {
    const gitRepo = String(form.getFieldValue('gitRepo') ?? '').trim();
    if (!gitRepo) {
      message.warning('请先填写 Git 仓库地址');
      return;
    }
    setProbing(true);
    setProbeResult(undefined);
    setProbeError(undefined);
    setProbeElapsed(0);
    setProbeProgress({ stage: 'parse', label: '正在准备…', percent: 5 });
    try {
      const result = await api.probeRepoStream(
        { gitRepo, branch: form.getFieldValue('gitBranch') || undefined },
        setProbeProgress
      );
      setProbeResult(result);
      const type = result.projectType as DeployProjectType;
      const name = result.name.replace(/[^A-Za-z0-9._-]/g, '-');
      const patch: Record<string, unknown> = {
        name,
        projectType: type,
        gitRepo: result.gitRepo,
        gitBranch: result.defaultBranch || 'main',
        // 按识别出的项目类型设置代码存放目录（前端不得落到后端目录）
        codePath: defaultCodePath(type)
      };
      if (result.jdkVersion) patch.jdkVersion = result.jdkVersion;
      if (result.nodeVersion) patch.nodeVersion = result.nodeVersion;
      if (result.pkgManager) patch.pkgManager = result.pkgManager;
      if (result.pkgVersion) patch.pkgVersion = result.pkgVersion;
      if (result.distDir) patch.distDir = result.distDir;
      if (result.springProfile) patch.springProfile = result.springProfile;
      if (result.appPort > 0) patch.appPort = result.appPort;
      if (type !== 'frontend') {
        patch.logPath = `/var/backend/logs/${name}`;
      }
      form.setFieldsValue(patch as Partial<CreateDeployAppRequest>);
      setProjectType(type);
      setAutoPath(true);
      // 探测目标机上是否已手工部署过该仓库与 nginx 站点，命中则回填已有路径/端口，
      // 避免覆盖用户既有的代码目录与自定义 nginx 配置。
      let adopted = '';
      try {
        const existing = await api.probeExistingDeployment({
          gitRepo,
          serverId: String(form.getFieldValue('serverId') || 'local')
        });
        const adoptPatch: Record<string, unknown> = {};
        if (existing.codePath) adoptPatch.codePath = existing.codePath;
        if (existing.appHome) adoptPatch.appHome = existing.appHome;
        if (existing.appPort && existing.appPort > 0) adoptPatch.appPort = existing.appPort;
        if (existing.domain && existing.domain !== '_') adoptPatch.domain = existing.domain;
        if (Object.keys(adoptPatch).length > 0) {
          form.setFieldsValue(adoptPatch as Partial<CreateDeployAppRequest>);
          if (existing.codePath) setAutoPath(false);
          adopted = [existing.codePath ? `代码 ${existing.codePath}` : '',
            existing.nginxSite ? `nginx ${existing.nginxSite}` : '',
            existing.appPort ? `后端端口 ${existing.appPort}` : '']
            .filter(Boolean).join('，');
        }
      } catch {
        // 已有部署探测失败不影响仓库识别结果
      }
      message.success(adopted
        ? `已识别为${typeLabel[type]}，并发现已有部署：${adopted}，已回填`
        : `已识别为${typeLabel[type]}，请核对回填信息`);
    } catch (caught) {
      // 长诊断文本走结构化 Alert（多行 + 可复制），不用单行 toast
      setProbeError(caught);
    } finally {
      setProbing(false);
    }
  };

  const copyApp = (app: DeployAppInfo) => {
    setEditing(undefined);
    setProjectType(app.projectType);
    form.resetFields();
    setAutoPath(false);
    setProbeResult(undefined);
    setProbeProgress(undefined);
    form.setFieldsValue({ ...app, name: `${app.name}-copy` });
    setOpen(true);
  };

  const runAction = async (app: DeployAppInfo, action: string) => {
    try {
      const job = await api.deployAppAction(app.id, action);
      message.success(`已提交 ${action} 作业`);
      setLogJobId(job.id);
      setTimeout(() => refreshStatuses(apps), 1500);
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const remove = async (app: DeployAppInfo) => {
    try {
      await api.deleteDeployApp(app.id);
      message.success('已删除');
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const fetchAppLog = useCallback((app: DeployAppInfo) => {
    api.deployAppLogs(app.id, 400)
      .then((result) => { setLogFile(result.logFile); setLogContent(result.content); })
      .catch((caught: unknown) => setLogContent(caught instanceof Error ? caught.message : String(caught)));
  }, []);

  // 抽屉打开期间自动轮询最新日志
  useEffect(() => {
    if (!logApp || !autoRefresh) return;
    fetchAppLog(logApp);
    const timer = setInterval(() => fetchAppLog(logApp), 3000);
    return () => clearInterval(timer);
  }, [logApp, autoRefresh, fetchAppLog]);

  const serverName = (serverId: string) => servers.find((server) => server.id === serverId)?.name ?? serverId;

  // 读取各目标机 nginx 组件探测到的站点，用于生成应用访问 URL（含自定义监听端口）
  useEffect(() => {
    const serverIds = Array.from(new Set(apps.map((app) => app.serverId || 'local')));
    if (serverIds.length === 0) return;
    let cancelled = false;
    Promise.all(
      serverIds.map((serverId) =>
        api.components(serverId).then((components) => ({
          serverId,
          probed: Boolean(components.find((item) => item.key === 'nginx')?.state),
          sites: (components.find((item) => item.key === 'nginx')?.state?.sites ?? []) as NginxSite[]
        })).catch(() => ({ serverId, probed: true, sites: [] as NginxSite[] }))
      )
    ).then((entries) => {
      if (cancelled) return;
      setNginxSites(Object.fromEntries(entries.map(({ serverId, sites }) => [serverId, sites])));
      // 目标机 nginx 尚未探测时静默补一次，确保访问地址能取到自定义监听端口
      for (const entry of entries) {
        if (entry.probed || probedServersRef.current[entry.serverId]) continue;
        probedServersRef.current[entry.serverId] = true;
        api.componentAction('nginx', { action: 'probe' }, entry.serverId)
          .then((job) => waitForJob(job.id))
          .then(() => api.components(entry.serverId))
          .then((components) => {
            if (!cancelled) {
              setNginxSites((previous) => ({
                ...previous,
                [entry.serverId]: (components.find((item) => item.key === 'nginx')?.state?.sites ?? []) as NginxSite[]
              }));
            }
          })
          .catch(() => {});
      }
    });
    return () => { cancelled = true; };
  }, [apps]);

  const appHttpUrl = (app: DeployAppInfo): string => {
    const host = servers.find((server) => server.id === app.serverId)?.host || window.location.hostname;
    const sites = nginxSites[app.serverId || 'local'] ?? [];
    const matched = sites.find((site) =>
      (app.appHome && site.root === app.appHome) ||
      site.name === app.name ||
      site.name === `app-${app.name}` ||
      site.file === `knoshop-app-${app.name}`
    );
    const port = matched?.listen?.find((p) => p === 80 || p === 443) ?? matched?.listen?.[0] ?? 80;
    const scheme = port === 443 || matched?.ssl ? 'https' : 'http';
    const suffix = port === 80 || port === 443 ? '' : `:${port}`;
    return `${scheme}://${host}${suffix}/`;
  };

  const columns: ColumnsType<DeployAppInfo> = [
    {
      title: '应用', dataIndex: 'name',
      render: (value: string, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{value}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{typeLabel[row.projectType]}</Typography.Text>
        </Space>
      )
    },
    { title: '目标机', dataIndex: 'serverId', render: serverName },
    {
      title: 'Git', dataIndex: 'gitRepo',
      render: (value: string, row) => (
        <Typography.Text style={{ fontSize: 12 }} copyable={{ text: value }}>{value}</Typography.Text>
      )
    },
    { title: '分支', dataIndex: 'gitBranch' },
    { title: '部署目录', dataIndex: 'appHome', render: (value: string) => <Typography.Text code style={{ fontSize: 12 }}>{value || '-'}</Typography.Text> },
    {
      title: '运行状态', key: 'status', width: 110,
      render: (_: unknown, row) => {
        if (!isServerSide(row.projectType)) return <Tag>静态站点</Tag>;
        const status = statuses[row.id];
        if (!status) return <Tag>未知</Tag>;
        return status.running
          ? <Tag color="success" title={status.pid ? `PID ${status.pid}` : undefined}>运行中</Tag>
          : <Tag color="warning">未运行</Tag>;
      }
    },
    {
      title: '访问地址', key: 'url', width: 190,
      render: (_: unknown, row) => {
        const url = appHttpUrl(row);
        return <a href={url} target="_blank" rel="noreferrer">{url}</a>;
      }
    },
    {
      title: '操作', key: 'actions', width: 320,
      render: (_: unknown, row) => (
        <Space size={0} wrap>
          <Button type="link" size="small" icon={<CloudUploadOutlined />} onClick={() => runAction(row, 'deploy')}>部署</Button>
          {isServerSide(row.projectType) ? (
            <>
              <Button type="link" size="small" onClick={() => runAction(row, 'start')}>启动</Button>
              <Button type="link" size="small" danger onClick={() => runAction(row, 'stop')}>停止</Button>
              <Button type="link" size="small" onClick={() => runAction(row, 'restart')}>重启</Button>
              <Button
                type="link"
                size="small"
                icon={<FileTextOutlined />}
                onClick={() => { setLogApp(row); setLogContent(''); }}
              >
                日志
              </Button>
            </>
          ) : null}
          <Button type="link" size="small" onClick={() => runAction(row, 'nginx')}>配置 Nginx</Button>
          <Button type="link" size="small" icon={<CopyOutlined />} onClick={() => copyApp(row)}>复制</Button>
          <Button type="link" size="small" onClick={() => edit(row)}>编辑</Button>
          <Popconfirm title={`删除 ${row.name}？`} description="仅删除部署配置，不影响已部署的应用。" onConfirm={() => remove(row)}>
            <Button type="link" size="small" danger>删除</Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  const submit = async () => {
    const values = await form.validateFields();
    try {
      if (editing) await api.updateDeployApp(editing.id, values);
      else await api.createDeployApp(values);
      message.success('已保存');
      setOpen(false);
      load();
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <PageContainer
      header={{
        title: '应用部署',
        extra: [
          <Button key="reload" onClick={load}>刷新</Button>,
          <Button key="add" type="primary" onClick={() => edit()}>新建部署应用</Button>
        ]
      }}
      subTitle={`共 ${apps.length} 个应用`}
      content="Git 拉取 → 构建 → 重启（Java 后端）/ 发布静态产物（Node 前端）；部署过程见作业中心日志"
      footer={[
        <Typography.Text key="hint" type="secondary">
          提示：后端外部密钥配置放目标机 application-secret.yml（默认 APP_HOME 下）或填写自定义路径，均不进 Git。
        </Typography.Text>
      ]}
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        {error ? <AppError error={error} onRetry={load} /> : null}
        <Table<DeployAppInfo>
          rowKey="id"
          dataSource={apps}
          columns={columns}
          pagination={false}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有部署应用，点击右上角新建" /> }}
          scroll={{ x: 1100 }}
        />
        <JobLogDrawer
          jobId={logJobId}
          open={Boolean(logJobId)}
          onClose={() => { setLogJobId(undefined); load(); }}
          onChanged={load}
        />

        <Drawer
          title={logApp ? `应用日志 · ${logApp.name}` : '应用日志'}
          width={880}
          open={Boolean(logApp)}
          onClose={() => setLogApp(undefined)}
          extra={(
            <Space size={4}>
              <Button icon={<ReloadOutlined />} onClick={() => logApp && fetchAppLog(logApp)}>刷新</Button>
              <span style={{ fontSize: 12 }}>
                <Switch
                  size="small"
                  checked={autoRefresh}
                  onChange={setAutoRefresh}
                  checkedChildren="自动"
                  unCheckedChildren="手动"
                />
              </span>
            </Space>
          )}
        >
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 0 }}>
            <Typography.Text code>{logFile || '…'}</Typography.Text>（tail 最近 400 行）
          </Typography.Paragraph>
          <pre
            style={{
              background: '#101828', color: '#d5f5e3', borderRadius: 8,
              padding: 12, fontSize: 12, lineHeight: 1.6,
              maxHeight: '62vh', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all'
            }}
          >
            {logContent || '暂无日志内容'}
          </pre>
        </Drawer>

        <Modal
          title={editing ? `编辑部署应用：${editing.name}` : '新建部署应用'}
          open={open}
          onCancel={() => setOpen(false)}
          onOk={submit}
          width={640}
          destroyOnHidden
        >
          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
            onValuesChange={(changed) => {
              if ('appHome' in changed || 'logPath' in changed) setAutoPath(false);
            }}
          >
            {!editing && (
              <Form.Item label="Git 仓库地址" extra="填写地址后点「一键自动配置」，自动识别项目类型、名称、版本与端口">
                <Space.Compact style={{ width: '100%' }}>
                  <Form.Item name="gitRepo" noStyle rules={[{ required: true }]}>
                    <Input placeholder="https://gitee.com/your-org/your-repo.git" />
                  </Form.Item>
                  <Button type="primary" icon={<ThunderboltOutlined />} loading={probing} onClick={autoConfigure}>
                    一键自动配置
                  </Button>
                </Space.Compact>
              </Form.Item>
            )}
            {!editing && probing && (
              <Alert
                type="info"
                showIcon
                icon={<LoadingOutlined />}
                style={{ marginBottom: 16 }}
                message={`一键自动配置进行中（${probeProgress?.percent ?? 5}%）`}
                description={
                  <Space direction="vertical" size={6} style={{ width: '100%' }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {probeProgress?.label || '正在准备…'} · 已耗时 {probeElapsed} 秒；
                      首次拉取或网络不通时可能等待 1–2 分钟
                    </Typography.Text>
                    <Progress
                      percent={probeProgress?.percent ?? 5}
                      size="small"
                      status="active"
                      showInfo={false}
                    />
                  </Space>
                }
              />
            )}
            {!editing && Boolean(probeError) && (
              <ErrorDetailAlert
                title="一键自动配置失败"
                error={probeError}
                onClose={() => setProbeError(undefined)}
              />
            )}
            {editing && (
              <Form.Item name="gitRepo" label="Git 仓库" rules={[{ required: true }]}>
                <Input placeholder="https://gitee.com/your-org/your-repo.git" />
              </Form.Item>
            )}
            {probeResult && (
              <Alert
                type="success"
                showIcon
                style={{ marginBottom: 16 }}
                message={`识别结果：${typeLabel[probeResult.projectType as DeployProjectType] || probeResult.projectType}`}
                description={
                  <Space direction="vertical" size={2} style={{ width: '100%' }}>
                    <span>{probeResult.name}{probeResult.description ? ` — ${probeResult.description}` : ''}</span>
                    {probeResult.evidence.length > 0 && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        依据：{probeResult.evidence.join('；')}
                      </Typography.Text>
                    )}
                    {probeResult.note && (
                      <Typography.Text type="warning" style={{ fontSize: 12 }}>{probeResult.note}</Typography.Text>
                    )}
                    {probeResult.credentialRequired && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        已使用 Git 配置中的凭据；私有仓库拉取将自动鉴权。
                      </Typography.Text>
                    )}
                  </Space>
                }
              />
            )}
            <Space size={16} style={{ display: 'flex' }}>
              <Form.Item name="name" label="应用名称" rules={[{ required: true }]} style={{ flex: 1 }}>
                <Input placeholder="例如：ink-gauge-server" />
              </Form.Item>
              <Form.Item name="projectType" label="项目类型" rules={[{ required: true }]} style={{ width: 160 }}>
                <Select
                  disabled={Boolean(editing)}
                  onChange={(value: DeployProjectType) => {
                    setProjectType(value);
                    const current = String(form.getFieldValue('codePath') ?? '');
                    if (current.startsWith('/data/codes/')) {
                      form.setFieldValue('codePath', defaultCodePath(value));
                    }
                  }}
                  options={[
                    { value: 'backend', label: 'Java 后端' },
                    { value: 'kotlin', label: 'Kotlin 后端' },
                    { value: 'go', label: 'Go 服务' },
                    { value: 'python', label: 'Python 服务' },
                    { value: 'node-service', label: 'Node 服务' },
                    { value: 'frontend', label: 'Node 前端（静态站点）' }
                  ]}
                />
              </Form.Item>
            </Space>
            <Form.Item name="serverId" label="目标服务器" rules={[{ required: true }]}>
              <Select
                options={servers.map((server) => ({ value: server.id, label: server.kind === 'local' ? `${server.name}（本机）` : server.name }))}
              />
            </Form.Item>
            <Space size={16} style={{ display: 'flex' }}>
              <Form.Item name="gitBranch" label="分支" style={{ width: 160 }}>
                <Input placeholder="main" />
              </Form.Item>
              <Form.Item name={['codePath']} label="代码存放父目录" style={{ flex: 1 }}>
                <Input placeholder="/data/codes/backend" />
              </Form.Item>
            </Space>
            <Form.Item name="appHome" label={isServerSide(projectType) ? '应用部署目录' : '部署目录（Nginx root）'} rules={[{ required: true }]}>
              <Input placeholder="/app" />
            </Form.Item>
            <Form.Item name="domain" label="域名 / IP（Nginx server_name，留空匹配所有）">
              <Input placeholder="api.example.com 或 1.2.3.4" />
            </Form.Item>

            {isServerSide(projectType) ? (
              <>
                <Form.Item name="logPath" label="日志目录" style={{ maxWidth: 420 }}>
                  <Input placeholder="/var/backend/logs" />
                </Form.Item>
                {isJavaType(projectType) ? (
                  <>
                    <Space size={16} style={{ display: 'flex' }}>
                      <Form.Item name="springProfile" label="Spring 运行环境" style={{ width: 200 }}>
                        <Input placeholder="prod" />
                      </Form.Item>
                      <Form.Item name="appConfigFile" label="外部配置文件路径（可选，application-secret.yml 等，不进 Git）" style={{ flex: 1 }}>
                        <Input placeholder="/app/your-app/application-secret.yml" />
                      </Form.Item>
                    </Space>
                    <Space size={16} style={{ display: 'flex' }}>
                      <Form.Item name="jvmXms" label="JVM 初始堆" style={{ width: 140 }}>
                        <Input placeholder="留空用 JVM 默认" />
                      </Form.Item>
                      <Form.Item name="jvmXmx" label="JVM 最大堆" style={{ width: 140 }}>
                        <Input placeholder="留空用 JVM 默认" />
                      </Form.Item>
                      <Form.Item name="javaHome" label="JAVA_HOME（可选）" style={{ flex: 1 }}>
                        <Input placeholder="/usr/lib/jvm/temurin-21" />
                      </Form.Item>
                    </Space>
                    <Form.Item name="jvmExtraOpts" label="JVM 额外参数">
                      <Input placeholder="-XX:+UseG1GC -XX:+HeapDumpOnOutOfMemoryError" />
                    </Form.Item>
                    <Collapse
                      ghost
                      items={[{
                        key: 'more',
                        label: '更多配置（JDK 版本与构建镜像）',
                        children: (
                          <>
                            <Space size={16} style={{ display: 'flex' }}>
                              <Form.Item name="jdkVersion" label="JDK 版本" style={{ width: 140 }}>
                                <Input placeholder="如 21 / 26" />
                              </Form.Item>
                              <Form.Item name="gradleMirror" label="Gradle 发行版镜像" style={{ width: 180 }}>
                                <Select allowClear placeholder="默认官网" options={gradleMirrorOptions} />
                              </Form.Item>
                              <Form.Item name="javaRepoMirror" label="依赖仓库镜像" style={{ width: 200 }}>
                                <Select allowClear placeholder="默认 Maven Central" options={javaRepoMirrorOptions} />
                              </Form.Item>
                            </Space>
                            <Typography.Paragraph type="secondary" style={{ marginBottom: 0, fontSize: 12 }}>
                              JDK 版本留空用目标机 java；指定后若目标机缺失会自动安装对应版本 Temurin（JAVA_HOME 引用）。镜像仅对 Gradle/Maven 构建生效。
                            </Typography.Paragraph>
                          </>
                        )
                      }]}
                    />
                  </>
                ) : isNodeService(projectType) ? (
                  <>
                    <Space size={16} style={{ display: 'flex' }}>
                      <Form.Item name="pkgManager" label="包管理器" style={{ width: 160 }}>
                        <Select options={[
                          { value: 'npm', label: 'npm' },
                          { value: 'pnpm', label: 'pnpm' },
                          { value: 'yarn', label: 'yarn' }
                        ]} />
                      </Form.Item>
                      <Form.Item name="nodeHome" label="Node 路径（可选）" style={{ flex: 1 }}>
                        <Input placeholder="/usr/local" />
                      </Form.Item>
                    </Space>
                    <Collapse
                      ghost
                      items={[{
                        key: 'more',
                        label: '更多配置（Node / 包管理器版本与镜像）',
                        children: (
                          <>
                            <Space size={16} style={{ display: 'flex' }} wrap>
                              <Form.Item name="nodeVersion" label="Node 版本" style={{ width: 160 }}>
                                <Input placeholder="如 20.19.0" />
                              </Form.Item>
                              <Form.Item name="pkgVersion" label="pnpm/yarn 版本" style={{ width: 160 }}>
                                <Input placeholder="如 10.12.1" />
                              </Form.Item>
                              <Form.Item name="npmRegistryMirror" label="npm registry 镜像" style={{ width: 200 }}>
                                <Select allowClear placeholder="默认 npm 官方源" options={npmRegistryMirrorOptions} />
                              </Form.Item>
                            </Space>
                            <Typography.Paragraph type="secondary" style={{ marginBottom: 0, fontSize: 12 }}>
                              Node 服务约定：仓库需含 package.json 且提供 start 脚本；deploy 时自动安装依赖、执行 build（若存在），随后以 PORT=应用端口 守护运行 npm run start。
                            </Typography.Paragraph>
                          </>
                        )
                      }]}
                    />
                  </>
                ) : (
                  <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                    {projectType === 'go'
                      ? 'Go 服务约定：仓库根目录需含 go.mod；deploy 时自动 go build 产出 ${APP_HOME}/<应用名> 二进制并以环境变量 PORT=应用端口 启动。'
                      : 'Python 服务约定：仓库根目录需含 requirements.txt（可选）与入口脚本 main.py / app.py / run.py / manage.py；deploy 时自动 pip 安装依赖后守护入口脚本。'}
                  </Typography.Paragraph>
                )}
                <Form.Item
                  name="appPort"
                  label="应用监听端口（Nginx 反向代理目标）"
                  extra="填写后可通过“配置 Nginx”一键生成反向代理站点（含 WebSocket）"
                >
                  <InputNumber min={1} max={65535} style={{ width: 220 }} placeholder="例如 8080" />
                </Form.Item>
              </>
            ) : (
              <>
                <Space size={16} style={{ display: 'flex' }}>
                  <Form.Item name="pkgManager" label="包管理器" style={{ width: 160 }}>
                    <Select options={[
                      { value: 'pnpm', label: 'pnpm' },
                      { value: 'npm', label: 'npm' },
                      { value: 'yarn', label: 'yarn' }
                    ]} />
                  </Form.Item>
                  <Form.Item name="distDir" label="构建输出目录" style={{ flex: 1 }}>
                    <Input placeholder="dist" />
                  </Form.Item>
                </Space>
                <Form.Item name="nodeHome" label="Node 路径（可选，留空用系统默认）">
                  <Input placeholder="/usr/local" />
                </Form.Item>
                <Collapse
                  ghost
                  items={[{
                    key: 'more',
                    label: '更多配置（Node / 包管理器版本与镜像）',
                    children: (
                      <>
                        <Space size={16} style={{ display: 'flex' }} wrap>
                          <Form.Item name="nodeVersion" label="Node 版本" style={{ width: 160 }}>
                            <Input placeholder="如 22.14.0" />
                          </Form.Item>
                          <Form.Item name="pkgVersion" label="pnpm/yarn 版本" style={{ width: 160 }}>
                            <Input placeholder="如 10.12.1" />
                          </Form.Item>
                          <Form.Item name="npmRegistryMirror" label="npm registry 镜像" style={{ width: 200 }}>
                            <Select allowClear placeholder="默认 npm 官方源" options={npmRegistryMirrorOptions} />
                          </Form.Item>
                        </Space>
                        <Typography.Paragraph type="secondary" style={{ marginBottom: 0, fontSize: 12 }}>
                          版本留空用目标机已有；缺失时自动安装（Node 经 PATH 前置引用，pnpm/yarn 经 npm -g 安装）。npm 镜像对包管理器与项目依赖安装同时生效。
                        </Typography.Paragraph>
                      </>
                    )
                  }]}
                />
              </>
            )}
          </Form>
        </Modal>
      </Space>
    </PageContainer>
  );
}
