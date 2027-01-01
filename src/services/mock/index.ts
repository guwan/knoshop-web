/** 纯前端 Mock API：契约与 realApi 完全一致，不发起任何网络请求。 */
import type {
  AlertEvent,
  AlertHistory,
  AgentStatusInfo,
  AppSettings,
  ComponentActionRequest,
  ComponentConfigV2,
  ComponentConfigView,
  ComponentSchemaV2,
  ComponentUpdateCheck,
  ConfigHistoryInfo,
  CreateDeployAppRequest,
  CreateJobRequest,
  CreateServerRequest,
  CurrentUser,
  CustomPackInfo,
  DeployAppInfo,
  DeployAppStatus,
  GitCredentialView,
  InstalledComponentVersion,
  JobInfo,
  LogEvent,
  ManagedComponent,
  MonitorRules,
  MonitorSummary,
  OverviewTrendPoint,
  PackDetail,
  PackSummary,
  ProxyCheckResult,
  ProxyStatus,
  ProxyToggleRequest,
  RepoProbeProgress,
  ExistingDeploymentProbe,
  RepoProbeRequest,
  RepoProbeResult,
  SaveComponentConfigRequest,
  SaveCustomPackRequest,
  SaveGitCredentialRequest,
  ServerInfo,
  ServerOverview,
  SetupStatus,
  SslCertInfo,
  CreateSslCertRequest,
  SystemInfo,
  TestServerDraftRequest,
  TestServerResult
} from '../../types';
import { currentServerId, nowIso, RequestError, setCurrentServerId } from '../shared';
import { DEMO_PACK_YAML, DEMO_VERSIONS, type DemoState } from './seed';
import { getStore, type JobPlan, type JobPlanStep, type JobResumeInfo } from './store';

// 惰性初始化：模块顶层不产生副作用，生产构建可完整摇掉整个 Mock 模块。
let storeRef: ReturnType<typeof getStore> | undefined;
function mockStore(): ReturnType<typeof getStore> {
  if (!storeRef) storeRef = getStore();
  return storeRef;
}

const snapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const configKey = (serverId: string, key: string): string => `${serverId}:${key}`;
const makeId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function notFound(what: string): never {
  throw new RequestError('KSH-4040', `Demo 环境中未找到：${what}`, 404);
}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) notFound(what);
  return value as T;
}

function componentOf(state: DemoState, key: string, serverId: string): ManagedComponent {
  return need(
    (state.components[serverId] ?? []).find((item) => item.key === key),
    `组件 ${key} @ ${serverId}`
  );
}

// ---------- 模拟作业脚本 ----------

const packStepLabels = ['环境检查', '下载安装包', '安装依赖', '配置服务'];

function packSteps(packCode: string, version?: string): JobPlanStep[] {
  const target = version ? `${packCode} ${version}` : packCode;
  return packStepLabels.map((label, index) => ({
    key: `step-${index + 1}`,
    label,
    logs: [
      [`[${String(index + 1).padStart(2, '0')}] ${label}: ${target}`],
      ...(index === 0 ? [['>>> 目标系统 Ubuntu 24.04 / x86_64'] as [string]] : []),
      ...(index === 2 ? [['>>> 写入状态到内存演示存储'] as [string]] : [])
    ]
  }));
}

function step(key: string, label: string, lines: string[]): JobPlanStep {
  return { key, label, logs: lines.map((line): [string] => [line]) };
}

function actionSteps(label: string, target: string): JobPlanStep[] {
  return [
    step('prepare', '参数校验', [`>>> ${label} ${target}`]),
    step('execute', '执行操作', [`>>> 正在应用 ${label}`, `>>> ${target} 已更新`]),
    step('verify', '结果验证', ['>>> 状态校验通过'])
  ];
}

const FAILING_PACKS = new Set(['mysql', 'mariadb']);

function applyPackInstall(state: DemoState, serverId: string, packCode: string, version?: string): void {
  const componentKeys: Record<string, string> = {
    nginx: 'nginx', node: 'node', java: 'jdk', git: 'git', redis: 'redis',
    docker: 'docker', python: 'python', security: 'fail2ban', toolbox: 'git', standard: 'shell'
  };
  const key = componentKeys[packCode];
  if (!key) return;
  const component = (state.components[serverId] ?? []).find((item) => item.key === key);
  if (!component) return;
  const componentVersion = version ?? component.state?.version;
  component.state = {
    installed: true,
    version: componentVersion,
    path: component.state?.path,
    running: Boolean(component.state?.running),
    detail: '由服务包市场安装（Demo）',
    checkedAt: nowIso()
  };
  if ((key === 'node' || key === 'jdk') && componentVersion) {
    const existing = state.installedVersions[configKey(serverId, key)] ?? [];
    if (!existing.some((entry) => entry.version === componentVersion)) {
      existing.push({
        version: componentVersion,
        installPath: `/opt/knoshop/${key}/${componentVersion}`,
        source: 'demo-catalog',
        isActive: true,
        isDefault: false,
        installedAt: nowIso()
      });
    }
    state.installedVersions[configKey(serverId, key)] = existing;
  }
  syncOverview(state, serverId);
}

