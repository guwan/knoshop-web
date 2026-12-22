import { describe, expect, it, vi } from 'vitest';
import { DEMO_STORAGE_KEY } from './seed';

// 在模块导入前注入最小浏览器全局，使 getStore() 使用可检查的内存存储。
const { memory } = vi.hoisted(() => {
  const values = new Map<string, string>();
  const memory = {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }
  };
  (globalThis as unknown as { localStorage: typeof memory }).localStorage = memory;
  (globalThis as unknown as { window: unknown }).window = {
    dispatchEvent: () => true,
    location: { href: '' }
  };
  return { memory };
});

import { createMockApi, streamMockJobLogs } from './index';
import { createDemoStore, getStore } from './store';

const api = createMockApi();
const store = getStore();

async function waitFor(predicate: () => boolean | Promise<boolean>, timeout = 12000): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeout) throw new Error('等待条件超时');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe('Mock API 契约与初始数据', () => {
  it('提供完整且互相关联的种子数据', async () => {
    expect(await api.servers()).toHaveLength(4);
    expect((await api.packs()).length).toBeGreaterThanOrEqual(19);
    expect((await api.components('local')).length).toBeGreaterThanOrEqual(14);
    expect((await api.deployApps()).length).toBe(3);
    expect((await api.jobs()).length).toBe(6);
    expect((await api.jobs()).some((job) => job.status === 'running')).toBe(true);
    expect((await api.overviewHistory('local', 60)).length).toBe(60);
    expect((await api.sslCerts('srv-prod-01')).length).toBe(1);
  });

  it('所有引用都指向存在的服务器', async () => {
    const servers = await api.servers();
    const ids = new Set(servers.map((server) => server.id));
    for (const job of await api.jobs()) expect(ids.has(job.serverId)).toBe(true);
    for (const app of await api.deployApps()) expect(ids.has(app.serverId)).toBe(true);
    for (const cert of await api.sslCerts('srv-prod-01')) expect(ids.has(cert.serverId)).toBe(true);
  });

  it('登录、概况与系统信息无需真实后端', async () => {
    expect((await api.setupStatus()).initialized).toBe(true);
    expect((await api.me()).role).toBe('admin');
    expect((await api.login({ username: 'demo', password: 'demo' })).username).toBe('demo');
    expect((await api.systemInfo()).hostname).toBe('knoshop-demo');
  });
});

describe('Mock CRUD 与持久化', () => {
  it('服务器增删改查真实生效并写入 localStorage', async () => {
    const created = await api.createServer({
      name: 'demo-node', kind: 'ssh', host: '10.0.0.9', username: 'demo', authType: 'none'
    });
    expect((await api.servers()).some((server) => server.id === created.id)).toBe(true);
    expect(memory.getItem(DEMO_STORAGE_KEY)).toContain(created.id);

    await api.updateServer(created.id, { name: 'demo-node-renamed' });
    expect((await api.servers()).find((server) => server.id === created.id)?.name).toBe('demo-node-renamed');

    const probe = await api.testServer(created.id);
    expect(probe.ok).toBe(true);
    expect(probe.sudoAvailable).toBe(true);

    await api.deleteServer(created.id);
    expect((await api.servers()).some((server) => server.id === created.id)).toBe(false);
  });

  it('服务包市场支持查询、版本候选与自定义包', async () => {
    const pack = await api.pack('nginx', 'local');
    expect(pack.items[0].version).toBe('1.24.0');
    expect(pack.script.path).toBe('packs/standard/install.sh');
    expect((await api.packYaml('nginx')).yaml).toContain('code: nginx');
    expect((await api.packVersions('node'))[0]).toBe('22.14.0');

    const custom = await api.saveCustomPack({ code: 'qa-tools', yaml: 'code: qa-tools\n' });
    expect((await api.packs()).some((item) => item.code === 'qa-tools' && item.custom)).toBe(true);
    await api.deleteCustomPack(custom.id);
    expect((await api.packs()).some((item) => item.code === 'qa-tools')).toBe(false);
  });

  it('应用与组件配置修改可回读', async () => {
    const created = await api.createDeployApp({
      name: 'qa-worker', projectType: 'node-service', serverId: 'local', gitRepo: 'https://github.com/guwan/qa-worker'
    });
    expect(created.gitBranch).toBe('main');
    expect((await api.deployAppStatus(created.id)).running).toBe(false);
    await api.updateDeployApp(created.id, { ...created, name: 'qa-worker-2' });
    expect((await api.deployApps()).find((app) => app.id === created.id)?.name).toBe('qa-worker-2');

    await api.saveComponentConfig('shell', { config: { shell: 'zsh' } }, 'local');
    expect((await api.component('shell', 'local')).config.shell).toBe('zsh');

    const historyBefore = (await api.componentConfigHistory('nginx', 'local')).length;
    await api.saveComponentConfigV2('nginx', { schemaVersion: 1, workerProcesses: '4', sites: [] }, 'local');
    expect((await api.componentConfigHistory('nginx', 'local')).length).toBe(historyBefore + 1);
  });
});

