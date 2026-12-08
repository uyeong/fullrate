import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const PORT = 5199;
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// 데모 홈의 QR에 넣을, 같은 와이파이의 휴대폰이 열 수 있는 주소다.
const lan = Object.values(networkInterfaces())
  .flat()
  .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;
const config = defineConfig(({ command }) => ({
  root: at('.'),
  // 데모는 공개 API만 쓴다. 'fullrate'는 패키지 진입점(src/index.ts)을 가리킨다.
  resolve: { alias: { fullrate: at('../src/index.ts') } },
  // 같은 네트워크의 휴대폰에서 열어 120Hz를 확인한다.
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