function applyComponentAction(
  state: DemoState,
  serverId: string,
  key: string,
  action: string,
  params: Record<string, string> | undefined
): void {
  const component = (state.components[serverId] ?? []).find((item) => item.key === key);
  if (!component) return;
  const current = component.state ?? { installed: false };
  const p = params ?? {};
  switch (action) {
    case 'install':
    case 'switch-version':
    case 'use':
      component.state = {
        ...current,
        installed: true,
        version: p.version || current.version,
        running: current.running,
        detail: `${action}（Demo）`,
        checkedAt: nowIso()
      };
      if ((key === 'node' || key === 'jdk') && p.version) {
        const list = state.installedVersions[configKey(serverId, key)] ?? [];
        if (!list.some((entry) => entry.version === p.version)) {
          list.push({
            version: p.version,
            installPath: `/opt/knoshop/${key}/${p.version}`,
            source: 'demo-catalog',
            isActive: true,
            isDefault: false,
            installedAt: nowIso()
          });
        }
        list.forEach((entry) => { entry.isActive = entry.version === p.version; });
        state.installedVersions[configKey(serverId, key)] = list;
      }
      break;
    case 'uninstall':
      component.state = { ...current, installed: false, running: false, detail: '已卸载（Demo）', checkedAt: nowIso() };
      break;
    case 'start':
      component.state = { ...current, installed: true, running: true, checkedAt: nowIso() };
      break;
    case 'stop':
      component.state = { ...current, running: false, checkedAt: nowIso() };
      break;
    case 'enable':
    case 'disable':
      component.state = { ...current, running: action === 'enable', checkedAt: nowIso() };
      break;
    case 'select':
      if (p.shell) {
        component.config = { ...component.config, shell: p.shell };
        const cfg = state.configs[configKey(serverId, key)] ?? { schemaVersion: 2 };
        state.configs[configKey(serverId, key)] = { ...cfg, shell: p.shell };
      }
      component.state = { ...current, version: p.shell || current.version, checkedAt: nowIso() };
      break;
    case 'default':
      if (p.version) {
        const list = state.installedVersions[configKey(serverId, key)] ?? [];
        list.forEach((entry) => { entry.isDefault = entry.version === p.version; });
        state.installedVersions[configKey(serverId, key)] = list;
      }
      break;
    case 'remove-version':
      if (p.version) {
        state.installedVersions[configKey(serverId, key)] =
          (state.installedVersions[configKey(serverId, key)] ?? []).filter((entry) => entry.version !== p.version);
      }
      break;
    case 'probe':
    case 'restart':
    case 'render':
    case 'configure':
    case 'allow-port':
    case 'deny-ip':
    case 'ban-ip':
    case 'unban-ip':
    case 'set-option':
    case 'enable-site':
    case 'disable-site':
    case 'delete-site':
      component.state = { ...current, checkedAt: nowIso() };
      break;
    default:
      component.state = { ...current, checkedAt: nowIso() };
  }
  syncOverview(state, serverId);
}

function syncOverview(state: DemoState, serverId: string): void {
  const overview = state.overview[serverId];
  if (!overview) return;
  const components = state.components[serverId] ?? [];
  overview.componentCount = components.length;
  overview.installedCount = components.filter((item) => item.state?.installed).length;
  overview.runningJobCount = state.jobs.filter(
    (job) => job.serverId === serverId && ['queued', 'running'].includes(job.status)
  ).length;
  overview.failedJobCount = state.jobs.filter((job) => job.serverId === serverId && job.status === 'failed').length;
  overview.checkedAt = nowIso();
}

function newJob(
  serverId: string,
  packCode: string,
  steps: JobPlanStep[],
  success: boolean,
  apply?: (state: DemoState) => void,
  error?: string,
  resumeInfo?: JobResumeInfo,
  result?: Record<string, unknown>
): JobInfo {
  return mockStore().createJob({
    jobId: makeId('job'), serverId, packCode, steps, success, apply, error, resumeInfo, result
  });
}

// ---------- 配置 schema（与执行体 catalog 的 schema_v2_for 对齐） ----------

function configSchemaFor(key: string): ComponentSchemaV2 {
  if (key === 'node' || key === 'jdk') {
    return {
      schemaVersion: 2,
      groups: [{ key: 'general', label: '版本设置' }],
      fields: [
        { key: 'version', label: '当前版本', type: 'text', required: true, help: '安装或切换到该版本' },
        {
          key: 'defaultVersion',
          label: key === 'jdk' ? '默认 JDK 版本' : '默认 Node 版本',
          type: 'text',
          help: key === 'jdk' ? '未指定版本时使用的 JDK 特性；由多版本管理使用' : '未指定版本时使用的 Node 版本；由多版本管理使用'
        }
      ]
    };
  }
  if (key === 'shell') {
    return {
      schemaVersion: 2,
      groups: [{ key: 'general', label: '解释器' }],
      fields: [{
        key: 'shell', label: '解释器', type: 'select', default: 'bash',
        help: '内置服务包与应用部署脚本固定使用 bash，避免脚本语法不兼容',
        options: [
          { value: 'bash', label: 'bash（默认）' }, { value: 'sh', label: 'sh' },
          { value: 'dash', label: 'dash' }, { value: 'zsh', label: 'zsh' },
          { value: 'fish', label: 'fish（回退 sh 执行作业脚本）' }
        ]
      }]
    };
  }
  if (key === 'journald') {
    return {
      schemaVersion: 2,
      groups: [{ key: 'general', label: '日志策略' }],
      fields: [
        {
          key: 'storage', label: '存储模式', type: 'select', required: true, default: 'auto',
          options: [
            { value: 'auto', label: '自动（跟随系统）' },
            { value: 'persistent', label: '持久化（重启保留）' },
            { value: 'volatile', label: '仅内存（重启丢失）' }
          ]
        },
        { key: 'compress', label: '压缩历史日志', type: 'boolean', default: true },
        { key: 'forwardToSyslog', label: '转发到 syslog', type: 'boolean', default: true },
        { key: 'maxUse', label: '日志占用上限', type: 'size', default: '1G', help: '如 1G / 500M；留空使用系统默认' },
        { key: 'keepDays', label: '保留天数', type: 'number', default: 30, help: '0 表示不限制' }
      ]
    };
  }
  if (key === 'ufw' || key === 'firewalld') {
    return {
      schemaVersion: 2,
      groups: [{ key: 'general', label: '防火墙规则' }],
      fields: [
        { key: 'port', label: '端口', type: 'text', default: '8080' },
        { key: 'ip', label: key === 'ufw' ? 'IP / CIDR' : 'IP', type: 'text', default: '192.168.1.10' }
      ]
    };
  }
  if (key === 'fail2ban') {
    return {
      schemaVersion: 2,
      groups: [{ key: 'general', label: '防护参数' }],
      fields: [
        { key: 'ip', label: 'IP', type: 'text', default: '1.2.3.4' },
        { key: 'jail', label: 'Jail', type: 'text', default: 'sshd', help: '默认 sshd' },
        {
          key: 'option', label: '参数', type: 'select', default: 'bantime',
          options: [
            { value: 'bantime', label: 'bantime（封禁秒数）' },
            { value: 'maxretry', label: 'maxretry（最大重试）' },
            { value: 'findtime', label: 'findtime（统计窗口）' }
          ]
        },
        { key: 'value', label: '参数值', type: 'text', default: '3600' }
      ]
    };
  }
  return { schemaVersion: 2, groups: [], fields: [] };
}

