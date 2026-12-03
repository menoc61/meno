import { fileURLToPath } from 'node:url';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const saasEnabled = env.MENO_SAAS_ENABLED === 'true';
  const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
  return {
  root: fileURLToPath(new URL('./web', import.meta.url)),
  define: { __MENO_SAAS_ENABLED__: JSON.stringify(saasEnabled), __MENO_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./web/src", import.meta.url)) } },
  clearScreen: false,
  server: { port: 4173, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:4318', changeOrigin: false } } },
  preview: { port: 4175, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: [
        resolve('web/index.html'),
        resolve('web/studio/index.html'),
        ...globSync('web/landing/**/index.html')
          .filter(path => !/(?:^|[\\/])landing[\\/]index\.html$/.test(path))
          .map(path => resolve(path)),
      ],
    },
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
  },
  };
});
