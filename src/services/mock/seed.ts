/** Demo 初始数据。所有字段遵循 src/types.ts 契约，页面无需任何分支判断。 */
import type {
  AlertEvent,
  AlertHistory,
  AppSettings,
  ComponentAction,
  ComponentCategory,
  ComponentConfigField,
  ComponentConfigV2,
  ConfigHistoryInfo,
  CurrentUser,
  CustomPackInfo,
  DeployAppInfo,
  DeployAppStatus,
  GitCredentialView,
  InstalledComponentVersion,
  JobInfo,
  JobStep,
  LogEvent,
  ManagedComponent,
  MonitorRules,
  NginxSite,
  OverviewTrendPoint,
  PackSummary,
  ProxyStatus,
  ResolvedItem,
  ServerInfo,
  ServerOverview,
  SslCertInfo
} from '../../types';

export const DEMO_STATE_VERSION = 3;
export const DEMO_STORAGE_KEY = 'knoshop:demo-state';

export interface DemoState {
  version: number;
  initialized: boolean;
  currentUser: CurrentUser;
  servers: ServerInfo[];
  packs: PackSummary[];
  customPacks: CustomPackInfo[];
  components: Record<string, ManagedComponent[]>;
  configs: Record<string, ComponentConfigV2>;
  installedVersions: Record<string, InstalledComponentVersion[]>;
  configHistory: ConfigHistoryInfo[];
  deployApps: DeployAppInfo[];
  deployStatus: Record<string, DeployAppStatus>;
  deployLogs: Record<string, string>;
  gitCredentials: GitCredentialView[];
  sslCerts: SslCertInfo[];
  jobs: JobInfo[];
  logs: Record<string, LogEvent[]>;
  overview: Record<string, ServerOverview>;
  overviewHistory: Record<string, OverviewTrendPoint[]>;
  settings: AppSettings;
  proxy: ProxyStatus;
  monitor: {
    rules: MonitorRules;
    alerts: AlertEvent[];
    history: AlertHistory[];
  };
}

const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();
const daysLater = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString();

const textField = (key: string, label: string, placeholder?: string, help?: string): ComponentConfigField => ({
  key, label, type: 'text', required: true, placeholder, help
});

const selectField = (
  key: string,
  label: string,
  options: Array<[string, string]>,
  default_: string
): ComponentConfigField => ({
  key, label, type: 'select', default: default_, options: options.map(([value, labelText]) => ({ value, label: labelText }))
});

interface ComponentDef {
  key: string;
  category: ComponentCategory;
  name: string;
  description: string;
  capabilities: ComponentAction[];
  configSchema: ComponentConfigField[];
  version: string;
  path: string;
  service?: boolean;
  detail: string;
}

