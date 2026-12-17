import { api } from '../../services/api';

// 同一服务器同时只允许 1 个作业；轮询直至终态（超时返回 running）。
export async function waitForJob(id: string): Promise<string> {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const job = await api.job(id);
    if (['succeeded', 'failed', 'cancelled'].includes(job.status)) return job.status;
    await new Promise((resolve) => window.setTimeout(resolve, 800));
  }
  return 'running';
}
