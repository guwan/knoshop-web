import { useCallback, useEffect, useState } from 'react';
import { App, Button, Collapse, Empty, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { CloudUploadOutlined, CopyOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { CreateDeployAppRequest, DeployAppInfo, DeployMirrorChoice, DeployProjectType, ServerInfo } from '../../types';
import { api } from '../../services/api';
import { AppError } from '../../components/AppError';
import { JobLogDrawer } from '../../components/JobLogDrawer';

const typeLabel: Record<DeployProjectType, string> = { backend: 'Java 后端', kotlin: 'Kotlin 后端', frontend: 'Node 前端' };
const isServerSide = (type: DeployProjectType) => type !== 'frontend';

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
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DeployAppInfo>();
  const [projectType, setProjectType] = useState<DeployProjectType>('backend');
  const [logJobId, setLogJobId] = useState<string>();
  const [autoPath, setAutoPath] = useState(true);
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
    if (app) {
      form.setFieldsValue({ ...app });
    } else {
      form.setFieldsValue({
        projectType: type,
        serverId: 'local',
        gitBranch: 'main',
        codePath: type === 'backend' ? '/data/codes/backend' : '/data/codes/frontend',
        appHome: '/app',
        logPath: '/var/backend/logs',
        springProfile: 'prod',
        pkgManager: 'pnpm',
        distDir: 'dist'
      });
    }
    setOpen(true);
  };

  const copyApp = (app: DeployAppInfo) => {
    setEditing(undefined);
    setProjectType(app.projectType);
    form.resetFields();
    setAutoPath(false);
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

  const serverName = (serverId: string) => servers.find((server) => server.id === serverId)?.name ?? serverId;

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
      title: '操作', key: 'actions', width: 320,
      render: (_: unknown, row) => (
        <Space size={0} wrap>
          <Button type="link" size="small" icon={<CloudUploadOutlined />} onClick={() => runAction(row, 'deploy')}>部署</Button>
          {isServerSide(row.projectType) ? (
            <>
              <Button type="link" size="small" onClick={() => runAction(row, 'start')}>启动</Button>
              <Button type="link" size="small" danger onClick={() => runAction(row, 'stop')}>停止</Button>
              <Button type="link" size="small" onClick={() => runAction(row, 'restart')}>重启</Button>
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
            <Space size={16} style={{ display: 'flex' }}>
              <Form.Item name="name" label="应用名称" rules={[{ required: true }]} style={{ flex: 1 }}>
                <Input placeholder="例如：tongkey-backend" />
              </Form.Item>
              <Form.Item name="projectType" label="项目类型" rules={[{ required: true }]} style={{ width: 160 }}>
                <Select
                  disabled={Boolean(editing)}
                  onChange={(value: DeployProjectType) => setProjectType(value)}
                  options={[
                    { value: 'backend', label: 'Java 后端' },
                    { value: 'kotlin', label: 'Kotlin 后端' },
                    { value: 'frontend', label: 'Node 前端' }
                  ]}
                />
              </Form.Item>
            </Space>
            <Form.Item name="serverId" label="目标服务器" rules={[{ required: true }]}>
              <Select
                options={servers.map((server) => ({ value: server.id, label: server.kind === 'local' ? `${server.name}（本机）` : server.name }))}
              />
            </Form.Item>
            <Form.Item name="gitRepo" label="Git 仓库" rules={[{ required: true }]}>
              <Input placeholder="https://github.com/your-org/your-repo.git" />
            </Form.Item>
            <Space size={16} style={{ display: 'flex' }}>
              <Form.Item name="gitBranch" label="分支" style={{ width: 160 }}>
                <Input placeholder="main" />
              </Form.Item>
              <Form.Item name={['codePath']} label="代码存放父目录" style={{ flex: 1 }}>
                <Input placeholder="/data/codes/backend" />
              </Form.Item>
            </Space>
            <Form.Item name="appHome" label={projectType === 'backend' || projectType === 'kotlin' ? '应用部署目录' : '部署目录（Nginx root）'} rules={[{ required: true }]}>
              <Input placeholder="/app" />
            </Form.Item>
            <Form.Item name="domain" label="域名 / IP（Nginx server_name，留空匹配所有）">
              <Input placeholder="api.example.com 或 1.2.3.4" />
            </Form.Item>

            {isServerSide(projectType) ? (
              <>
                <Space size={16} style={{ display: 'flex' }}>
                  <Form.Item name="logPath" label="日志目录" style={{ flex: 1 }}>
                    <Input placeholder="/var/backend/logs" />
                  </Form.Item>
                  <Form.Item name="springProfile" label="Spring 运行环境" style={{ width: 200 }}>
                    <Input placeholder="prod" />
                  </Form.Item>
                </Space>
                <Form.Item name="appConfigFile" label="外部配置文件路径（可选，application-secret.yml 等，不进 Git）">
                  <Input placeholder="/app/your-app/application-secret.yml" />
                </Form.Item>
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
                <Form.Item
                  name="appPort"
                  label="应用监听端口（Nginx 反向代理目标）"
                  extra="填写后可通过“配置 Nginx”一键生成反向代理站点（含 WebSocket）"
                >
                  <InputNumber min={1} max={65535} style={{ width: 220 }} placeholder="例如 8080" />
                </Form.Item>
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