const COMPONENT_DEFS: ComponentDef[] = [
  {
    key: 'node', category: 'runtime', name: 'Node.js',
    description: '官方发行版安装与多版本切换（/opt/knoshop/node）',
    capabilities: ['probe', 'install', 'uninstall', 'switch-version'],
    configSchema: [textField('version', '版本号', '如 22.14.0', 'node 使用官方发行版版本号')],
    version: '22.14.0', path: '/opt/knoshop/node', detail: 'official tarball'
  },
  {
    key: 'jdk', category: 'runtime', name: 'JDK / Java',
    description: 'Temurin JDK 安装与多版本切换（/opt/knoshop/jdk）',
    capabilities: ['probe', 'install', 'uninstall', 'switch-version'],
    configSchema: [textField('version', '版本号', '如 21', 'Temurin 特性版本')],
    version: '21.0.7', path: '/opt/knoshop/jdk', detail: 'Temurin JDK'
  },
  {
    key: 'python', category: 'runtime', name: 'Python 3', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall'], configSchema: [],
    version: '3.12.3', path: '/usr/bin/python3', detail: 'system package'
  },
  {
    key: 'git', category: 'runtime', name: 'Git', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall'], configSchema: [],
    version: '2.43.0', path: '/usr/bin/git', detail: 'system package'
  },
  {
    key: 'nginx', category: 'runtime', name: 'Nginx', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall', 'start', 'stop', 'restart'], configSchema: [],
    version: '1.24.0', path: '/usr/sbin/nginx', service: true, detail: 'systemd: nginx.service'
  },
  {
    key: 'redis', category: 'runtime', name: 'Redis', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall', 'start', 'stop', 'restart'], configSchema: [],
    version: '7.2.4', path: '/usr/bin/redis-server', service: true, detail: 'systemd: redis-server.service'
  },
  {
    key: 'mariadb', category: 'runtime', name: 'MariaDB', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall', 'start', 'stop', 'restart'], configSchema: [],
    version: '10.11.6', path: '/usr/sbin/mariadbd', service: true, detail: 'systemd: mariadb.service'
  },
  {
    key: 'docker', category: 'runtime', name: 'Docker', description: '通过系统包管理器安装',
    capabilities: ['probe', 'install', 'uninstall', 'start', 'stop', 'restart'], configSchema: [],
    version: '26.1.0', path: '/usr/bin/docker', service: true, detail: 'systemd: docker.service'
  },
  {
    key: 'journald', category: 'service', name: 'Journald 日志', description: 'systemd 日志持久化与保留策略',
    capabilities: ['probe', 'restart'], configSchema: [],
    version: '255.7', path: '/etc/systemd/journald.conf.d', detail: 'systemd: systemd-journald.service'
  },
  {
    key: 'ufw', category: 'service', name: 'UFW 防火墙', description: 'Ubuntu/Debian 防火墙：放行端口、封禁 IP、启停',
    capabilities: ['probe', 'enable', 'disable', 'restart', 'allow-port', 'deny-ip'],
    configSchema: [textField('port', '端口', '8080'), textField('ip', 'IP / CIDR', '192.168.1.10')],
    version: '0.36.2', path: '/usr/sbin/ufw', service: true, detail: 'systemd: ufw.service'
  },
  {
    key: 'firewalld', category: 'service', name: 'firewalld 防火墙', description: 'RHEL/CentOS 防火墙：放行端口、封禁 IP、启停',
    capabilities: ['probe', 'enable', 'disable', 'restart', 'allow-port', 'deny-ip'],
    configSchema: [textField('port', '端口', '8080'), textField('ip', 'IP', '192.168.1.10')],
    version: '2.1.0', path: '/usr/bin/firewall-cmd', service: true, detail: 'systemd: firewalld.service'
  },
  {
    key: 'fail2ban', category: 'service', name: 'Fail2Ban', description: '防暴力破解：封禁/解封 IP、调整 jail 参数',
    capabilities: ['probe', 'enable', 'disable', 'restart', 'ban-ip', 'unban-ip', 'set-option'],
    configSchema: [
      textField('ip', 'IP', '1.2.3.4'), textField('jail', 'Jail', 'sshd', '默认 sshd'),
      selectField('option', '参数', [['bantime', 'bantime（封禁秒数）'], ['maxretry', 'maxretry（最大重试）'], ['findtime', 'findtime（统计窗口）']], 'bantime'),
      textField('value', '参数值', '3600')
    ],
    version: '1.0.2', path: '/usr/bin/fail2ban-client', service: true, detail: 'systemd: fail2ban.service'
  },
  {
    key: 'shell', category: 'shell', name: '默认 Shell', description: '管理组件作业使用的解释器；fish 自动回退 sh',
    capabilities: ['probe', 'select'],
    configSchema: [selectField('shell', '解释器', [
      ['bash', 'bash（默认）'], ['sh', 'sh'], ['dash', 'dash'], ['zsh', 'zsh'], ['fish', 'fish（回退 sh）']
    ], 'bash')],
    version: 'bash', path: '/usr/bin/bash', detail: '作业解释器'
  },
  {
    key: 'system', category: 'service', name: '系统概况', description: 'CPU 负载、内存、磁盘、运行时长等指标',
    capabilities: ['probe'], configSchema: [],
    version: 'Ubuntu 24.04', path: '/proc', detail: '指标采集'
  }
];

function seedComponents(serverId: string, installedKeys: string[]): ManagedComponent[] {
  const installed = new Set(installedKeys);
  return COMPONENT_DEFS.map((def) => {
    const isInstalled = installed.has(def.key);
    const config: Record<string, string> = {};
    for (const field of def.configSchema) if (field.default) config[field.key] = field.default;
    if (def.key === 'nginx') config.workerProcesses = 'auto';
    return {
      key: def.key,
      category: def.category,
      name: def.name,
      description: def.description,
      capabilities: def.capabilities,
      configSchema: def.configSchema,
      config,
      state: isInstalled
        ? {
            installed: true,
            version: def.version,
            path: def.path,
            running: def.service,
            detail: def.detail,
            checkedAt: minutesAgo(6),
            ...(def.key === 'nginx'
              ? { configText: 'worker_processes auto;\nevents { worker_connections 1024; }\nhttp { include /etc/nginx/conf.d/*.conf; }' }
              : {})
          }
        : { installed: false, checkedAt: minutesAgo(9), detail: '未检测到安装' }
    };
  });
}

