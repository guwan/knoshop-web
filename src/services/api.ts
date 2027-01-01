/**
 * 统一 API Adapter：页面只依赖本文件导出的 `api` / `streamJobLogs`。
 *
 * Demo 构建（VITE_DEMO_MODE=true）切换到纯前端 Mock 实现；生产构建使用真实
 * 执行体 HTTP API。Vite 会在构建期折叠 DEMO_MODE 常量，非 Demo 产物不包含
 * Mock 数据与作业引擎代码。
 */
import type { LogEvent } from '../types';
import { DEMO_MODE } from './shared';
import { realApi, streamRealJobLogs } from './realApi';
import { createMockApi, streamMockJobLogs } from './mock';

export { DEMO_MODE, RequestError, currentServerId, setCurrentServerId } from './shared';

/** 与真实 API 完全一致的方法签名，Mock 实现必须满足该契约。 */
export type Api = typeof realApi;

export const api: Api = DEMO_MODE ? createMockApi() : realApi;

/** 作业日志订阅句柄；真实 EventSource 与 Mock 实现都只需 close()。 */
export interface JobLogStream {
  close(): void;
}

export function streamJobLogs(
  jobId: string,
  onLog: (line: LogEvent) => void,
  onState: (state: { status: string }) => void,
  onProgress?: (progress: import('../types').ProgressEvent) => void
): JobLogStream {
  return DEMO_MODE
    ? streamMockJobLogs(jobId, onLog, onState)
    : streamRealJobLogs(jobId, onLog, onState, onProgress);
}

/** 仅供 DEMO 横幅调用；生产构建中为空操作。 */
export function resetDemoState(): void {
  if (!DEMO_MODE) return;
  // 动态加载，确保非 Demo 产物不打包任何演示数据。
  void import('./mock/store').then(({ resetStore }) => resetStore());
}
