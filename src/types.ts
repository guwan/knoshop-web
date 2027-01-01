/** 四侧共享的 DTO、枚举与错误码。禁止在此引入任何运行时依赖。 */

export const KSHOP_ERROR_CODES = {
  UNAUTHORIZED: 'KSH-4010',
  FORBIDDEN: 'KSH-4030',
  NOT_FOUND: 'KSH-4040',
  CONFLICT: 'KSH-4090',
  VALIDATION: 'KSH-4220',
  RATE_LIMITED: 'KSH-4290',
  TARGET_UNREACHABLE: 'KSH-3201',
  HOST_KEY_CHANGED: 'KSH-3202',
  UNSUPPORTED_OS: 'KSH-4404',
  SCRIPT_CHECKSUM: 'KSH-4512',
  JOB_LOCKED: 'KSH-5201',
  CATALOG_UNAVAILABLE: 'KSH-5301'
} as const;

export type KshopErrorCode = (typeof KSHOP_ERROR_CODES)[keyof typeof KSHOP_ERROR_CODES];

export interface ApiErrorBody {
  code: KshopErrorCode | string;
  message: string;
  details?: Record<string, unknown>;
  traceId?: string;
}

export type OsFamily = 'ubuntu' | 'debian' | 'rhel' | 'centos' | 'alpine';
export type Arch = 'x86_64' | 'arm64' | 'any';
export type InstallMethod = 'apt' | 'yum' | 'apk' | 'tarball' | 'binary' | 'bundled';
export type MatchMode = 'exact' | 'fallback-version' | 'fallback-arch' | 'unsupported';

export interface OsFingerprint {
  family: string;
  version: string;
  arch: string;
}

export interface ResolvedItem {
  key: string;
  version: string;
  method: InstallMethod;
  source: string;
  package?: string;
  vendor?: string;
  alternatives: string[];
  notes?: string;
}

export interface ResolvedScript {
  repo: string;
  ref: string;
  path: string;
  sha256: string;
}

export interface ResolveRequest {
  osFamily: string;
  osVersion: string;
  arch: string;
  packCode: string;
  overrides?: Record<string, string>;
}