function seedServers(): ServerInfo[] {
  return [
    {
      id: 'local', name: '本机', kind: 'local', host: '127.0.0.1', port: 22, username: 'root',
      authType: 'none', sudoMode: 'nopasswd', status: 'online', lastCheckedAt: minutesAgo(2),
      fingerprint: { family: 'ubuntu', version: '24.04', arch: 'x86_64' },
      tags: ['local', 'demo'], createdAt: minutesAgo(60 * 24 * 30)
    },
    {
      id: 'srv-prod-01', name: 'production-01', kind: 'ssh', host: '192.168.1.10', port: 22,
      username: 'deploy', authType: 'privateKey', sudoMode: 'nopasswd', status: 'online',
      lastCheckedAt: minutesAgo(4), hostKeyFp: 'SHA256:demo-prod-fingerprint',
      fingerprint: { family: 'ubuntu', version: '22.04', arch: 'x86_64' },
      tags: ['production', 'web'], createdAt: minutesAgo(60 * 24 * 22)
    },
    {
      id: 'srv-stage-01', name: 'staging-01', kind: 'ssh', host: '192.168.1.20', port: 22,
      username: 'deploy', authType: 'privateKey', sudoMode: 'nopasswd', status: 'online',
      lastCheckedAt: minutesAgo(7), fingerprint: { family: 'debian', version: '12', arch: 'x86_64' },
      tags: ['staging'], createdAt: minutesAgo(60 * 24 * 12)
    },
    {
      id: 'srv-test-01', name: 'test-01', kind: 'ssh', host: '192.168.1.30', port: 2222,
      username: 'tester', authType: 'password', sudoMode: 'password', status: 'offline',
      lastCheckedAt: minutesAgo(58), fingerprint: { family: 'centos', version: '9', arch: 'x86_64' },
      tags: ['test'], createdAt: minutesAgo(60 * 24 * 5)
    }
  ];
}

function item(
  key: string, version: string, method: ResolvedItem['method'], source: string,
  packageName?: string, alternatives: string[] = [], notes?: string
): ResolvedItem {
  return { key, version, method, source, package: packageName, alternatives, notes };
}

function seedPacks(): PackSummary[] {
  return [
    {
      code: 'nginx', name: 'Nginx', description: '高性能 HTTP 与反向代理服务器',
      items: [item('nginx', '1.24.0', 'apt', 'demo-catalog', 'nginx', ['1.22.1'], '使用系统包管理器安装')]
    },
    {
      code: 'node', name: 'Node.js', description: '官方发行版，支持多版本共存',
      items: [
        item('node', '22.14.0', 'tarball', 'nodejs.org', undefined, ['20.18.1', '18.20.7']),
        item('npm', '10.8.1', 'bundled', 'nodejs.org')
      ]
    },
    {
      code: 'java', name: 'Java JDK', description: 'Temurin JDK，支持多版本切换',
      items: [item('java', '21.0.7', 'tarball', 'adoptium.net', undefined, ['17.0.13', '11.0.26'])]
    },
    {
      code: 'pnpm', name: 'pnpm', description: '节省磁盘空间的 Node 包管理器',
      items: [item('pnpm', '9.12.0', 'binary', 'npmjs.com')]
    },
    {
      code: 'git', name: 'Git', description: '分布式版本控制系统',
      items: [item('git', '2.43.0', 'apt', 'demo-catalog', 'git')]
    },
    {
      code: 'redis', name: 'Redis', description: '内存键值数据库',
      items: [item('redis', '7.2.4', 'apt', 'demo-catalog', 'redis-server')]
    },
    {
      code: 'docker', name: 'Docker', description: '容器运行时与构建工具',
      items: [item('docker', '26.1.0', 'apt', 'demo-catalog', 'docker.io')]
    },
    {
      code: 'python', name: 'Python 3', description: '通用编程语言运行环境',
      items: [item('python', '3.12.3', 'apt', 'demo-catalog', 'python3')]
    },
    {
      code: 'pm2', name: 'PM2', description: 'Node.js 进程守护与负载均衡',
      items: [item('pm2', '5.4.2', 'binary', 'npmjs.com')]
    },
    {
      code: 'toolbox', name: '运维工具箱', description: 'curl / wget / tmux / vim 常用工具',
      items: [
        item('curl', '8.5.0', 'apt', 'demo-catalog', 'curl'),
        item('tmux', '3.4', 'apt', 'demo-catalog', 'tmux'),
        item('vim', '9.1', 'apt', 'demo-catalog', 'vim')
      ]
    },
    {
      code: 'caddy', name: 'Caddy', description: '自动 HTTPS 的现代 Web 服务器',
      items: [item('caddy', '2.8.4', 'tarball', 'github.com')]
    },
    {
      code: 'minio', name: 'MinIO', description: 'S3 兼容对象存储',
      items: [item('minio', 'RELEASE.2024-06-13T22-53-53Z', 'binary', 'dl.min.io')]
    },
    {
      code: 'node-exporter', name: 'Node Exporter', description: 'Prometheus 主机指标采集器',
      items: [item('node-exporter', '1.8.2', 'tarball', 'github.com')]
    },
    {
      code: 'postgresql', name: 'PostgreSQL', description: '关系型数据库',
      items: [item('postgresql', '16.3', 'apt', 'demo-catalog', 'postgresql')]
    },
    {
      code: 'mysql', name: 'MySQL', description: '关系型数据库',
      items: [item('mysql', '8.0.36', 'apt', 'demo-catalog', 'mysql-server')]
    },
    {
      code: 'mariadb', name: 'MariaDB', description: 'MySQL 兼容分支（当前目标机无可用版本）',
      items: [], unresolved: true
    },
    {
      code: 'security', name: '安全加固', description: 'UFW 与 Fail2Ban 基础防护',
      items: [
        item('ufw', '0.36.2', 'apt', 'demo-catalog', 'ufw'),
        item('fail2ban', '1.0.2', 'apt', 'demo-catalog', 'fail2ban')
      ]
    },
    {
      code: 'standard', name: '标准安装基座', description: '自定义包复用的通用安装脚本',
      items: [item('standard', '1.0.0', 'bundled', 'knoshop', undefined, [], '内置脚本')]
    },
    {
      code: 'mytoolbox', name: '我的工具箱', description: '演示用自定义服务包',
      items: [item('jq', '1.7.1', 'apt', 'demo-catalog', 'jq')], custom: true, customId: 'cp-demo-001'
    }
  ];
}