/** 生成仅用于预览与 diff 的演示配置文本，不落盘。 */
function demoConfigText(key: string, config: ComponentConfigV2): string {
  const lines = [
    `# managed by knoshop: component=${key} site=demo generated_at=${nowIso()}`,
    ''
  ];
  for (const [field, value] of Object.entries(config)) {
    if (field === 'schemaVersion') continue;
    lines.push(value === undefined ? '' : `${field} = ${JSON.stringify(value)}`);
  }
  return `${lines.join('\n')}\n`;
}

const currentConfigText = (state: DemoState, serverId: string, key: string): string =>
  demoConfigText(key, state.configs[configKey(serverId, key)] ?? { schemaVersion: 2 });

/** 与后端 PATCH /api/settings 对齐：扁平字段写入嵌套 notify/monitor，密钥只标记是否已配置。 */
function applyFlatSettings(settings: AppSettings, data: Record<string, unknown>): void {
  const value = (key: string): string | undefined => {
    const raw = data[key];
    return typeof raw === 'string' ? raw : undefined;
  };
  const bool = (key: string): boolean | undefined => {
    const raw = data[key];
    return typeof raw === 'boolean' ? raw : undefined;
  };
  const number = (key: string): number | undefined => {
    const raw = data[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
  };

  const port = number('port');
  if (port !== undefined) settings.server.port = port;
  const catalogBaseUrl = value('catalogBaseUrl');
  if (catalogBaseUrl !== undefined) settings.catalog.baseUrl = catalogBaseUrl;
  const cacheTtlSeconds = number('cacheTtlSeconds');
  if (cacheTtlSeconds !== undefined) settings.catalog.cacheTtlSeconds = cacheTtlSeconds;
  const sessionTtlHours = number('sessionTtlHours');
  if (sessionTtlHours !== undefined) settings.security.sessionTtlHours = sessionTtlHours;
  if (bool('allowRemoteWithoutTls') !== undefined) settings.security.allowRemoteWithoutTls = bool('allowRemoteWithoutTls')!;
  const scriptsBaseUrl = value('scriptsBaseUrl');
  if (scriptsBaseUrl !== undefined) settings.scripts.baseUrl = scriptsBaseUrl;
  const scriptsRef = value('scriptsRef');
  if (scriptsRef !== undefined) settings.scripts.ref = scriptsRef;
  const mirrors = settings.mirrors ?? { gradle: 'official', javaRepo: 'official', npmRegistry: 'official' };
  const gradleMirror = value('gradleMirror');
  const javaRepoMirror = value('javaRepoMirror');
  const npmRegistryMirror = value('npmRegistryMirror');
  if (gradleMirror !== undefined) mirrors.gradle = gradleMirror as typeof mirrors.gradle;
  if (javaRepoMirror !== undefined) mirrors.javaRepo = javaRepoMirror as typeof mirrors.javaRepo;
  if (npmRegistryMirror !== undefined) mirrors.npmRegistry = npmRegistryMirror as typeof mirrors.npmRegistry;
  settings.mirrors = mirrors;

  if (data.notify && typeof data.notify === 'object') {
    settings.notify = { ...settings.notify, ...(data.notify as Partial<AppSettings['notify']>) };
  }
  if (data.monitor && typeof data.monitor === 'object') {
    settings.monitor = { ...settings.monitor, ...(data.monitor as AppSettings['monitor']) };
  }
  const notify = settings.notify;
  const webhookUrl = value('notifyWebhookUrl');
  const webhookKind = value('notifyWebhookKind');
  if (webhookUrl !== undefined) notify.webhookUrl = webhookUrl;
  if (webhookKind !== undefined) notify.webhookKind = webhookKind as AppSettings['notify']['webhookKind'];
  if (bool('notifyJobEvents') !== undefined) notify.jobEvents = bool('notifyJobEvents')!;
  if (bool('notifyAlertEvents') !== undefined) notify.alertEvents = bool('notifyAlertEvents')!;

  const email = notify.email;
  const emailHost = value('notifyEmailSmtpHost');
  const emailPort = number('notifyEmailSmtpPort');
  const emailUser = value('notifyEmailSmtpUser');
  const emailPassword = value('notifyEmailSmtpPassword');
  const emailSecurity = value('notifyEmailSmtpSecurity');
  const emailFrom = value('notifyEmailFrom');
  const emailTo = value('notifyEmailTo');
  if (emailHost !== undefined) email.smtpHost = emailHost;
  if (emailPort !== undefined) email.smtpPort = emailPort;
  if (emailUser !== undefined) email.smtpUser = emailUser;
  if (emailPassword !== undefined && emailPassword.trim() !== '') email.smtpPasswordConfigured = true;
  if (bool('notifyEmailSmtpPasswordClear')) email.smtpPasswordConfigured = false;
  if (emailSecurity !== undefined) email.smtpSecurity = emailSecurity as AppSettings['notify']['email']['smtpSecurity'];
  if (emailFrom !== undefined) email.from = emailFrom;
  if (emailTo !== undefined) email.to = emailTo;

  const dingtalk = notify.dingtalk;
  const dingtalkUrl = value('notifyDingtalkWebhookUrl');
  const dingtalkSecret = value('notifyDingtalkSecret');
  if (dingtalkUrl !== undefined) dingtalk.webhookUrl = dingtalkUrl;
  if (dingtalkSecret !== undefined && dingtalkSecret.trim() !== '') dingtalk.secretConfigured = true;
  if (bool('notifyDingtalkSecretClear')) dingtalk.secretConfigured = false;

  const sms = notify.sms;
  const smsProvider = value('notifySmsProvider');
  const smsUrl = value('notifySmsWebhookUrl');
  const smsSid = value('notifySmsAccountSid');
  const smsToken = value('notifySmsAuthToken');
  const smsApiKey = value('notifySmsApiKey');
  const smsFrom = value('notifySmsFrom');
  const smsTo = value('notifySmsTo');
  if (smsProvider !== undefined) sms.provider = smsProvider as AppSettings['notify']['sms']['provider'];
  if (smsUrl !== undefined) sms.webhookUrl = smsUrl;
  if (smsSid !== undefined) sms.accountSid = smsSid;
  if (smsToken !== undefined && smsToken.trim() !== '') sms.authTokenConfigured = true;
  if (smsApiKey !== undefined && smsApiKey.trim() !== '') sms.apiKeyConfigured = true;
  if (bool('notifySmsSecretsClear')) {
    sms.authTokenConfigured = false;
    sms.apiKeyConfigured = false;
  }
  if (smsFrom !== undefined) sms.from = smsFrom;
  if (smsTo !== undefined) sms.to = smsTo;

  const rules = settings.monitor;
  const monitorEnabled = bool('monitorEnabled');
  const monitorDown = bool('monitorServerDown');
  if (monitorEnabled !== undefined) rules.enabled = monitorEnabled;
  if (monitorDown !== undefined) rules.serverDown = monitorDown;
  const monitorNumbers: Record<string, keyof AppSettings['monitor']> = {
    monitorIntervalSeconds: 'intervalSeconds',
    monitorSslExpiryDays: 'sslExpiryDays',
    monitorCpuPercent: 'cpuPercent',
    monitorMemPercent: 'memPercent',
    monitorDiskPercent: 'diskPercent',
    monitorCooldownSeconds: 'cooldownSeconds'
  };
  for (const [field, target] of Object.entries(monitorNumbers)) {
    const next = number(field);
    if (next !== undefined) {
      (rules as unknown as Record<string, number>)[target as string] = next;
    }
  }
}

// ---------- Mock API 实现 ----------

export function createMockApi() {
  const probeRepoOnce = (data: RepoProbeRequest): RepoProbeResult => {
    const match = /^https?:\/\/([^/]+)\/([^/]+)\/([^/.#?]+)/.exec(data.gitRepo);
    const host = match?.[1] ?? 'github.com';
    const name = match?.[3] ?? 'demo-app';
    const isFrontend = /web|ui|front|site/i.test(name);
    return {
      gitRepo: data.gitRepo,
      host,
      provider: host.includes('gitee') ? 'Gitee' : 'GitHub',
      name,
      description: `Demo 探测结果：${name}`,
      defaultBranch: data.branch || 'main',
      projectType: isFrontend ? 'frontend' : 'backend',
      jdkVersion: isFrontend ? '' : '21',
      nodeVersion: isFrontend ? '22.14.0' : '',
      pkgManager: isFrontend ? 'pnpm' : '',
      pkgVersion: isFrontend ? '9.15.0' : '',
      distDir: isFrontend ? 'dist' : '',
      springProfile: isFrontend ? '' : 'prod',
      appPort: isFrontend ? 3000 : 8080,
      evidence: ['Demo 规则推断：包名与默认分支', '未连接外部 Git 服务'],
      source: 'demo-heuristic',
      note: '演示仓库探测，未发起网络请求',
      credentialRequired: false
    };
  };
  return {
    setupStatus: async (): Promise<SetupStatus> => ({ initialized: mockStore().state().initialized }),

    init: async (data: { username: string; password: string; token?: string }): Promise<CurrentUser> => {
      mockStore().update((state) => {
        state.initialized = true;
        state.currentUser = { ...state.currentUser, username: data.username || 'demo' };
      });
      return snapshot(mockStore().state().currentUser);
    },

    login: async (data: { username: string; password: string }): Promise<CurrentUser> => {
      if (!data.username || !data.password) {
        throw new RequestError('KSH-4220', 'Demo 登录需要填写账号与密码', 422);
      }
      mockStore().update((state) => {
        state.currentUser = { ...state.currentUser, username: data.username };
      });
      return snapshot(mockStore().state().currentUser);
    },

    logout: async (): Promise<{ ok: boolean }> => ({ ok: true }),
    me: async (): Promise<CurrentUser> => snapshot(mockStore().state().currentUser),

    changePassword: async (): Promise<{ ok: boolean }> => ({ ok: true }),

    servers: async (): Promise<ServerInfo[]> => snapshot(mockStore().state().servers),

    createServer: async (data: CreateServerRequest): Promise<ServerInfo> => {
      const server: ServerInfo = {
        id: makeId('srv'),
        name: data.name,
        kind: data.kind,
        host: data.host ?? '127.0.0.1',
        port: data.port ?? 22,
        username: data.username ?? 'root',
        authType: data.authType ?? 'none',
        sudoMode: data.sudoMode ?? 'nopasswd',
        hostKeyFp: data.hostKeyFp,
        status: 'online',
        fingerprint: { family: 'ubuntu', version: '24.04', arch: 'x86_64' },
        tags: data.tags ?? [],
        createdAt: nowIso()
      };
      mockStore().update((state) => {
        state.servers.push(server);
        state.components[server.id] = snapshot(state.components.local ?? []);
        state.overview[server.id] = {
          serverId: server.id,
          hostname: data.name,
          os: server.fingerprint!,
          componentCount: state.components[server.id].length,
          installedCount: state.components[server.id].filter((item) => item.state?.installed).length,
          runningJobCount: 0,
          failedJobCount: 0,
          checkedAt: nowIso()
        };
        state.overviewHistory[server.id] = [];
      });
      return snapshot(server);
    },

    updateServer: async (id: string, data: Partial<CreateServerRequest>): Promise<ServerInfo> => {
      const server = need(mockStore().state().servers.find((item) => item.id === id), `服务器 ${id}`);
      mockStore().update(() => {
        Object.assign(server, data);
        delete (server as unknown as Record<string, unknown>).secret;
      });
      return snapshot(server);
    },

    deleteServer: async (id: string): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        state.servers = state.servers.filter((item) => item.id !== id);
        delete state.components[id];
        delete state.overview[id];
        delete state.overviewHistory[id];
      });
      if (currentServerId() === id && typeof localStorage !== 'undefined') setCurrentServerId('local');
      return { ok: true };
    },

    testServer: async (id: string): Promise<TestServerResult> => {
      const server = need(mockStore().state().servers.find((item) => item.id === id), `服务器 ${id}`);
      mockStore().update(() => {
        server.status = 'online';
        server.lastCheckedAt = nowIso();
      });
      return {
        ok: true,
        latencyMs: 18 + id.length * 3,
        fingerprint: server.fingerprint ?? { family: 'ubuntu', version: '24.04', arch: 'x86_64' },
        hostKeyFp: server.hostKeyFp ?? 'SHA256:demo-generated-fingerprint',
        sudoAvailable: true
      };
    },

    testServerDraft: async (data: TestServerDraftRequest): Promise<TestServerResult> => {
      if (!data.host?.trim()) throw new RequestError('KSH-4000', '请先填写主机地址', 400);
      return {
        ok: true,
        latencyMs: 20 + data.host.length * 3,
        fingerprint: { family: 'ubuntu', version: '24.04', arch: 'x86_64' },
        hostKeyFp: data.hostKeyFp ?? 'SHA256:demo-generated-fingerprint',
        sudoAvailable: true
      };
    },

    agentStatus: async (id: string): Promise<AgentStatusInfo> => ({
      serverId: id,
      expectedVersion: '0.2.4',
      expectedProtocol: 2,
      status: 'healthy',
      version: '0.2.4',
      protocol: 2,
      arch: 'x86_64',
      path: '/usr/local/bin/knoshop-agent',
      nginxVersion: 'nginx/1.24.0',
      nginxAvailableDir: '/etc/nginx',
      detail: 'agent 版本与协议一致，doctor 通过'
    }),

    repairAgent: async (id: string): Promise<JobInfo> => newJob(
      id,
      '__agent_repair',
      [{ key: 'agent-repair', label: '探测并修复 Agent', logs: [
        ['校验 Agent 版本', 'info'],
        ['执行 Agent doctor 自检', 'info'],
        ['Agent 就绪', 'info']
      ] }],
      true,
      undefined,
      undefined,
      undefined,
      { version: '0.2.4', protocol: 2 }
    ),

    packs: async (serverId = currentServerId()): Promise<PackSummary[]> => {
      void serverId;
      return snapshot(mockStore().state().packs);
    },

    pack: async (code: string, serverId = currentServerId()): Promise<PackDetail> => {
      void serverId;
      const pack = need(mockStore().state().packs.find((item) => item.code === code), `服务包 ${code}`);
      return {
        ...snapshot(pack),
        script: { repo: 'knoshop-demo', ref: 'v0.4.0', path: 'packs/standard/install.sh', sha256: 'demo-sha256' },
        os: { family: 'ubuntu', version: '24.04', arch: 'x86_64', matched: 'exact' }
      };
    },

    packYaml: async (code: string): Promise<{ yaml: string }> => {
      const custom = mockStore().state().customPacks.find((item) => item.code === code);
      return { yaml: custom?.yaml ?? DEMO_PACK_YAML(code) };
    },

    packVersions: async (item: string): Promise<string[]> => snapshot(DEMO_VERSIONS[item] ?? []),

    saveCustomPack: async (data: SaveCustomPackRequest): Promise<CustomPackInfo> => {
      const now = nowIso();
      const existing = mockStore().state().customPacks.find((item) => item.code === data.code);
      const custom: CustomPackInfo = existing
        ? { ...existing, yaml: data.yaml, updatedAt: now }
        : { id: makeId('cp'), code: data.code, name: data.code, yaml: data.yaml, createdAt: now, updatedAt: now };
      mockStore().update((state) => {
        if (existing) Object.assign(existing, custom);
        else state.customPacks.push(custom);
        const summary: PackSummary = {
          code: custom.code, name: custom.name, description: '用户自定义包（Demo）',
          items: [{ key: custom.code, version: '1.0.0', method: 'apt', source: 'demo-catalog', alternatives: [] }],
          custom: true, customId: custom.id
        };
        const index = state.packs.findIndex((item) => item.code === custom.code);
        if (index >= 0) state.packs[index] = summary;
        else state.packs.push(summary);
      });
      return snapshot(custom);
    },

    deleteCustomPack: async (id: string): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        const custom = state.customPacks.find((item) => item.id === id);
        state.customPacks = state.customPacks.filter((item) => item.id !== id);
        if (custom) state.packs = state.packs.filter((item) => item.code !== custom.code);
      });
      return { ok: true };
    },

    jobs: async (): Promise<JobInfo[]> => snapshot(mockStore().state().jobs),

    job: async (id: string): Promise<JobInfo> => snapshot(need(mockStore().state().jobs.find((item) => item.id === id), `作业 ${id}`)),

    logs: async (id: string, after = 0): Promise<LogEvent[]> =>
      snapshot((mockStore().state().logs[id] ?? []).filter((line) => line.seq > after)),

    createJob: async (data: CreateJobRequest): Promise<JobInfo> => {
      const fail = FAILING_PACKS.has(data.packCode);
      const version = Object.values(data.overrides ?? {})[0];
      return newJob(
        data.serverId,
        data.packCode,
        packSteps(data.packCode, version),
        !fail,
        (state) => { if (!fail) applyPackInstall(state, data.serverId, data.packCode, version); },
        fail ? `Demo 预设失败场景：${data.packCode} 依赖冲突` : undefined,
        { kind: 'pack', serverId: data.serverId, target: data.packCode, version }
      );
    },

    cancelJob: async (id: string): Promise<JobInfo> => mockStore().cancelJob(id),

    deployApps: async (): Promise<DeployAppInfo[]> => snapshot(mockStore().state().deployApps),

    createDeployApp: async (data: CreateDeployAppRequest): Promise<DeployAppInfo> => {
      const now = nowIso();
      const app: DeployAppInfo = {
        ...data,
        id: makeId('app'),
        gitBranch: data.gitBranch ?? 'main',
        codePath: data.codePath ?? `/srv/apps/${data.name}`,
        appHome: data.appHome ?? `/opt/knoshop/apps/${data.name}`,
        createdAt: now,
        updatedAt: now
      };
      mockStore().update((state) => {
        state.deployApps.push(app);
        state.deployStatus[app.id] = { running: false };
        state.deployLogs[app.id] = '(no recent output)';
      });
      return snapshot(app);
    },

    updateDeployApp: async (id: string, data: CreateDeployAppRequest): Promise<DeployAppInfo> => {
      const app = need(mockStore().state().deployApps.find((item) => item.id === id), `应用 ${id}`);
      mockStore().update(() => { Object.assign(app, data, { updatedAt: nowIso() }); });
      return snapshot(app);
    },

    deleteDeployApp: async (id: string): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        state.deployApps = state.deployApps.filter((item) => item.id !== id);
        delete state.deployStatus[id];
        delete state.deployLogs[id];
      });
      return { ok: true };
    },

    deployAppAction: async (id: string, action: string): Promise<JobInfo> => {
      const app = need(mockStore().state().deployApps.find((item) => item.id === id), `应用 ${id}`);
      const steps = action === 'deploy'
        ? [
            step('clone', '拉取 Git 仓库', [`>>> git clone ${app.gitRepo}`, `>>> checkout ${app.gitBranch || 'main'}`]),
            step('deps', '安装依赖', ['>>> 依赖解析完成（Demo）']),
            step('build', '构建应用', ['>>> build successful']),
            step('publish', '发布并启动', ['>>> 服务已启动'])
          ]
        : actionSteps(action, app.name);
      return newJob(
        app.serverId,
        `deploy:${app.id}:${action}`,
        steps,
        true,
        (state) => {
          const status = state.deployStatus[app.id] ?? { running: false };
          if (action === 'stop') state.deployStatus[app.id] = { running: false };
          else if (action === 'start' || action === 'restart' || action === 'deploy') {
            state.deployStatus[app.id] = { running: true, pid: status.pid ?? 31000 + app.id.length };
          }
          state.deployLogs[app.id] = [
            `${nowIso()} INFO action=${action} app=${app.name}`,
            ...(state.deployLogs[app.id] ?? '').split('\n').slice(0, 20)
          ].join('\n');
        },
        undefined,
        { kind: 'deploy', serverId: app.serverId, target: app.id, action }
      );
    },

    deployAppStatus: async (id: string): Promise<DeployAppStatus> =>
      snapshot(mockStore().state().deployStatus[id] ?? { running: false }),

    deployAppLogs: async (id: string, lines = 200): Promise<{ logFile: string; content: string }> => ({
      logFile: `/var/log/knoshop/${id}.log`,
      content: (mockStore().state().deployLogs[id] ?? '').split('\n').slice(-lines).join('\n')
    }),

    probeRepo: async (data: RepoProbeRequest): Promise<RepoProbeResult> => probeRepoOnce(data),
    probeExistingDeployment: async (): Promise<ExistingDeploymentProbe> => ({ listen: [] }),

    probeRepoStream: async (
      data: RepoProbeRequest,
      onProgress: (progress: RepoProbeProgress) => void
    ): Promise<RepoProbeResult> => {
      const stages: RepoProbeProgress[] = [
        { stage: 'parse', label: '正在解析 Git 仓库地址…', percent: 10 },
        { stage: 'api', label: '正在请求平台 API 获取仓库信息…', percent: 30 },
        { stage: 'infer', label: '正在分析项目结构与版本…', percent: 88 },
        { stage: 'done', label: '识别完成', percent: 100 }
      ];
      for (const stage of stages) {
        onProgress(stage);
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      return probeRepoOnce(data);
    },

    gitCredentials: async (): Promise<GitCredentialView[]> => snapshot(mockStore().state().gitCredentials),

    saveGitCredential: async (data: SaveGitCredentialRequest): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        const existing = state.gitCredentials.find((item) => item.host === data.host);
        const view: GitCredentialView = {
          host: data.host, provider: data.provider, username: data.username,
          hasToken: Boolean(data.token), updatedAt: nowIso()
        };
        if (existing) Object.assign(existing, view);
        else state.gitCredentials.push(view);
      });
      return { ok: true };
    },

    deleteGitCredential: async (host: string): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        state.gitCredentials = state.gitCredentials.filter((item) => item.host !== host);
      });
      return { ok: true };
    },

    components: async (serverId = currentServerId()): Promise<ManagedComponent[]> =>
      snapshot(mockStore().state().components[serverId] ?? []),

    component: async (key: string, serverId = currentServerId()): Promise<ManagedComponent> =>
      snapshot(componentOf(mockStore().state(), key, serverId)),

    componentVersions: async (item: string): Promise<string[]> => snapshot(DEMO_VERSIONS[item] ?? []),

    installedComponentVersions: async (key: string, serverId = currentServerId()): Promise<InstalledComponentVersion[]> =>
      snapshot(mockStore().state().installedVersions[configKey(serverId, key)] ?? []),

    checkComponentUpdate: async (key: string, serverId = currentServerId()): Promise<ComponentUpdateCheck> => {
      const component = componentOf(mockStore().state(), key, serverId);
      const candidates = DEMO_VERSIONS[key] ?? [];
      const latest = candidates[0];
      const installed = component.state?.version;
      return {
        key,
        installedVersion: installed,
        latestVersion: latest,
        upToDate: latest ? installed === latest : undefined,
        source: 'demo-catalog',
        note: latest ? undefined : '该组件由系统包管理器提供，无版本候选'
      };
    },

    componentAction: async (
      key: string,
      data: ComponentActionRequest,
      serverId = currentServerId()
    ): Promise<JobInfo> => {
      const state = mockStore().state();
      const component = componentOf(state, key, serverId);
      const target = data.params?.version || data.params?.port || data.params?.ip || data.params?.shell || component.name;
      const configureText = data.action === 'configure' ? currentConfigText(state, serverId, key) : undefined;
      return newJob(
        serverId,
        `${key}:${data.action}`,
        actionSteps(component.name, target),
        true,
        (next) => {
          applyComponentAction(next, serverId, key, data.action, data.params);
          if (configureText) {
            const live = (next.components[serverId] ?? []).find((item) => item.key === key);
            if (live) live.state = { ...(live.state ?? { installed: false }), configText: configureText };
          }
        },
        undefined,
        { kind: 'component', serverId, target: key, action: data.action, params: data.params, configText: configureText },
        configureText ? { configText: configureText } : undefined
      );
    },

    saveComponentConfig: async (
      key: string,
      data: SaveComponentConfigRequest,
      serverId = currentServerId()
    ): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        const component = componentOf(state, key, serverId);
        component.config = { ...component.config, ...data.config };
        const cfg = state.configs[configKey(serverId, key)] ?? { schemaVersion: 2 };
        state.configs[configKey(serverId, key)] = { ...cfg, ...data.config } as ComponentConfigV2;
      });
      return { ok: true };
    },

    componentConfigView: async (key: string, serverId = currentServerId()): Promise<ComponentConfigView> => {
      const state = mockStore().state();
      const component = componentOf(state, key, serverId);
      return {
        key,
        schema: configSchemaFor(key),
        config: snapshot(state.configs[configKey(serverId, key)] ?? { schemaVersion: 2 }),
        state: snapshot(component.state),
        source: 'builtin'
      };
    },

    saveComponentConfigV2: async (
      key: string,
      config: ComponentConfigV2,
      serverId = currentServerId()
    ): Promise<{ ok: boolean }> => {
      mockStore().update((state) => {
        state.configs[configKey(serverId, key)] = snapshot(config);
        state.configHistory.unshift({
          id: makeId('hist'), serverId, componentKey: key, config: snapshot(config),
          createdBy: state.currentUser.username, createdAt: nowIso()
        });
        state.configHistory = state.configHistory.slice(0, 100);
      });
      return { ok: true };
    },

    renderComponentConfig: async (key: string, serverId = currentServerId()): Promise<JobInfo> => {
      const configText = currentConfigText(mockStore().state(), serverId, key);
      return newJob(
        serverId, `${key}:render`, actionSteps('渲染配置', key), true,
        undefined, undefined,
        { kind: 'component', serverId, target: key, action: 'render', configText },
        { configText }
      );
    },

    componentConfigHistory: async (
      key: string,
      serverId = currentServerId(),
      limit = 50
    ): Promise<ConfigHistoryInfo[]> =>
      snapshot(
        mockStore().state().configHistory
          .filter((item) => item.serverId === serverId && item.componentKey === key)
          .slice(0, limit)
      ),

    rollbackComponentConfig: async (
      key: string,
      id: string,
      serverId = currentServerId()
    ): Promise<JobInfo> => {
      const entry = need(
        mockStore().state().configHistory.find((item) => item.id === id && item.serverId === serverId),
        `配置历史 ${id}`
      );
      const configText = demoConfigText(key, entry.config);
      return newJob(
        serverId, `${key}:rollback`, actionSteps('回滚配置', key), true,
        (state) => {
          state.configs[configKey(serverId, key)] = snapshot(entry.config);
          const component = (state.components[serverId] ?? []).find((item) => item.key === key);
          if (component) component.state = { ...(component.state ?? { installed: false }), configText, checkedAt: nowIso() };
          state.configHistory.unshift({
            id: makeId('hist'), serverId, componentKey: key, config: snapshot(entry.config),
            createdBy: state.currentUser.username, createdAt: nowIso()
          });
          state.configHistory = state.configHistory.slice(0, 100);
        },
        undefined,
        { kind: 'component', serverId, target: key, action: 'rollback', configText },
        { configText }
      );
    },

    overview: async (serverId = currentServerId()): Promise<ServerOverview> => {
      const state = mockStore().state();
      syncOverview(state, serverId);
      return snapshot(need(state.overview[serverId], `服务器概况 ${serverId}`));
    },

    overviewHistory: async (serverId = currentServerId(), points = 60): Promise<OverviewTrendPoint[]> =>
      snapshot((mockStore().state().overviewHistory[serverId] ?? []).slice(-points)),

    overviewProbe: async (serverId = currentServerId()): Promise<JobInfo> =>
      newJob(serverId, 'overview:probe', actionSteps('采集资源指标', serverId), true, (state) => {
        const overview = state.overview[serverId];
        if (!overview) return;
        overview.checkedAt = nowIso();
        const history = state.overviewHistory[serverId] ?? [];
        history.push({
          ts: nowIso(),
          load1: overview.load1,
          memUsedMb: overview.memUsedMb,
          memTotalMb: overview.memTotalMb,
          diskUsedGb: overview.diskUsedGb,
          diskTotalGb: overview.diskTotalGb
        });
        state.overviewHistory[serverId] = history.slice(-120);
      }),

    systemInfo: async (): Promise<SystemInfo> => ({
      family: 'ubuntu', version: '24.04', arch: 'x86_64',
      hostname: 'knoshop-demo', knoshopVersion: '0.4.0-demo', port: 8899,
      uptimeSeconds: 60 * 60 * 24 * 12
    }),

    settings: async (): Promise<AppSettings> => snapshot(mockStore().state().settings),

    updateSettings: async (data: Record<string, unknown>): Promise<{ ok: boolean; restartRequired: boolean }> => {
      const beforePort = mockStore().state().settings.server.port;
      mockStore().update((state) => {
        applyFlatSettings(state.settings, data);
      });
      return { ok: true, restartRequired: mockStore().state().settings.server.port !== beforePort };
    },

    applyAllMirrors: async (data: Record<string, unknown>): Promise<{ ok: boolean; updated: number }> => {
      mockStore().update((state) => {
        state.settings = {
          ...state.settings,
          mirrors: {
            ...(state.settings.mirrors ?? { gradle: 'official', javaRepo: 'official', npmRegistry: 'official' }),
            ...(data as NonNullable<AppSettings['mirrors']>)
          }
        };
      });
      return { ok: true, updated: Object.keys(data).length || 3 };
    },

    sslCerts: async (serverId = currentServerId()): Promise<SslCertInfo[]> =>
      snapshot(mockStore().state().sslCerts.filter((item) => item.serverId === serverId)),

    createSslCert: async (data: CreateSslCertRequest): Promise<JobInfo> => {
      const cert: SslCertInfo = {
        id: makeId('cert'),
        serverId: data.serverId,
        domain: data.domain,
        ca: data.ca,
        email: data.email,
        appPort: data.appPort ?? 443,
        autoRenew: data.autoRenew ?? true,
        createdAt: nowIso()
      };
      mockStore().update((state) => { state.sslCerts.push(cert); });
      return newJob(
        data.serverId, `ssl:create:${data.domain}`, actionSteps('申请证书', data.domain), true,
        (state) => {
          const target = state.sslCerts.find((item) => item.id === cert.id);
          if (target) {
            target.certPath = `/etc/letsencrypt/live/${data.domain}/fullchain.pem`;
            target.expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
            target.issuer = data.ca === 'letsencrypt' ? "Let's Encrypt" : 'ZeroSSL';
            target.lastCheckedAt = nowIso();
          }
        },
        undefined,
        {
          kind: 'ssl', action: 'create', serverId: data.serverId, certId: cert.id,
          domain: data.domain, ca: data.ca, appPort: data.appPort
        }
      );
    },

    sslCertAction: async (id: string, action: string, data?: Record<string, unknown>): Promise<JobInfo> => {
      const cert = need(mockStore().state().sslCerts.find((item) => item.id === id), `证书 ${id}`);
      return newJob(
        cert.serverId, `ssl:${action}:${cert.domain}`, actionSteps(action, cert.domain), true,
        (state) => {
          const target = state.sslCerts.find((item) => item.id === id);
          if (!target) return;
          if (action === 'toggle-renew') target.autoRenew = !target.autoRenew;
          if (action === 'renew') target.expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
          target.lastCheckedAt = nowIso();
          if (action === 'nginx-config' && data?.appPort) target.appPort = Number(data.appPort);
        },
        undefined,
        {
          kind: 'ssl', action, serverId: cert.serverId, certId: cert.id,
          appPort: data?.appPort ? Number(data.appPort) : undefined
        }
      );
    },

    patchSslCert: async (id: string, data: { autoRenew: boolean }): Promise<{ ok: boolean }> => {
      const cert = need(mockStore().state().sslCerts.find((item) => item.id === id), `证书 ${id}`);
      mockStore().update(() => { cert.autoRenew = data.autoRenew; });
      return { ok: true };
    },

    deleteSslCert: async (id: string): Promise<{ ok: boolean }> => {
      mockStore().update((state) => { state.sslCerts = state.sslCerts.filter((item) => item.id !== id); });
      return { ok: true };
    },

    proxyStatus: async (): Promise<ProxyStatus> => snapshot(mockStore().state().proxy),

    proxyToggle: async (data: ProxyToggleRequest): Promise<JobInfo> =>
      newJob(data.serverId || currentServerId(), 'proxy:toggle', actionSteps('应用网络代理', data.action), true, (state) => {
        state.proxy.envOn = data.action === 'on';
        if (data.host) state.proxy.host = data.host;
        if (data.port) state.proxy.port = String(data.port);
        if (data.bypass) state.proxy.bypass = data.bypass;
        state.proxy.applied = nowIso();
        state.proxy.httpProxy = `http://${state.proxy.host}:${state.proxy.port}`;
        state.proxy.modules.forEach((module) => {
          module.configured = data.action === 'on' ? module.name !== 'docker' : false;
        });
      }, undefined, {
        kind: 'proxy', action: data.action, host: data.host, port: data.port, bypass: data.bypass
      }),

    proxyCheck: async (data: { host: string; port: number }): Promise<ProxyCheckResult> => ({
      ok: true,
      proxyUrl: `http://${data.host}:${data.port}`,
      code: 200,
      error: null
    }),

    testNotify: async (channel: string): Promise<{ ok: boolean; channel: string }> => {
      const notify = mockStore().state().settings.notify;
      const configured =
        channel === 'webhook'
          ? Boolean(notify.webhookUrl.trim())
          : channel === 'dingtalk'
            ? Boolean(notify.dingtalk.webhookUrl.trim())
            : channel === 'email'
              ? Boolean(notify.email.smtpHost.trim() && notify.email.to.trim())
              : channel === 'sms'
                ? Boolean(notify.sms.to.trim())
                : false;
      if (!configured) {
        throw new RequestError('KSH-4220', `Demo 中未配置「${channel}」渠道，无法发送测试通知`, 422);
      }
      return { ok: true, channel };
    },

    monitorStatus: async (limit = 50): Promise<{
      enabled: boolean;
      rules: MonitorRules;
      firing: number;
      alerts: AlertEvent[];
      history: AlertHistory[];
    }> => {
      const state = mockStore().state();
      const alerts = snapshot(state.monitor.alerts);
      return {
        enabled: state.monitor.rules.enabled,
        rules: snapshot(state.monitor.rules),
        firing: alerts.filter((alert) => alert.status === 'firing').length,
        alerts,
        history: snapshot(state.monitor.history.slice(0, limit))
      };
    },

    monitorCheck: async (): Promise<MonitorSummary> => {
      const state = mockStore().state();
      const servers = state.servers;
      const alerts = state.monitor.alerts.filter((alert) => alert.status === 'firing');
      mockStore().update((next) => {
        next.monitor.alerts = next.monitor.alerts.map((alert) =>
          alert.status === 'firing' ? { ...alert, lastSeenAt: nowIso() } : alert
        );
        next.monitor.history.unshift({
          id: makeId('alert-hist'), alertKey: 'monitor.check', kind: 'manual',
          serverId: 'local', title: '手动检查完成（Demo 模拟）',
          message: `已检查 ${servers.length} 台服务器与 ${state.sslCerts.length} 张证书。`,
          severity: 'info', status: 'resolved', createdAt: nowIso()
        });
        next.monitor.history = next.monitor.history.slice(0, 200);
      });
      return {
        serversChecked: servers.length,
        serversOnline: servers.filter((server) => server.status === 'online').length,
        certsChecked: state.sslCerts.length,
        resourceChecks: servers.length * 3,
        alertsFiring: alerts.length,
        alertsStarted: 0,
        alertsResolved: 0
      };
    },

    monitorAlerts: async (): Promise<{ alerts: AlertEvent[] }> => ({
      alerts: snapshot(mockStore().state().monitor.alerts)
    }),

    monitorHistory: async (limit = 50): Promise<{ history: AlertHistory[] }> => ({
      history: snapshot(mockStore().state().monitor.history.slice(0, limit))
    })
  };
}

/** 模拟 SSE：先回放已产生的日志，再订阅后续事件；返回句柄仅暴露 close()。 */
export function streamMockJobLogs(
  jobId: string,
  onLog: (line: LogEvent) => void,
  onState: (state: { status: string }) => void
): { close(): void } {
  const unsubscribe = mockStore().subscribe(jobId, (event) => {
    if (event.kind === 'log') onLog(event.event);
    else onState({ status: event.status });
  });
  for (const line of mockStore().state().logs[jobId] ?? []) onLog(line);
  const job = mockStore().state().jobs.find((item) => item.id === jobId);
  if (job) onState({ status: job.status });
  let closed = false;
  return {
    close: () => {
      if (closed) return;
      closed = true;
      unsubscribe();
    }
  };
}