export interface ResolveResponse {
  traceId: string;
  os: OsFingerprint & { matched: MatchMode; fromVersion?: string };
  pack: { code: string; name: string; description?: string };
  items: ResolvedItem[];
  script: ResolvedScript;
  cached?: boolean;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type StepStatus = 'pending' | 'running' | 'succeeded' | 'skipped' | 'failed';

export interface JobStep {
  id: string;
  jobId: string;
  seq: number;
  key: string;
  label: string;
  status: StepStatus;
  startedAt?: string;
  finishedAt?: string;
}

export interface JobInfo {
  id: string;
  serverId: string;
  packCode: string;
  status: JobStatus;
  params: Record<string, unknown>;
  exitCode?: number;
  error?: string;
  createdBy: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  steps: JobStep[];
  result?: Record<string, unknown>;
}

export interface CreateJobRequest {
  serverId: string;
  packCode: string;
  overrides?: Record<string, string>;
}

export interface LogEvent {
  seq: number;
  stream: 'stdout' | 'stderr';
  line: string;
  ts: string;
  level?: 'info' | 'warn' | 'error';
}

export interface StateEvent {
  status: JobStatus;
  step?: string;
  label?: string;
}

/** 统一 Agent 进度事件（同步命令与异步作业共用）。 */
export interface ProgressEvent {
  percent: number;
  current?: number;
  total?: number;
  label: string;
}

export interface InstallEvent {
  package: string;
  manager: string;
  version?: string;
  status: string;
  detail?: string;
}

export interface ConfigureEvent {
  component: string;
  target: string;
  path: string;
  status: string;
  checksum?: string;
  detail?: string;
}

export type ServerKind = 'local' | 'ssh';
export type AuthType = 'none' | 'password' | 'privateKey';

export interface ServerInfo {
  id: string;
  name: string;
  kind: ServerKind;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  sudoMode: 'none' | 'nopasswd' | 'password';
  hostKeyFp?: string;
  status: 'unknown' | 'online' | 'offline';
  lastCheckedAt?: string;
  fingerprint?: OsFingerprint;
  tags: string[];
  createdAt: string;
}

export interface CreateServerRequest {
  name: string;
  kind: ServerKind;
  host?: string;
  port?: number;
  username?: string;
  authType?: AuthType;
  secret?: string;
  sudoMode?: ServerInfo['sudoMode'];
  hostKeyFp?: string;
  tags?: string[];
}

export interface TestServerResult {
  ok: boolean;
  latencyMs: number;
  fingerprint?: OsFingerprint;
  hostKeyFp?: string;
  sudoAvailable: boolean;
  error?: string;
}

export interface TestServerDraftRequest extends Partial<CreateServerRequest> {
  /** 编辑已有服务器时传入；secret 留空则回退该服务器的已保存凭据 */
  id?: string;
}

export interface AgentStatusInfo {
  serverId: string;
  expectedVersion: string;
  expectedProtocol: number;
  status: 'healthy' | 'outdated' | 'missing' | 'unhealthy';
  version?: string;
  protocol?: number;
  arch?: string;
  path?: string;
  nginxVersion?: string;
  nginxAvailableDir?: string;
  detail?: string;
}

export interface PackSummary {
  code: string;
  name: string;
  description?: string;
  items: ResolvedItem[];
  unresolved?: boolean;
  /** 用户自定义包（可编辑/删除）；内置包仅可复制 */
  custom?: boolean;
  customId?: string;
}

export interface CustomPackInfo {
  id: string;
  code: string;
  name: string;
  description?: string;
  yaml: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveCustomPackRequest {
  code: string;
  yaml: string;
}

export interface PackDetail extends PackSummary {
  script: ResolvedScript;
  os: ResolveResponse['os'];
}

export interface SetupStatus {
  initialized: boolean;
}

export interface InitRequest {
  username: string;
  password: string;
  token?: string;
}

export interface LoginRequest {
  username: string;
  password: string;
  remember?: boolean;
}

export interface CurrentUser {
  id: string;
  username: string;
  role: string;
  createdAt: string;
}

export interface SystemInfo extends OsFingerprint {
  hostname: string;
  knoshopVersion: string;
  port: number;
  uptimeSeconds: number;
}

export type NotifyWebhookKind =
  | 'raw' | 'wecom' | 'dingtalk' | 'feishu'
  | 'slack' | 'discord' | 'telegram' | 'ntfy' | 'pushover';

/** 通知配置视图：密钥只回传是否已配置，绝不回显明文。 */
export interface NotifySettingsView {
  webhookUrl: string;
  webhookKind: NotifyWebhookKind;
  jobEvents: boolean;
  alertEvents: boolean;
  email: {
    smtpHost: string;
    smtpPort: number;
    smtpUser: string;
    smtpPasswordConfigured: boolean;
    smtpSecurity: 'none' | 'starttls' | 'tls' | '';
    from: string;
    to: string;
  };
  dingtalk: { webhookUrl: string; secretConfigured: boolean };
  sms: {
    provider: 'twilio' | 'webhook' | '';
    webhookUrl: string;
    accountSid: string;
    authTokenConfigured: boolean;
    apiKeyConfigured: boolean;
    from: string;
    to: string;
  };
}

export interface MonitorRules {
  enabled: boolean;
  intervalSeconds: number;
  serverDown: boolean;
  sslExpiryDays: number;
  cpuPercent: number;
  memPercent: number;
  diskPercent: number;
  cooldownSeconds: number;
}

export interface AlertEvent {
  key: string;
  kind: string;
  serverId: string;
  title: string;
  message: string;
  severity: 'critical' | 'warning' | 'info' | string;
  status: 'firing' | 'resolved';
  firstSeenAt: string;
  lastSeenAt: string;
  lastNotifiedAt: string;
  resolvedAt: string;
}

export interface AlertHistory {
  id: string;
  alertKey: string;
  kind: string;
  serverId: string;
  title: string;
  message: string;
  severity: string;
  status: 'firing' | 'resolved';
  createdAt: string;
}

export interface MonitorSummary {
  serversChecked: number;
  serversOnline: number;
  certsChecked: number;
  resourceChecks: number;
  alertsFiring: number;
  alertsStarted: number;
  alertsResolved: number;
}

export interface AppSettings {
  server: { host: string; port: number; publicUrl: string };
  catalog: { baseUrl: string; timeoutMs: number; cacheTtlSeconds: number; offlineFallback: boolean };
  scripts: { baseUrl: string; ref: string; verifySha256: boolean };
  security: { sessionTtlHours: number; loginRateLimit: string; allowRemoteWithoutTls: boolean };
  notify: NotifySettingsView;
  monitor: MonitorRules;
  mirrors?: { gradle: DeployMirrorChoice; javaRepo: DeployMirrorChoice; npmRegistry: DeployMirrorChoice };
}

export type SslCa = 'letsencrypt' | 'zerossl';

export interface SslCertInfo {
  id: string;
  serverId: string;
  domain: string;
  ca: SslCa;
  email: string;
  appPort: number;
  autoRenew: boolean;
  certPath?: string;
  expiresAt?: string;
  issuer?: string;
  lastCheckedAt?: string;
  lastJobId?: string;
  createdAt: string;
}

export interface CreateSslCertRequest {
  serverId: string;
  domain: string;
  ca: SslCa;
  email: string;
  eabKid?: string;
  eabHmacKey?: string;
  appPort?: number;
  autoRenew?: boolean;
}

export type DeployProjectType = 'backend' | 'kotlin' | 'go' | 'python' | 'node-service' | 'frontend';
export type DeployAction = 'deploy' | 'start' | 'stop' | 'restart' | 'nginx';
export type DeployMirrorChoice = 'official' | 'tencent' | 'aliyun' | 'npmmirror';

export interface DeployAppInfo {
  id: string;
  name: string;
  projectType: DeployProjectType;
  serverId: string;
  gitRepo: string;
  gitBranch: string;
  codePath: string;
  appHome: string;
  logPath?: string;
  javaHome?: string;
  springProfile?: string;
  jvmXms?: string;
  jvmXmx?: string;
  jvmExtraOpts?: string;
  appConfigFile?: string;
  jdkVersion?: string;
  gradleMirror?: DeployMirrorChoice;
  javaRepoMirror?: DeployMirrorChoice;
  nodeHome?: string;
  pkgManager?: string;
  distDir?: string;
  nodeVersion?: string;
  pkgVersion?: string;
  npmRegistryMirror?: DeployMirrorChoice;
  /** nginx server_name（域名/IP）；留空 catch-all */
  domain?: string;
  /** 后端监听端口（nginx 反代目标）；0 = 未配置 */
  appPort?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDeployAppRequest {
  name: string;
  projectType: DeployProjectType;
  serverId: string;
  gitRepo: string;
  gitBranch?: string;
  codePath?: string;
  appHome?: string;
  logPath?: string;
  javaHome?: string;
  springProfile?: string;
  jvmXms?: string;
  jvmXmx?: string;
  jvmExtraOpts?: string;
  appConfigFile?: string;
  jdkVersion?: string;
  gradleMirror?: DeployMirrorChoice;
  javaRepoMirror?: DeployMirrorChoice;
  nodeHome?: string;
  pkgManager?: string;
  distDir?: string;
  nodeVersion?: string;
  pkgVersion?: string;
  npmRegistryMirror?: DeployMirrorChoice;
  domain?: string;
  appPort?: number;
}

export interface GitCredentialView {
  host: string;
  provider: string;
  username: string;
  hasToken: boolean;
  updatedAt: string;
}

export interface SaveGitCredentialRequest {
  host: string;
  provider: string;
  username: string;
  token: string;
}

export interface RepoProbeRequest {
  gitRepo: string;
  branch?: string;
}

export interface RepoProbeProgress {
  stage: string;
  label: string;
  percent: number;
}

export interface RepoProbeResult {
  gitRepo: string;
  host: string;
  provider: string;
  name: string;
  description: string;
  defaultBranch: string;
  projectType: DeployProjectType;
  jdkVersion: string;
  nodeVersion: string;
  pkgManager: string;
  pkgVersion: string;
  distDir: string;
  springProfile: string;
  appPort: number;
  evidence: string[];
  source: string;
  note: string;
  credentialRequired: boolean;
}

export interface ProbeExistingRequest {
  gitRepo: string;
  serverId: string;
}

/** 目标机上已存在的手工部署（git 目录 + nginx 站点）探测结果 */
export interface ExistingDeploymentProbe {
  codePath?: string;
  appHome?: string;
  nginxSite?: string;
  nginxConfigPath?: string;
  domain?: string;
  listen: number[];
  appPort?: number;
  root?: string;
}

export interface DeployAppStatus {
  running: boolean;
  pid?: number;
}

// ---------- 统一管理组件（运行时 / 系统服务 / Shell / 系统概况） ----------

export type ComponentCategory = 'runtime' | 'service' | 'shell';
export type ComponentAction =
  | 'probe'
  | 'install'
  | 'uninstall'
  | 'switch-version'
  | 'start'
  | 'stop'
  | 'restart'
  | 'enable'
  | 'disable'
  | 'allow-port'
  | 'deny-ip'
  | 'ban-ip'
  | 'unban-ip'
  | 'set-option'
  | 'select'
  | 'configure'
  | 'render'
  | 'rollback'
  | 'versions'
  | 'use'
  | 'default'
  | 'remove-version'
  | 'enable-site'
  | 'disable-site'
  | 'delete-site'
  | 'import-site';

export interface ConfigOption {
  value: string;
  label: string;
}

/** schema 驱动表单：后端声明字段，控制台自动渲染 */
export interface ComponentConfigField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'select';
  required?: boolean;
  options?: ConfigOption[];
  placeholder?: string;
  help?: string;
  default?: string;
}

export interface ComponentState {
  installed: boolean;
  version?: string;
  path?: string;
  running?: boolean;
  detail?: string;
  checkedAt?: string;
  error?: string;
  sites?: NginxSite[];
  configText?: string;
}

export interface ManagedComponent {
  key: string;
  category: ComponentCategory;
  name: string;
  description: string;
  capabilities: ComponentAction[];
  configSchema: ComponentConfigField[];
  config: Record<string, string>;
  state?: ComponentState;
}

export interface ComponentUpdateCheck {
  key: string;
  installedVersion?: string;
  latestVersion?: string;
  upToDate?: boolean;
  source: string;
  note?: string;
}

export interface ComponentActionRequest {
  action: ComponentAction;
  params?: Record<string, string>;
}

/** server 内的路由规则：静态资源或反向代理（前台 + /api 混合部署） */
export interface NginxLocation {
  path: string;
  type: 'static' | 'proxy';
  proxyPass?: string;
  root?: string;
  alias?: string;
  index?: string;
  tryFiles?: string;
  headers?: Record<string, string>;
  extra?: string;
}

export interface NginxSite {
  name: string;
  domain: string;
  listen?: number[];
  mode: 'static' | 'proxy' | 'mixed';
  root?: string;
  index?: string;
  upstreams?: string[];
  /** server 内 location 路由规则（混合部署时使用） */
  locations?: NginxLocation[];
  clientMaxBodySize?: string;
  sslCertId?: string;
  sslOnly?: boolean;
  headers?: Record<string, string>;
  extra?: string;
  enabled?: boolean;
  /** 站点来源：managed=knoshop 托管文件，external=手工/其它工具写入的配置 */
  origin?: 'managed' | 'external';
  /** 扫描到的文件名（basename），导入动作的入参 */
  file?: string;
  /** 扫描到的绝对路径（state.sites 用） */
  configPath?: string;
  /** 是否可被导入接管（托管文件为 false） */
  importable?: boolean;
  ssl?: boolean;
  /** 从该外部文件导入而来；应用配置时会被接管（备份并移除） */
  importSource?: string;
}

export type ComponentConfigV2 = Record<string, unknown> & { schemaVersion: number };

export interface SchemaFieldV2 {
  key: string;
  label?: string;
  type: string;
  required?: boolean;
  default?: unknown;
  options?: Array<{ value: string; label: string }>;
  help?: string;
  visibleWhen?: { field: string; equals?: unknown; in?: unknown[]; truthy?: boolean };
  item?: SchemaFieldV2;
  fields?: SchemaFieldV2[];
}

export interface ComponentSchemaV2 {
  schemaVersion: number;
  groups: Array<{ key: string; label: string; itemKey?: string }>;
  fields: SchemaFieldV2[];
}

export interface ComponentConfigView {
  key: string;
  schema: ComponentSchemaV2;
  config: ComponentConfigV2;
  state?: ComponentState;
  /** schema 来源：catalog = 中台按 OS 下发；builtin = 执行体内置默认（离线回退）。 */
  source?: 'catalog' | 'builtin';
}

export interface ConfigHistoryInfo {
  id: string;
  serverId: string;
  componentKey: string;
  config: ComponentConfigV2;
  createdBy: string;
  createdAt: string;
}

export interface InstalledComponentVersion {
  version: string;
  installPath: string;
  source: string;
  isActive: boolean;
  isDefault: boolean;
  installedAt: string;
}

export interface SaveComponentConfigRequest {
  config: Record<string, string>;
}

export interface OverviewTrendPoint {
  ts: string;
  load1?: number;
  memUsedMb?: number;
  memTotalMb?: number;
  diskUsedGb?: number;
  diskTotalGb?: number;
}

export interface ServerOverview {

  serverId: string;
  hostname: string;
  os: OsFingerprint;
  knoshopVersion?: string;
  cpuUsagePercent?: number;
  load1?: number;
  memTotalMb?: number;
  memUsedMb?: number;
  diskTotalGb?: number;
  diskUsedGb?: number;
  uptimeSeconds?: number;
  shell?: string;
  componentCount: number;
  installedCount: number;
  runningJobCount: number;
  failedJobCount: number;
  checkedAt?: string;
  stale?: boolean;
}

// ---------- 网络代理（proxy.sh） ----------

export interface ProxyModuleStatus {
  name: string;
  label: string;
  configured: boolean;
  detail: string;
}

export interface ProxyStatus {
  host: string;
  port: string;
  envOn: boolean;
  httpProxy: string;
  applied: string;
  bypass: string[];
  modules: ProxyModuleStatus[];
}

export interface ProxyToggleRequest {
  serverId: string;
  action: 'on' | 'off';
  host?: string;
  port?: number;
  bypass?: string[];
}

export interface ProxyCheckResult {
  ok: boolean;
  proxyUrl: string;
  code?: number | null;
  error?: string | null;
}