function seedInstalledVersions(key: 'node' | 'jdk'): InstalledComponentVersion[] {
  if (key === 'node') {
    return [
      { version: '22.14.0', installPath: '/opt/knoshop/node/22.14.0', source: 'nodejs.org', isActive: true, isDefault: true, installedAt: minutesAgo(60 * 24 * 8) },
      { version: '20.18.1', installPath: '/opt/knoshop/node/20.18.1', source: 'nodejs.org', isActive: false, isDefault: false, installedAt: minutesAgo(60 * 24 * 30) }
    ];
  }
  return [
    { version: '21.0.7', installPath: '/opt/knoshop/jdk/21.0.7', source: 'adoptium.net', isActive: true, isDefault: true, installedAt: minutesAgo(60 * 24 * 20) },
    { version: '17.0.13', installPath: '/opt/knoshop/jdk/17.0.13', source: 'adoptium.net', isActive: false, isDefault: false, installedAt: minutesAgo(60 * 24 * 60) }
  ];
}

function seedSites(): NginxSite[] {
  return [
    {
      name: 'knoshop-api', domain: 'api.example.com', listen: [80, 443], mode: 'proxy',
      upstreams: ['http://127.0.0.1:8899'], clientMaxBodySize: '20m',
      headers: { 'X-Forwarded-Proto': 'https' }, enabled: true,
      sslCertId: 'cert-demo-001', sslOnly: true
    },
    {
      name: 'knoshop-web', domain: 'www.example.com', listen: [80], mode: 'static',
      root: '/opt/knoshop/apps/knoshop-web/dist', index: 'index.html', enabled: true
    }
  ];
}

function nginxConfig(): ComponentConfigV2 {
  return { schemaVersion: 2, workerProcesses: 'auto', sites: seedSites() };
}

function jobSteps(jobId: string, labels: string[], finalStatus: 'succeeded' | 'failed' | 'running'): JobStep[] {
  let cursor = 0;
  return labels.map((label, index) => {
    const status: JobStep['status'] =
      finalStatus === 'succeeded' || (finalStatus === 'running' && index < labels.length - 1)
        ? 'succeeded'
        : index === labels.length - 1 ? (finalStatus === 'failed' ? 'failed' : 'running') : 'succeeded';
    if (status === 'succeeded') cursor += 1;
    return {
      id: `${jobId}-s${index + 1}`, jobId, seq: index + 1, key: `step-${index + 1}`, label,
      status, startedAt: minutesAgo(10 - cursor), finishedAt: status === 'succeeded' ? minutesAgo(10 - cursor) : undefined
    };
  });
}

function logLines(jobId: string, lines: Array<[string, LogEvent['level']?]>): LogEvent[] {
  return lines.map(([line, level], index) => ({
    seq: index + 1, stream: level === 'error' ? 'stderr' : 'stdout',
    line, ts: minutesAgo(12 - index), level
  }));
}