describe('Mock 作业引擎与模拟 SSE', () => {
  it('安装服务包会推进作业、输出日志并回写组件状态', async () => {
    const lines: string[] = [];
    const states: string[] = [];
    const job = await api.createJob({ serverId: 'local', packCode: 'nginx' });
    expect(job.status).toBe('queued');
    const stream = streamMockJobLogs(job.id, (line) => lines.push(line.line), (state) => states.push(state.status));

    await waitFor(async () => (await api.job(job.id)).status === 'succeeded');
    stream.close();

    const finished = await api.job(job.id);
    expect(finished.status).toBe('succeeded');
    expect(finished.steps.every((step) => step.status === 'succeeded')).toBe(true);
    expect((await api.logs(job.id)).length).toBeGreaterThan(3);
    expect(lines.length).toBeGreaterThan(3);
    expect(states).toContain('running');
    expect(states.at(-1)).toBe('succeeded');
    expect((await api.component('nginx', 'local')).state?.installed).toBe(true);
    expect((await api.jobs()).some((item) => item.id === job.id)).toBe(true);
  }, 20000);

  it('预设失败场景产生 failed 作业与错误日志', async () => {
    const job = await api.createJob({ serverId: 'local', packCode: 'mysql' });
    await waitFor(async () => (await api.job(job.id)).status === 'failed');
    const failed = await api.job(job.id);
    expect(failed.error).toContain('依赖冲突');
    expect((await api.logs(job.id)).some((line) => line.level === 'error')).toBe(true);
  }, 20000);

  it('组件操作与部署操作具备完整状态变化', async () => {
    const componentJob = await api.componentAction('node', { action: 'install', params: { version: '18.20.2' } }, 'local');
    await waitFor(async () => (await api.job(componentJob.id)).status === 'succeeded');
    expect((await api.component('node', 'local')).state?.version).toBe('18.20.2');
    expect((await api.installedComponentVersions('node', 'local')).some((v) => v.version === '18.20.2')).toBe(true);

    const deployJob = await api.deployAppAction('app-knoshop-api', 'stop');
    await waitFor(async () => (await api.job(deployJob.id)).status === 'succeeded');
    expect((await api.deployAppStatus('app-knoshop-api')).running).toBe(false);
  }, 25000);

  it('取消作业会立即进入 cancelled 终态', async () => {
    const job = await api.createJob({ serverId: 'local', packCode: 'git' });
    const cancelled = await api.cancelJob(job.id);
    expect(cancelled.status).toBe('cancelled');
    expect((await api.job(job.id)).status).toBe('cancelled');
  });

  it('刷新后运行中的作业从中断步骤继续并回写状态', async () => {
    const makeStorage = (seed?: Map<string, string>) => {
      const values = seed ?? new Map<string, string>();
      return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); }
      };
    };
    const storageA = makeStorage();
    const storeA = createDemoStore(storageA);
    const jobId = 'resume-case';
    storeA.createJob({
      jobId,
      serverId: 'local',
      packCode: 'nginx',
      steps: [
        { key: 'a', label: '环境检查', logs: [['>>> check']] },
        { key: 'b', label: '安装依赖', logs: [['>>> install']] },
        { key: 'c', label: '配置服务', logs: [['>>> config']] }
      ],
      success: true,
      resumeInfo: { kind: 'pack', serverId: 'local', target: 'nginx' }
    });
    await waitFor(() => storeA.state().jobs.find((job) => job.id === jobId)?.status === 'running');

    // 用同一时刻的持久化快照模拟页面刷新后的新 store。
    const raw = storageA.getItem(DEMO_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const storageB = makeStorage(new Map([[DEMO_STORAGE_KEY, raw!]]));
    const storeB = createDemoStore(storageB);
    const resumed = storeB.state().jobs.find((job) => job.id === jobId);
    expect(resumed?.status).toBe('running');
    expect((storeB.state().logs[jobId] ?? []).some((line) => line.line.includes('恢复作业'))).toBe(true);

    await waitFor(() => storeB.state().jobs.find((job) => job.id === jobId)?.status === 'succeeded', 10000);
    const finished = storeB.state().jobs.find((job) => job.id === jobId)!;
    expect(finished.steps.every((step) => step.status === 'succeeded')).toBe(true);
    expect((storeB.state().logs[jobId] ?? []).some((line) => line.line.includes('恢复执行步骤'))).toBe(true);
    expect(storeB.state().components.local.find((item) => item.key === 'nginx')?.state?.installed).toBe(true);
  }, 15000);

  it('重置后恢复初始数据', () => {
    store.reset();
    expect(store.state().servers).toHaveLength(4);
    expect(store.state().jobs.length).toBeGreaterThanOrEqual(6);
  });
});

