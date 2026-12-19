/// <reference types="vite/client" />

export {};

declare global {
  interface ImportMetaEnv {
    /** true 时前端切换到纯前端 Mock API，不发起任何真实 /api 请求。 */
    readonly VITE_DEMO_MODE?: string;
  }
}