function seedJobs(): { jobs: JobInfo[]; logs: Record<string, LogEvent[]> } {
  const definitions: Array<{
    id: string; packCode: string; serverId: string; status: JobInfo['status'];
    created: number; labels: string[]; lines: Array<[string, LogEvent['level']?]>;
    error?: string; exitCode?: number;
  }> = [
    {
      id: 'job-1001', packCode: 'nginx', serverId: 'local', status: 'succeeded', created: 180,
      labels: ['环境检查', '下载安装包', '安装依赖', '配置服务'],
      lines: [
        ['[10:20:01] Starting installation: nginx 1.24.0'],
        ['[10:20:02] Checking environment...'],
        ['[10:20:03] Ubuntu 24.04 detected'],
        ['[10:20:05] Installing package nginx...'],
        ['[10:20:12] Enabling nginx.service'],
        ['[10:20:14] Installation completed']
      ]
    },
    {
      id: 'job-1002', packCode: 'node', serverId: 'srv-prod-01', status: 'succeeded', created: 150,
      labels: ['环境检查', '下载发行版', '校验 sha256', '切换版本'],
      lines: [
        ['[11:02:01] Starting installation: node 22.14.0'],
        ['[11:02:04] Downloading node-v22.14.0-linux-x64.tar.xz'],
        ['[11:02:09] sha256 verified'],
        ['[11:02:15] Linked /opt/knoshop/node/current'],
        ['[11:02:16] Installation completed']
      ]
    },
    {
      id: 'job-1003', packCode: 'mysql', serverId: 'srv-stage-01', status: 'failed', created: 120,
      labels: ['环境检查', '安装依赖', '配置服务'],
      lines: [
        ['[11:30:01] Starting installation: mysql 8.0.36'],
        ['[11:30:03] Checking dependencies...'],
        ['[11:30:08] Conflicting package mariadb-client is installed', 'error'],
        ['[11:30:08] Installation failed: dependency conflict', 'error']
      ],
      error: 'dependency conflict: mariadb-client already installed', exitCode: 1
    },
    {
      id: 'job-1004', packCode: 'docker', serverId: 'local', status: 'succeeded', created: 90,
      labels: ['环境检查', '安装依赖', '启动服务'],
      lines: [
        ['[12:01:01] Starting installation: docker 26.1.0'],
        ['[12:01:05] Installing docker.io'],
        ['[12:01:19] Started docker.service'],
        ['[12:01:20] Installation completed']
      ]
    },
    {
      id: 'job-1005', packCode: 'ufw:allow-port', serverId: 'srv-prod-01', status: 'failed', created: 45,
      labels: ['环境检查', '应用规则'],
      lines: [
        ['[12:40:01] Applying ufw allow 8080/tcp'],
        ['[12:40:02] sudo required but not available for demo target', 'error']
      ],
      error: 'sudo password required', exitCode: 1
    },
    {
      id: 'job-1006', packCode: 'pm2', serverId: 'srv-stage-01', status: 'running', created: 2,
      labels: ['环境检查', '下载 pm2', '注册全局命令', '验证安装'],
      lines: [
        ['[13:10:01] Starting installation: pm2 5.4.2'],
        ['[13:10:03] Checking environment...'],
        ['[13:10:04] Node.js 22.14.0 detected']
      ]
    }
  ];

  const jobs: JobInfo[] = definitions.map((def) => {
    const finished = ['succeeded', 'failed', 'cancelled'].includes(def.status) ? minutesAgo(def.created - 2) : undefined;
    return {
      id: def.id,
      serverId: def.serverId,
      packCode: def.packCode,
      status: def.status,
      params: {},
      exitCode: def.exitCode,
      error: def.error,
      createdBy: 'demo-admin',
      createdAt: minutesAgo(def.created),
      startedAt: minutesAgo(def.created - 1),
      finishedAt: finished,
      steps: jobSteps(def.id, def.labels, def.status === 'succeeded' ? 'succeeded' : def.status === 'failed' ? 'failed' : 'running')
    };
  });

  const logs: Record<string, LogEvent[]> = {};
  for (const def of definitions) logs[def.id] = logLines(def.id, def.lines);
  return { jobs, logs };
}

function seedOverview(serverId: string, hostname: string, family: string, version: string, arch: string): ServerOverview {
  const components = seedComponents(serverId, []);
  return {
    serverId, hostname, os: { family, version, arch }, knoshopVersion: '0.4.0',
    cpuUsagePercent: 23.6, load1: 0.82,
    memTotalMb: 8192, memUsedMb: 3048, diskTotalGb: 120, diskUsedGb: 47,
    uptimeSeconds: 60 * 60 * 24 * 12, shell: '/usr/bin/bash',
    componentCount: components.length, installedCount: 0,
    runningJobCount: 1, failedJobCount: 1, checkedAt: minutesAgo(2)
  };
}

