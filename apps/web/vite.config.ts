import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type ProxyOptions } from 'vite';
import vue from '@vitejs/plugin-vue';

export function analysisProxy(target: string): ProxyOptions {
  return {
    target,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReq', (outgoing, incoming) => {
        // Only translate the dev page's own Origin; foreign origins still reach the API guard.
        if (
          incoming.headers.origin === `http://${incoming.headers.host}` &&
          incoming.headers['sec-fetch-site'] !== 'cross-site'
        )
          outgoing.setHeader('origin', new URL(target).origin);
      });
    },
  };
}

export default defineConfig({
  plugins: [vue()],
  server: {
    cors: false,
    proxy: { '/api': analysisProxy('http://127.0.0.1:3000') },
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
