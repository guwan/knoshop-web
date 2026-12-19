import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  // Demo 构建部署在 GitHub Pages 子路径；生产构建仍嵌入执行体根目录。
  const demo = mode === 'demo' || env.VITE_DEMO_MODE === 'true';

  return {
    base: demo ? '/knoshop-web/' : '/',
    plugins: [react()],
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 600
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:8899',
          changeOrigin: true
        }
      }
    }
  };
});