function seedTrend(base: number): OverviewTrendPoint[] {
  return Array.from({ length: 60 }, (_, index) => {
    const wave = Math.sin(index / 6) * 6 + Math.cos(index / 11) * 3;
    return {
      ts: new Date(Date.now() - (59 - index) * 60_000).toISOString(),
      load1: Number(Math.max(0.1, 0.8 + wave / 20).toFixed(2)),
      memUsedMb: Math.round(2900 + wave * 22),
      memTotalMb: 8192,
      diskUsedGb: Number((46 + index * 0.016).toFixed(2)),
      diskTotalGb: 120 + base
    };
  });
}

function seedDeployApps(): DeployAppInfo[] {
  return [
    {
      id: 'app-knoshop-api', name: 'knoshop-api', projectType: 'backend', serverId: 'srv-prod-01',
      gitRepo: 'https://github.com/guwan/knoshop', gitBranch: 'main',
      codePath: '/srv/apps/knoshop-api', appHome: '/opt/knoshop/apps/knoshop-api',
      logPath: '/var/log/knoshop-api/app.log', javaHome: '/opt/knoshop/jdk/current',
      springProfile: 'prod', jvmXms: '512m', jvmXmx: '1g', jvmExtraOpts: '-Dfile.encoding=UTF-8',
      appConfigFile: 'application-prod.yml', jdkVersion: '21.0.7',
      gradleMirror: 'tencent', javaRepoMirror: 'aliyun',
      domain: 'api.example.com', appPort: 8899,
      createdAt: minutesAgo(60 * 24 * 18), updatedAt: minutesAgo(60 * 6)
    },
    {
      id: 'app-knoshop-web', name: 'knoshop-web', projectType: 'frontend', serverId: 'srv-prod-01',
      gitRepo: 'https://github.com/guwan/knoshop-web', gitBranch: 'main',
      codePath: '/srv/apps/knoshop-web', appHome: '/opt/knoshop/apps/knoshop-web',
      nodeHome: '/opt/knoshop/node/current', pkgManager: 'pnpm', distDir: 'dist',
      nodeVersion: '22.14.0', pkgVersion: '9.12.0', npmRegistryMirror: 'npmmirror',
      domain: 'www.example.com', appPort: 3000,
      createdAt: minutesAgo(60 * 24 * 17), updatedAt: minutesAgo(60 * 4)
    },
    {
      id: 'app-batch-worker', name: 'batch-worker', projectType: 'node-service', serverId: 'srv-stage-01',
      gitRepo: 'https://github.com/guwan/batch-worker', gitBranch: 'develop',
      codePath: '/srv/apps/batch-worker', appHome: '/opt/knoshop/apps/batch-worker',
      nodeHome: '/opt/knoshop/node/current', nodeVersion: '20.18.1',
      pkgManager: 'npm', appPort: 4100,
      createdAt: minutesAgo(60 * 24 * 3), updatedAt: minutesAgo(60 * 24)
    }
  ];
}

