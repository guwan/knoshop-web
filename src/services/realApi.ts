/** 真实执行体 API 实现。仅在非 Demo 构建中被 api.ts 选用。 */
import type {
  AlertEvent,
  AlertHistory,
  AgentStatusInfo,
  ApiErrorBody,
  AppSettings,
  ComponentActionRequest,
  ComponentConfigV2,
  ComponentConfigView,
  ComponentUpdateCheck,
  ConfigHistoryInfo,
  CreateDeployAppRequest,
  CreateJobRequest,
  CreateServerRequest,
  CurrentUser,
  CustomPackInfo,
  InstalledComponentVersion,
  OverviewTrendPoint,
  DeployAppInfo,
  DeployAppStatus,
  GitCredentialView,
  JobInfo,
  LogEvent,
  ManagedComponent,
  MonitorRules,
  MonitorSummary,
  ExistingDeploymentProbe,
  PackDetail,
  PackSummary,
  ProxyCheckResult,
  ProxyStatus,
  ProxyToggleRequest,
  ProbeExistingRequest,
  RepoProbeProgress,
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
} from '../types';
import { csrfToken, currentServerId, RequestError } from './shared';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken(),
      'X-Knoshop-Server': currentServerId(),
      ...init.headers
    }
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiErrorBody;
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.location.href = '/login';
    }
    throw new RequestError(body.code ?? 'KSH-5000', body.message ?? `HTTP ${response.status}`, response.status, body.details);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function body(data: unknown): RequestInit {
  return { body: JSON.stringify(data) };
}

/** 一键自动配置：SSE 实时进度流。浏览器不支持流式读取时回退同步接口。 */
async function streamRepoProbe(
  data: RepoProbeRequest,
  onProgress: (progress: RepoProbeProgress) => void
): Promise<RepoProbeResult> {
  const response = await fetch('/api/repo/probe/stream', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken(),
      'X-Knoshop-Server': currentServerId()
    },
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as ApiErrorBody;
    if (response.status === 401) window.location.href = '/login';
    throw new RequestError(
      errBody.code ?? 'KSH-5000',
      errBody.message ?? `HTTP ${response.status}`,
      response.status,
      errBody.details
    );
  }
  if (!response.body?.getReader) {
    return request<RepoProbeResult>('/repo/probe', { method: 'POST', ...body(data) });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: RepoProbeResult | undefined;
  let errorMessage: string | undefined;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() ?? '';
    for (const chunk of chunks) {
      const lines = chunk.split(/\r?\n/);
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
      const payload = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (!event || !payload) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue;
      }
      if (event === 'progress') {
        onProgress(parsed as RepoProbeProgress);
      } else if (event === 'result') {
        result = parsed as RepoProbeResult;
      } else if (event === 'error') {
        errorMessage = String((parsed as { message?: unknown })?.message ?? '探测失败');
      }
    }
  }
  if (errorMessage) throw new RequestError('KSH-5000', errorMessage, 500);
  if (!result) throw new RequestError('KSH-5000', '探测中断，未返回识别结果', 500);
  return result;
}