describe('Demo 配置渲染与作业恢复回写', () => {
  it('通用组件 schema 与执行体 v2 契约一致', async () => {
    const journald = await api.componentConfigView('journald', 'local');
    expect(journald.schema.schemaVersion).toBe(2);
    expect(journald.schema.fields.map((field) => field.key)).toEqual(
      ['storage', 'compress', 'forwardToSyslog', 'maxUse', 'keepDays']
    );
    const ufw = await api.componentConfigView('ufw', 'local');
    expect(ufw.schema.fields.map((field) => field.key)).toEqual(['port', 'ip']);
    const fail2ban = await api.componentConfigView('fail2ban', 'local');
    expect(fail2ban.schema.fields.map((field) => field.key)).toEqual(['ip', 'jail', 'option', 'value']);
  });

  it('渲染预览生成 configText，配置应用后回写组件状态', async () => {
    await api.saveComponentConfigV2('journald', { schemaVersion: 2, storage: 'persistent', keepDays: 14 }, 'local');
    const render = await api.renderComponentConfig('journald', 'local');
    await waitFor(async () => (await api.job(render.id)).status === 'succeeded');
    const finished = await api.job(render.id);
    expect(String(finished.result?.configText)).toContain('"persistent"');
    expect((await api.component('journald', 'local')).state?.configText).toBeUndefined();

    const configure = await api.componentAction('journald', { action: 'configure' }, 'local');
    await waitFor(async () => (await api.job(configure.id)).status === 'succeeded');
    const applied = await api.job(configure.id);
    expect(String(applied.result?.configText)).toContain('"persistent"');
    expect((await api.component('journald', 'local')).state?.configText).toBe(String(applied.result?.configText));
  }, 20000);

  it('刷新后恢复代理作业并按持久化参数回写状态', async () => {
    const makeStorage = (seed?: Map<string, string>) => {
      const values = seed ?? new Map<string, string>();
      return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); }
      };
    };
    const storageA = makeStorage();
    const storeA = createDemoStore(storageA);
    const before = storeA.state().proxy.envOn;
    const jobId = 'proxy-resume-case';
    storeA.createJob({
      jobId, serverId: 'local', packCode: 'proxy:toggle',
      steps: [{ key: 'prepare', label: '参数校验', logs: [['>>> on']] }],
      success: true,
      resumeInfo: { kind: 'proxy', action: before ? 'off' : 'on', host: '127.0.0.1', port: 7891 }
    });
    const raw = storageA.getItem(DEMO_STORAGE_KEY);
    expect(raw).toBeTruthy();

    const storeB = createDemoStore(makeStorage(new Map([[DEMO_STORAGE_KEY, raw!]])));
    await waitFor(() => storeB.state().jobs.find((job) => job.id === jobId)?.status === 'succeeded', 10000);
    expect(storeB.state().proxy.envOn).toBe(!before);
    expect(storeB.state().proxy.port).toBe('7891');
    expect(storeB.state().proxy.httpProxy).toBe('http://127.0.0.1:7891');
  }, 15000);
});

describe('Demo 通知配置与监控告警', () => {
  it('通知与监控扁平字段写入嵌套结构，密钥只标记不回显', async () => {
    store.reset();
    const initial = await api.settings();
    expect(initial.notify.email.smtpPasswordConfigured).toBe(true);
    expect(JSON.stringify(initial)).not.toContain('"smtpPassword"');

    await api.updateSettings({
      notifyWebhookUrl: 'https://hooks.example.com/alerts',
      notifyWebhookKind: 'slack',
      notifyDingtalkWebhookUrl: 'https://oapi.dingtalk.com/robot/send?access_token=demo',
      notifyDingtalkSecret: 'SEC-demo',
      notifyEmailSmtpPasswordClear: true,
      monitorCpuPercent: 78
    });
    const updated = await api.settings();
    expect(updated.notify.webhookUrl).toBe('https://hooks.example.com/alerts');
    expect(updated.notify.webhookKind).toBe('slack');
    expect(updated.notify.dingtalk.secretConfigured).toBe(true);
    expect(updated.notify.email.smtpPasswordConfigured).toBe(false);
    expect(updated.monitor.cpuPercent).toBe(78);
    expect(JSON.stringify(updated)).not.toContain('SEC-demo');
  });

  it('测试通知要求对应渠道已配置', async () => {
    store.reset();
    await expect(api.testNotify('webhook')).rejects.toThrow('未配置');
    expect(await api.testNotify('email')).toEqual({ ok: true, channel: 'email' });
  });

  it('监控状态、手动检查、告警与历史符合契约结构', async () => {
    store.reset();
    const status = await api.monitorStatus(10);
    expect(status.enabled).toBe(true);
    expect(status.firing).toBe(2);
    expect(status.alerts.map((alert) => alert.key)).toContain('server.down:srv-test-01');
    expect(status.history.length).toBeGreaterThanOrEqual(3);
    expect((await api.monitorAlerts()).alerts).toHaveLength(2);
    expect((await api.monitorHistory(2)).history).toHaveLength(2);

    const summary = await api.monitorCheck();
    expect(summary.serversChecked).toBe(4);
    expect(summary.resourceChecks).toBe(12);
    expect((await api.monitorHistory(5)).history[0].kind).toBe('manual');
  });
});