export function createSeedState(): DemoState {
  const { jobs, logs } = seedJobs();
  const serverIds = ['local', 'srv-prod-01', 'srv-stage-01', 'srv-test-01'];
  const installed: Record<string, string[]> = {
    local: ['node', 'jdk', 'python', 'git', 'nginx', 'redis', 'docker', 'journald', 'ufw', 'fail2ban', 'shell', 'system'],
    'srv-prod-01': ['node', 'jdk', 'git', 'nginx', 'redis', 'docker', 'journald', 'ufw', 'fail2ban', 'shell', 'system'],
    'srv-stage-01': ['node', 'git', 'nginx', 'mariadb', 'shell', 'system'],
    'srv-test-01': ['shell', 'system']
  };

  const components: Record<string, ManagedComponent[]> = {};
  const configs: Record<string, ComponentConfigV2> = {};
  const installedVersions: Record<string, InstalledComponentVersion[]> = {};
  const overview: Record<string, ServerOverview> = {};
  const overviewHistory: Record<string, OverviewTrendPoint[]> = {};

  const overviewSeeds: Record<string, [string, string, string, string]> = {
    local: ['knoshop-local', 'ubuntu', '24.04', 'x86_64'],
    'srv-prod-01': ['prod-web-01', 'ubuntu', '22.04', 'x86_64'],
    'srv-stage-01': ['stage-app-01', 'debian', '12', 'x86_64'],
    'srv-test-01': ['test-node-01', 'centos', '9', 'x86_64']
  };

  for (const serverId of serverIds) {
    components[serverId] = seedComponents(serverId, installed[serverId]);
    const count = installed[serverId].length;
    overview[serverId] = { ...seedOverview(serverId, ...overviewSeeds[serverId]), installedCount: count };
    overviewHistory[serverId] = seedTrend(serverId === 'local' ? 0 : 8);
  }

  for (const serverId of serverIds) {
    configs[`${serverId}:nginx`] = nginxConfig();
    configs[`${serverId}:node`] = { schemaVersion: 2, version: '22.14.0', defaultVersion: '22.14.0' };
    configs[`${serverId}:jdk`] = { schemaVersion: 2, version: '21.0.7', defaultVersion: '21.0.7' };
    configs[`${serverId}:shell`] = { schemaVersion: 2, shell: 'bash' };
    if (serverId !== 'srv-test-01') {
      installedVersions[`${serverId}:node`] = seedInstalledVersions('node');
      installedVersions[`${serverId}:jdk`] = seedInstalledVersions('jdk');
    }
  }

  const nginxSite: NginxSite = seedSites()[0];
  const configHistory: ConfigHistoryInfo[] = [
    { id: 'hist-001', serverId: 'local', componentKey: 'nginx', config: nginxConfig(), createdBy: 'demo-admin', createdAt: minutesAgo(180) },
    { id: 'hist-002', serverId: 'local', componentKey: 'nginx', config: { ...nginxConfig(), sites: [nginxSite] }, createdBy: 'demo-admin', createdAt: minutesAgo(60 * 24) },
    { id: 'hist-003', serverId: 'srv-prod-01', componentKey: 'node', config: { schemaVersion: 2, version: '20.18.1' }, createdBy: 'demo-admin', createdAt: minutesAgo(60 * 48) }
  ];

  const deployApps = seedDeployApps();
  const deployStatus: Record<string, DeployAppStatus> = {
    'app-knoshop-api': { running: true, pid: 23456 },
    'app-knoshop-web': { running: true, pid: 23457 },
    'app-batch-worker': { running: false }
  };
  const deployLogs: Record<string, string> = {
    'app-knoshop-api': [
      '2026-06-13 10:20:01 INFO  Started KnoshopApiApplication',
      '2026-06-13 10:20:02 INFO  Tomcat started on port 8899',
      '2026-06-13 10:20:03 INFO  Profile prod activated'
    ].join('\n'),
    'app-knoshop-web': 'vite preview listening on http://0.0.0.0:3000',
    'app-batch-worker': '(no recent output)'
  };

  const settings: AppSettings = {
    server: { host: '0.0.0.0', port: 8899, publicUrl: 'http://localhost:8899' },
    catalog: { baseUrl: 'https://catalog.example.com', timeoutMs: 5000, cacheTtlSeconds: 600, offlineFallback: true },
    scripts: { baseUrl: 'https://scripts.example.com', ref: 'v0.4.0', verifySha256: true },
    security: { sessionTtlHours: 24, loginRateLimit: '5/5m', allowRemoteWithoutTls: false },
    notify: {
      webhookUrl: '',
      webhookKind: 'raw',
      jobEvents: true,
      alertEvents: true,
      email: {
        smtpHost: 'smtp.example.com', smtpPort: 587, smtpUser: 'ops@example.com',
        smtpPasswordConfigured: true, smtpSecurity: 'starttls',
        from: 'knoshop@example.com', to: 'ops@example.com'
      },
      dingtalk: { webhookUrl: '', secretConfigured: false },
      sms: {
        provider: 'webhook', webhookUrl: '', accountSid: '', authTokenConfigured: false,
        apiKeyConfigured: false, from: '', to: '+8613800000000'
      }
    },
    monitor: {
      enabled: true, intervalSeconds: 300, serverDown: true, sslExpiryDays: 30,
      cpuPercent: 85, memPercent: 90, diskPercent: 90, cooldownSeconds: 3600
    },
    mirrors: { gradle: 'tencent', javaRepo: 'aliyun', npmRegistry: 'npmmirror' }
  };

  const monitorRules: MonitorRules = settings.monitor;
  const monitorAlerts: AlertEvent[] = [
    {
      key: 'server.down:srv-test-01', kind: 'server.down', serverId: 'srv-test-01',
      title: '服务器离线：test-node-01', message: '10.0.0.40:22 通过 SSH 探测不可达，请检查网络、SSH 服务与凭据。',
      severity: 'critical', status: 'firing', firstSeenAt: minutesAgo(45), lastSeenAt: minutesAgo(5),
      lastNotifiedAt: minutesAgo(5), resolvedAt: ''
    },
    {
      key: 'ssl.expiry:cert-demo-002', kind: 'ssl.expiry', serverId: 'srv-stage-01',
      title: 'SSL 证书即将过期：staging.example.com', message: '域名 staging.example.com 的证书剩余 12 天到期（阈值 30 天）。',
      severity: 'warning', status: 'firing', firstSeenAt: minutesAgo(60 * 24), lastSeenAt: minutesAgo(10),
      lastNotifiedAt: minutesAgo(10), resolvedAt: ''
    }
  ];
  const monitorHistory: AlertHistory[] = [
    {
      id: 'alert-hist-001', alertKey: 'server.down:srv-test-01', kind: 'server.down', serverId: 'srv-test-01',
      title: '服务器离线：test-node-01', message: 'SSH 探测不可达。', severity: 'critical', status: 'firing', createdAt: minutesAgo(45)
    },
    {
      id: 'alert-hist-002', alertKey: 'ssl.expiry:cert-demo-002', kind: 'ssl.expiry', serverId: 'srv-stage-01',
      title: 'SSL 证书即将过期：staging.example.com', message: '剩余 12 天到期。', severity: 'warning', status: 'firing', createdAt: minutesAgo(60 * 24)
    },
    {
      id: 'alert-hist-003', alertKey: 'resource.mem:local', kind: 'resource.mem', serverId: 'local',
      title: '内存使用率过高：knoshop-local', message: '内存使用率恢复到阈值以下。', severity: 'info', status: 'resolved', createdAt: minutesAgo(60 * 6)
    }
  ];

  const proxy: ProxyStatus = {
    host: '127.0.0.1', port: '7890', envOn: true,
    httpProxy: 'http://127.0.0.1:7890', applied: minutesAgo(30),
    bypass: ['localhost', '127.0.0.1', '.internal'],
    modules: [
      { name: 'env', label: '环境变量', configured: true, detail: 'HTTP_PROXY / HTTPS_PROXY 已写入 /etc/environment' },
      { name: 'apt', label: 'APT', configured: true, detail: 'Acquire::http::Proxy 已配置' },
      { name: 'docker', label: 'Docker', configured: false, detail: '未配置 daemon proxy' },
      { name: 'git', label: 'Git', configured: true, detail: 'http.proxy 已设置' }
    ]
  };

  return {
    version: DEMO_STATE_VERSION,
    initialized: true,
    currentUser: { id: 'demo-user', username: 'demo', role: 'admin', createdAt: minutesAgo(60 * 24 * 30) },
    servers: seedServers(),
    packs: seedPacks(),
    customPacks: [{
      id: 'cp-demo-001', code: 'mytoolbox', name: '我的工具箱',
      description: '演示用自定义服务包',
      yaml: 'code: mytoolbox\nname: 我的工具箱\nitems:\n  - key: jq\n    method: apt\n',
      createdAt: minutesAgo(60 * 24 * 2), updatedAt: minutesAgo(60 * 6)
    }],
    components,
    configs,
    installedVersions,
    configHistory,
    deployApps,
    deployStatus,
    deployLogs,
    gitCredentials: [{ host: 'github.com', provider: 'GitHub', username: 'guwan', hasToken: true, updatedAt: minutesAgo(60 * 24 * 2) }],
    sslCerts: [
      {
        id: 'cert-demo-001', serverId: 'srv-prod-01', domain: 'api.example.com', ca: 'letsencrypt',
        email: 'ops@example.com', appPort: 8899, autoRenew: true,
        certPath: '/etc/letsencrypt/live/api.example.com/fullchain.pem',
        expiresAt: daysLater(72), issuer: "Let's Encrypt", lastCheckedAt: minutesAgo(40), lastJobId: 'job-1001',
        createdAt: minutesAgo(60 * 24 * 90)
      },
      {
        id: 'cert-demo-002', serverId: 'srv-stage-01', domain: 'staging.example.com', ca: 'zerossl',
        email: 'ops@example.com', appPort: 443, autoRenew: false,
        certPath: '/etc/letsencrypt/live/staging.example.com/fullchain.pem',
        expiresAt: daysLater(12), issuer: 'ZeroSSL', lastCheckedAt: minutesAgo(180),
        createdAt: minutesAgo(60 * 24 * 30)
      }
    ],
    jobs,
    logs,
    overview,
    overviewHistory,
    settings,
    proxy,
    monitor: { rules: monitorRules, alerts: monitorAlerts, history: monitorHistory }
  };
}

export const DEMO_VERSIONS: Record<string, string[]> = {
  node: ['22.14.0', '20.18.1', '18.20.7', '16.20.2'],
  jdk: ['21.0.7', '17.0.13', '11.0.26', '8u422'],
  npm: ['10.8.1', '9.9.4', '8.19.4'],
  pnpm: ['9.12.0', '8.15.9']
};

export const DEMO_PACK_YAML = (code: string): string => `code: ${code}\nname: ${code}\ndescription: Demo generated package\nitems:\n  - key: ${code}\n    method: apt\n    source: demo-catalog\nscript:\n  path: packs/standard/install.sh\n`;

