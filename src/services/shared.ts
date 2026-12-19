/** 真实 API 与 Mock API 共用的运行时上下文，避免两套实现各自持有状态。 */

/** 由 Vite 在构建期注入；Demo 构建中恒为 true，页面不会发起任何真实 /api 请求。 */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export class RequestError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

function cookie(name: string): string | undefined {
  const found = document.cookie.split('; ').find((item) => item.startsWith(`${name}=`));
  return found?.slice(name.length + 1);
}

/** 供真实请求头 X-Knoshop-Server 与 Mock 数据源共同使用。 */
export function currentServerId(): string {
  return localStorage.getItem('knoshop:server') ?? 'local';
}

export function setCurrentServerId(id: string): void {
  localStorage.setItem('knoshop:server', id);
  window.dispatchEvent(new CustomEvent('knoshop:server-changed', { detail: id }));
}

export function csrfToken(): string {
  return cookie('knoshop_csrf') ?? '';
}

/** Mock 侧统一的短延迟，模拟真实网络与执行体开销。 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function nowIso(): string {
  return new Date().toISOString();
}