export const realApi = {
  setupStatus: () => request<SetupStatus>('/setup/status'),
  init: (data: { username: string; password: string; token?: string }) =>
    request<CurrentUser>('/setup/init', { method: 'POST', ...body(data) }),
  login: (data: { username: string; password: string }) =>
    request<CurrentUser>('/auth/login', { method: 'POST', ...body(data) }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => request<CurrentUser>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/password', { method: 'POST', ...body({ currentPassword, newPassword }) }),

  servers: () => request<ServerInfo[]>('/servers'),
  createServer: (data: CreateServerRequest) => request<ServerInfo>('/servers', { method: 'POST', ...body(data) }),
  updateServer: (id: string, data: Partial<CreateServerRequest>) =>
    request<ServerInfo>(`/servers/${id}`, { method: 'PATCH', ...body(data) }),
  deleteServer: (id: string) => request<{ ok: boolean }>(`/servers/${id}`, { method: 'DELETE' }),
  testServer: (id: string) => request<TestServerResult>(`/servers/${id}/test`, { method: 'POST' }),
  testServerDraft: (data: TestServerDraftRequest) =>
    request<TestServerResult>('/servers/test-draft', { method: 'POST', ...body(data) }),
  agentStatus: (id: string) => request<AgentStatusInfo>(`/servers/${id}/agent/status`),
  repairAgent: (id: string, force = false) =>
    request<JobInfo>(`/servers/${id}/agent/repair`, { method: 'POST', ...body({ force }) }),

  packs: (serverId = currentServerId()) => request<PackSummary[]>(`/packs?serverId=${encodeURIComponent(serverId)}`),
  pack: (code: string, serverId = currentServerId()) =>
    request<PackDetail>(`/packs/${encodeURIComponent(code)}?serverId=${encodeURIComponent(serverId)}`),
  packYaml: (code: string) => request<{ yaml: string }>(`/packs/${encodeURIComponent(code)}/yaml`),
  packVersions: (item: string) =>
    request<string[]>(`/packs/versions/${encodeURIComponent(item)}`),
  saveCustomPack: (data: SaveCustomPackRequest) =>
    request<CustomPackInfo>('/packs/custom', { method: 'POST', ...body(data) }),
  deleteCustomPack: (id: string) => request<{ ok: boolean }>(`/packs/custom/${id}`, { method: 'DELETE' }),

  jobs: () => request<JobInfo[]>('/jobs'),
  job: (id: string) => request<JobInfo>(`/jobs/${id}`),
  logs: (id: string, after = 0) => request<LogEvent[]>(`/jobs/${id}/logs?after=${after}`),
  createJob: (data: CreateJobRequest) => request<JobInfo>('/jobs', { method: 'POST', ...body(data) }),
  cancelJob: (id: string) => request<JobInfo>(`/jobs/${id}/cancel`, { method: 'POST' }),

  deployApps: () => request<DeployAppInfo[]>('/deploy/apps'),
  createDeployApp: (data: CreateDeployAppRequest) =>
    request<DeployAppInfo>('/deploy/apps', { method: 'POST', ...body(data) }),
  updateDeployApp: (id: string, data: CreateDeployAppRequest) =>
    request<DeployAppInfo>(`/deploy/apps/${id}`, { method: 'PATCH', ...body(data) }),
  deleteDeployApp: (id: string) => request<{ ok: boolean }>(`/deploy/apps/${id}`, { method: 'DELETE' }),
  deployAppAction: (id: string, action: string) =>
    request<JobInfo>(`/deploy/apps/${id}/actions`, { method: 'POST', ...body({ action }) }),
  deployAppStatus: (id: string) => request<DeployAppStatus>(`/deploy/apps/${id}/status`),
  deployAppLogs: (id: string, lines = 200) =>
    request<{ logFile: string; content: string }>(`/deploy/apps/${id}/logs?lines=${lines}`),
  probeRepo: (data: RepoProbeRequest) =>
    request<RepoProbeResult>('/repo/probe', { method: 'POST', ...body(data) }),
  probeExistingDeployment: (data: ProbeExistingRequest) =>
    request<ExistingDeploymentProbe>('/deploy/probe-existing', { method: 'POST', ...body(data) }),
  probeRepoStream: streamRepoProbe,
  gitCredentials: () => request<GitCredentialView[]>('/git/credentials'),
  saveGitCredential: (data: SaveGitCredentialRequest) =>
    request<{ ok: boolean }>('/git/credentials', { method: 'POST', ...body(data) }),
  deleteGitCredential: (host: string) =>
    request<{ ok: boolean }>(`/git/credentials/${encodeURIComponent(host)}`, { method: 'DELETE' }),

  components: (serverId = currentServerId()) =>
    request<ManagedComponent[]>(`/components?serverId=${encodeURIComponent(serverId)}`),
  component: (key: string, serverId = currentServerId()) =>
    request<ManagedComponent>(`/components/${encodeURIComponent(key)}?serverId=${encodeURIComponent(serverId)}`),
  componentVersions: (item: string) =>
    request<string[]>(`/components/${encodeURIComponent(item)}/versions`),
  installedComponentVersions: (key: string, serverId = currentServerId()) =>
    request<InstalledComponentVersion[]>(
      `/components/${encodeURIComponent(key)}/installed-versions?serverId=${encodeURIComponent(serverId)}`
    ),
  checkComponentUpdate: (key: string, serverId = currentServerId()) =>
    request<ComponentUpdateCheck>(`/components/${encodeURIComponent(key)}/check-update?serverId=${encodeURIComponent(serverId)}`),
  componentAction: (key: string, data: ComponentActionRequest, serverId = currentServerId()) =>
    request<JobInfo>(`/components/${encodeURIComponent(key)}/actions?serverId=${encodeURIComponent(serverId)}`, {
      method: 'POST',
      ...body(data)
    }),
  saveComponentConfig: (key: string, data: SaveComponentConfigRequest, serverId = currentServerId()) =>
    request<{ ok: boolean }>(`/components/${encodeURIComponent(key)}?serverId=${encodeURIComponent(serverId)}`, {
      method: 'PATCH',
      ...body(data)
    }),
  componentConfigView: (key: string, serverId = currentServerId()) =>
    request<ComponentConfigView>(`/components/${encodeURIComponent(key)}/config?serverId=${encodeURIComponent(serverId)}`),
  saveComponentConfigV2: (key: string, config: ComponentConfigV2, serverId = currentServerId()) =>
    request<{ ok: boolean }>(`/components/${encodeURIComponent(key)}/config?serverId=${encodeURIComponent(serverId)}`, {
      method: 'POST',
      ...body({ config })
    }),
  renderComponentConfig: (key: string, serverId = currentServerId()) =>
    request<JobInfo>(`/components/${encodeURIComponent(key)}/render?serverId=${encodeURIComponent(serverId)}`, {
      method: 'POST'
    }),
  componentConfigHistory: (key: string, serverId = currentServerId(), limit = 50) =>
    request<ConfigHistoryInfo[]>(
      `/components/${encodeURIComponent(key)}/history?serverId=${encodeURIComponent(serverId)}&limit=${limit}`
    ),
  rollbackComponentConfig: (key: string, id: string, serverId = currentServerId()) =>
    request<JobInfo>(
      `/components/${encodeURIComponent(key)}/history/${encodeURIComponent(id)}/rollback?serverId=${encodeURIComponent(serverId)}`,
      { method: 'POST' }
    ),
  overview: (serverId = currentServerId()) =>
    request<ServerOverview>(`/overview?serverId=${encodeURIComponent(serverId)}`),
  overviewHistory: (serverId = currentServerId(), points = 60) =>
    request<OverviewTrendPoint[]>(`/overview/history?serverId=${encodeURIComponent(serverId)}&points=${points}`),
  overviewProbe: (serverId = currentServerId()) =>
    request<JobInfo>(`/overview/probe?serverId=${encodeURIComponent(serverId)}`, { method: 'POST' }),

  systemInfo: () => request<SystemInfo>('/system/info'),
  settings: () => request<AppSettings>('/settings'),
  updateSettings: (data: Record<string, unknown>) =>
    request<{ ok: boolean; restartRequired: boolean }>('/settings', { method: 'PATCH', ...body(data) }),
  applyAllMirrors: (data: Record<string, unknown>) =>
    request<{ ok: boolean; updated: number }>('/settings/mirrors/apply-all', { method: 'POST', ...body(data) }),
  sslCerts: (serverId = currentServerId()) =>
    request<SslCertInfo[]>(`/ssl/certs?serverId=${encodeURIComponent(serverId)}`),
  createSslCert: (data: CreateSslCertRequest) =>
    request<JobInfo>('/ssl/certs', { method: 'POST', ...body(data) }),
  sslCertAction: (id: string, action: string, data?: Record<string, unknown>) =>
    request<JobInfo>(`/ssl/certs/${encodeURIComponent(id)}/${action}`, { method: 'POST', ...body(data ?? {}) }),
  patchSslCert: (id: string, data: { autoRenew: boolean }) =>
    request<{ ok: boolean }>(`/ssl/certs/${encodeURIComponent(id)}`, { method: 'PATCH', ...body(data) }),
  deleteSslCert: (id: string) =>
    request<{ ok: boolean }>(`/ssl/certs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  proxyStatus: () => request<ProxyStatus>('/proxy/status'),
  proxyToggle: (data: ProxyToggleRequest) =>
    request<JobInfo>('/proxy/toggle', { method: 'POST', ...body(data) }),
  proxyCheck: (data: { host: string; port: number }) =>
    request<ProxyCheckResult>('/proxy/check', { method: 'POST', ...body(data) }),

  testNotify: (channel: string) =>
    request<{ ok: boolean; channel: string }>('/settings/notify/test', {
      method: 'POST',
      ...body({ channel })
    }),
  monitorStatus: (limit = 50) =>
    request<{
      enabled: boolean;
      rules: MonitorRules;
      firing: number;
      alerts: AlertEvent[];
      history: AlertHistory[];
    }>(`/monitor/status?limit=${limit}`),
  monitorCheck: () => request<MonitorSummary>('/monitor/check', { method: 'POST' }),
  monitorAlerts: () => request<{ alerts: AlertEvent[] }>('/monitor/alerts'),
  monitorHistory: (limit = 50) =>
    request<{ history: AlertHistory[] }>(`/monitor/history?limit=${limit}`)
};

export function streamRealJobLogs(
  jobId: string,
  onLog: (line: LogEvent) => void,
  onState: (state: { status: string }) => void,
  onProgress?: (progress: import('../types').ProgressEvent) => void
): EventSource {
  const source = new EventSource(`/api/jobs/${jobId}/stream`);
  source.addEventListener('log', (event) => {
    try { onLog(JSON.parse((event as MessageEvent<string>).data) as LogEvent); } catch { /* ignore malformed */ }
  });
  source.addEventListener('state', (event) => {
    try { onState(JSON.parse((event as MessageEvent<string>).data) as { status: string }); } catch { /* ignore malformed */ }
  });
  if (onProgress) {
    source.addEventListener('progress', (event) => {
      try { onProgress(JSON.parse((event as MessageEvent<string>).data) as import('../types').ProgressEvent); } catch { /* ignore malformed */ }
    });
  }
  return source;
}
