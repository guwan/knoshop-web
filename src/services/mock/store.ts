/** Demo 内存状态 + localStorage 持久化 + 作业执行引擎 + 日志事件总线。 */
import type { JobInfo, JobStatus, LogEvent, StepStatus } from '../../types';
import { nowIso } from '../shared';
import { createSeedState, DEMO_STATE_VERSION, DEMO_STORAGE_KEY, type DemoState } from './seed';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface JobPlanStep {
  key: string;
  label: string;
  logs: Array<[string, LogEvent['level']?]>;
}

/** 随作业持久化，页面刷新后可重建状态回写效果。 */
export interface JobResumeInfo {
  kind?: 'pack' | 'component' | 'deploy' | 'proxy' | 'ssl' | 'none';
  serverId?: string;
  target?: string;
  action?: string;
  version?: string;
  params?: Record<string, string>;
  configText?: string;
  host?: string;
  port?: number;
  bypass?: string[];
  certId?: string;
  domain?: string;
  ca?: string;
  appPort?: number;
}

export interface JobPlan {
  jobId: string;
  serverId: string;
  packCode: string;
  steps: JobPlanStep[];
  success: boolean;
  error?: string;
  apply?: (state: DemoState) => void;
  result?: Record<string, unknown>;
  resumeInfo?: JobResumeInfo;
}

export type JobEvent =
  | { kind: 'log'; jobId: string; event: LogEvent }
  | { kind: 'state'; jobId: string; status: JobStatus; step?: string; label?: string };

type Listener = (event: JobEvent) => void;

export interface DemoStore {
  state(): DemoState;
  update(mutator: (state: DemoState) => void): void;
  subscribe(jobId: string, listener: Listener): () => void;
  createJob(plan: JobPlan): JobInfo;
  cancelJob(jobId: string): JobInfo;
  reset(): void;
}

function memoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); }
  };
}

function resolveStorage(explicit?: StorageLike): StorageLike {
  if (explicit) return explicit;
  if (typeof localStorage !== 'undefined') return localStorage;
  return memoryStorage();
}

