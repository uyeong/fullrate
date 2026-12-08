import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const PORT = 5199;
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const lan = Object.values(networkInterfaces())
  .flat()
  .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;
const config = defineConfig(({ command }) => ({
  root: at('.'),
  // GitHub Pages는 저장소 이름 아래 경로(/fullrate/)에서 연다. 상대 경로로 빌드해 어느 경로에 올려도 열리게 한다.
  base: command === 'build' ? './' : '/',
  // 데모는 공개 API만 쓴다. 'fullrate'는 패키지 진입점(src/index.ts)을 가리킨다.
  resolve: { alias: { fullrate: at('../src/index.ts') } },
  server: { host: true, port: PORT },
  define: {
    __DEMO_LAN_ORIGIN__: JSON.stringify(
      command === 'serve' && lan ? `http://${lan}:${PORT}` : '',
    ),
  },
  worker: { format: 'es' },
  build: {
    outDir: at('../dist-demo'),
    emptyOutDir: true,
    target: [
      'es2022',
      'chrome111',
      'edge111',
      'firefox111',
      'safari16',
      'ios16',
    ],
  },
}));

export default config;