function terminal(status: JobStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled';
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createDemoStore(externalStorage?: StorageLike): DemoStore {
  const storage = resolveStorage(externalStorage);
  const listeners = new Map<string, Set<Listener>>();
  const plans = new Map<string, JobPlan>();
  const timers = new Map<string, number[]>();
  const cancelled = new Set<string>();

  function load(): DemoState {
    try {
      const raw = storage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoState;
        if (parsed.version === DEMO_STATE_VERSION && parsed.initialized) return parsed;
      }
    } catch { /* 数据损坏时回退到初始种子 */ }
    const seeded = createSeedState();
    try { storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seeded)); } catch { /* 隐私模式下忽略 */ }
    return seeded;
  }

  let state = load();

  function persist(): void {
    try { storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state)); } catch { /* 忽略存储配额异常 */ }
  }

  function emit(event: JobEvent): void {
    const set = listeners.get(event.jobId);
    if (!set) return;
    for (const listener of [...set]) {
      try { listener(event); } catch { /* 单个订阅者异常不影响作业 */ }
    }
  }

  function emitLog(jobId: string, line: string, level?: LogEvent['level']): void {
    const existing = state.logs[jobId] ?? [];
    const event: LogEvent = {
      seq: existing.length + 1,
      stream: level === 'error' ? 'stderr' : 'stdout',
      line,
      ts: nowIso(),
      level
    };
    state.logs[jobId] = [...existing, event];
    emit({ kind: 'log', jobId, event });
  }

  function emitState(jobId: string, status: JobStatus, step?: string, label?: string): void {
    emit({ kind: 'state', jobId, status, step, label });
  }

  function findJob(jobId: string): JobInfo | undefined {
    return state.jobs.find((job) => job.id === jobId);
  }

  function setStepStatus(job: JobInfo, index: number, stepStatus: StepStatus): void {
    const step = job.steps[index];
    if (!step) return;
    step.status = stepStatus;
    if (stepStatus === 'running' && !step.startedAt) step.startedAt = nowIso();
    if (stepStatus === 'succeeded' || stepStatus === 'failed') step.finishedAt = nowIso();
  }

  function trackTimer(jobId: string, handle: number): void {
    const list = timers.get(jobId) ?? [];
    list.push(handle);
    timers.set(jobId, list);
  }

  function clearTimers(jobId: string): void {
    for (const handle of timers.get(jobId) ?? []) clearTimeout(handle);
    timers.delete(jobId);
  }

  function finish(jobId: string, success: boolean, plan?: JobPlan): void {
    const job = findJob(jobId);
    if (!job || terminal(job.status) || cancelled.has(jobId)) return;
    clearTimers(jobId);
    job.steps.forEach((_, index) => setStepStatus(job, index, success ? 'succeeded' : 'failed'));
    job.status = success ? 'succeeded' : 'failed';
    job.finishedAt = nowIso();
    job.exitCode = success ? 0 : 1;
    if (!success) job.error = plan?.error ?? '演示作业执行失败';
    if (success) {
      plan?.apply?.(state);
      if (plan?.result) job.result = { ...(job.result ?? {}), ...plan.result };
    }
    emitLog(jobId, success ? '>>> 作业执行完成（Demo 模拟）' : `>>> 作业失败：${job.error ?? '未知错误'}`, success ? undefined : 'error');
    persist();
    emitState(jobId, job.status);
  }

  function execute(plan: JobPlan): void {
    const job = findJob(plan.jobId);
    if (!job) return;

    trackTimer(plan.jobId, setTimeout(() => {
      if (cancelled.has(plan.jobId)) return;
      const current = findJob(plan.jobId);
      if (!current || terminal(current.status)) return;
      current.status = 'running';
      current.startedAt = nowIso();
      emitLog(plan.jobId, `>>> 开始执行 ${plan.packCode}（Demo 模拟）`);
      persist();
      emitState(plan.jobId, 'running');

      plan.steps.forEach((step, index) => {
        trackTimer(plan.jobId, setTimeout(() => {
          if (cancelled.has(plan.jobId)) return;
          const live = findJob(plan.jobId);
          if (!live || terminal(live.status)) return;
          setStepStatus(live, index, 'running');
          persist();
          emitState(plan.jobId, 'running', step.key, step.label);

          trackTimer(plan.jobId, setTimeout(() => {
            if (cancelled.has(plan.jobId)) return;
            const latest = findJob(plan.jobId);
            if (!latest || terminal(latest.status)) return;
            for (const [line, level] of step.logs) emitLog(plan.jobId, line, level);
            setStepStatus(latest, index, 'succeeded');
            persist();
            emitState(plan.jobId, 'running', step.key, step.label);

            const isLast = index === plan.steps.length - 1;
            if (isLast) {
              trackTimer(plan.jobId, setTimeout(() => finish(plan.jobId, plan.success, plan), 420));
            }
          }, 520 + index * 90));
        }, 260 + index * 120));
      });
    }, 320));
  }

  // 运行参数在 createJob 时写入 JobInfo.params，刷新后可据此回放效果。
  function reapplyOnResume(job: JobInfo): void {
    const info = job.params as JobResumeInfo;
    if (!info?.kind || info.kind === 'none') return;
    const serverId = job.serverId;
    if (info.kind === 'pack') {
      const componentKeys: Record<string, string> = {
        nginx: 'nginx', node: 'node', java: 'jdk', git: 'git', redis: 'redis',
        docker: 'docker', python: 'python', security: 'fail2ban', toolbox: 'git', standard: 'shell'
      };
      const key = componentKeys[job.packCode];
      const component = key && (state.components[serverId] ?? []).find((item) => item.key === key);
      if (component) {
        component.state = {
          ...(component.state ?? { installed: false }),
          installed: true,
          version: info.version ?? component.state?.version,
          detail: '由服务包安装恢复（Demo）',
          checkedAt: nowIso()
        };
      }
      return;
    }
    if (info.kind === 'component') {
      const component = (state.components[serverId] ?? []).find((item) => item.key === info.target);
      if (!component) return;
      const params = info.params ?? {};
      const current = component.state ?? { installed: false };
      const action = info.action ?? '';
      if (action === 'uninstall') component.state = { ...current, installed: false, running: false };
      else if (action === 'stop') component.state = { ...current, running: false };
      else if (action === 'start' || action === 'enable') component.state = { ...current, installed: true, running: true };
      else if (['install', 'switch-version', 'use'].includes(action)) {
        component.state = { ...current, installed: true, version: params.version ?? info.version ?? current.version };
      } else if (action === 'select' && params.shell) {
        component.state = { ...current, version: params.shell };
        component.config = { ...component.config, shell: params.shell };
      }
      if (info.configText && (action === 'configure' || action === 'render')) {
        component.state = { ...(component.state ?? current), configText: info.configText };
      }
      component.state = { ...(component.state ?? current), checkedAt: nowIso() };
      return;
    }
    if (info.kind === 'deploy' && info.target) {
      const previous = state.deployStatus[info.target] ?? { running: false };
      state.deployStatus[info.target] = info.action === 'stop'
        ? { running: false }
        : { running: true, pid: previous.pid ?? 31000 };
    }
    if (info.kind === 'proxy') {
      state.proxy.envOn = info.action === 'on';
      if (info.host) state.proxy.host = info.host;
      if (info.port) state.proxy.port = String(info.port);
      if (info.bypass) state.proxy.bypass = info.bypass;
      state.proxy.applied = nowIso();
      state.proxy.httpProxy = `http://${state.proxy.host}:${state.proxy.port}`;
      state.proxy.modules.forEach((module) => {
        module.configured = info.action === 'on' ? module.name !== 'docker' : false;
      });
    }
    if (info.kind === 'ssl') {
      if (info.action === 'create' && info.domain && info.certId && !state.sslCerts.some((item) => item.id === info.certId)) {
        state.sslCerts.push({
          id: info.certId, serverId, domain: info.domain, ca: (info.ca === 'zerossl' ? 'zerossl' : 'letsencrypt'),
          email: 'ops@example.com', appPort: info.appPort ?? 443, autoRenew: true,
          certPath: `/etc/letsencrypt/live/${info.domain}/fullchain.pem`,
          expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
          issuer: info.ca === 'zerossl' ? 'ZeroSSL' : "Let's Encrypt", lastCheckedAt: nowIso(),
          createdAt: nowIso()
        });
      } else if (info.certId) {
        const cert = state.sslCerts.find((item) => item.id === info.certId);
        if (cert) {
          if (info.action === 'renew') cert.expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
          if (info.action === 'toggle-renew') cert.autoRenew = !cert.autoRenew;
          if (info.action === 'nginx-config' && info.appPort) cert.appPort = info.appPort;
          cert.lastCheckedAt = nowIso();
        }
      }
    }
  }

  // 页面刷新后遗留的运行中作业：从未完成的步骤继续，逐条回放日志并重建状态。
  function resumePending(): void {
    for (const job of state.jobs) {
      if (terminal(job.status)) continue;
      const plan = plans.get(job.id);
      const success = plan ? plan.success : !['mysql', 'mariadb'].includes(job.packCode);
      const resumedInfo = job.params as JobResumeInfo;
      const synthetic: JobPlan = plan ?? {
        jobId: job.id, serverId: job.serverId, packCode: job.packCode,
        steps: [], success,
        result: resumedInfo.configText ? { configText: resumedInfo.configText } : undefined
      };
      const first = job.steps.findIndex((step) => step.status !== 'succeeded');
      const start = first < 0 ? job.steps.length : first;
      emitLog(job.id, `>>> 页面刷新后恢复作业，从步骤 ${start + 1}/${job.steps.length} 继续（Demo 模拟）`);
      persist();

      if (start >= job.steps.length) {
        trackTimer(job.id, setTimeout(() => {
          const live = findJob(job.id);
          if (!live || terminal(live.status) || cancelled.has(job.id)) return;
          finish(job.id, success, synthetic);
          reapplyOnResume(live);
          persist();
        }, 800));
        continue;
      }

      let offset = 600;
      for (let index = start; index < job.steps.length; index += 1) {
        const step = job.steps[index];
        const stepKey = step.key;
        const stepLabel = step.label;
        const beginDelay = offset;
        trackTimer(job.id, setTimeout(() => {
          const live = findJob(job.id);
          if (!live || terminal(live.status) || cancelled.has(job.id)) return;
          setStepStatus(live, index, 'running');
          persist();
          emitState(job.id, 'running', stepKey, stepLabel);
        }, beginDelay));

        offset += 620;
        const endDelay = offset;
        trackTimer(job.id, setTimeout(() => {
          const live = findJob(job.id);
          if (!live || terminal(live.status) || cancelled.has(job.id)) return;
          emitLog(job.id, `>>> 恢复执行步骤：${stepLabel}`);
          setStepStatus(live, index, 'succeeded');
          persist();
          emitState(job.id, 'running', stepKey, stepLabel);
          if (index === job.steps.length - 1) {
            trackTimer(job.id, setTimeout(() => {
              const final = findJob(job.id);
              if (!final || terminal(final.status) || cancelled.has(job.id)) return;
              finish(job.id, success, synthetic);
              reapplyOnResume(final);
              persist();
            }, 500));
          }
        }, endDelay));
        offset += 720;
      }
    }
  }

  const store: DemoStore = {
    state: () => state,

    update: (mutator) => {
      mutator(state);
      persist();
    },

    subscribe: (jobId, listener) => {
      const set = listeners.get(jobId) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(jobId, set);
      return () => { set.delete(listener); if (set.size === 0) listeners.delete(jobId); };
    },

    createJob: (plan) => {
      const job: JobInfo = {
        id: plan.jobId,
        serverId: plan.serverId,
        packCode: plan.packCode,
        status: 'queued',
        params: { ...(plan.resumeInfo ?? { kind: 'none' }) } as JobInfo['params'],
        createdBy: state.currentUser.username,
        createdAt: nowIso(),
        steps: plan.steps.map((step, index) => ({
          id: `${plan.jobId}-s${index + 1}`,
          jobId: plan.jobId,
          seq: index + 1,
          key: step.key,
          label: step.label,
          status: 'pending'
        }))
      };
      plans.set(job.id, plan);
      state.jobs = [job, ...state.jobs].slice(0, 120);
      state.logs[job.id] = [];
      persist();
      execute(plan);
      return clone(job);
    },

    cancelJob: (jobId) => {
      const job = findJob(jobId);
      if (!job) throw new Error(`作业不存在：${jobId}`);
      if (terminal(job.status)) return clone(job);
      cancelled.add(jobId);
      clearTimers(jobId);
      job.status = 'cancelled';
      job.finishedAt = nowIso();
      persist();
      emitLog(jobId, '>>> 作业已取消（Demo 模拟）', 'warn');
      emitState(jobId, 'cancelled');
      return clone(job);
    },

    reset: () => {
      for (const jobId of [...timers.keys()]) clearTimers(jobId);
      timers.clear();
      cancelled.clear();
      plans.clear();
      listeners.clear();
      state = createSeedState();
      persist();
      resumePending();
    }
  };

  resumePending();
  return store;
}

let singleton: DemoStore | undefined;

/** 浏览器运行时使用的单例；测试可通过 createDemoStore 创建隔离实例。 */
export function getStore(): DemoStore {
  if (!singleton) singleton = createDemoStore();
  return singleton;
}

/** 供 API 层重置演示数据使用。 */
export function resetStore(): void {
  getStore().reset();
}
