import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const config = defineConfig({
  root: at('.'),
  // 데모는 공개 API만 쓴다. 'fullrate'는 패키지 진입점(src/index.ts)을 가리킨다.
  resolve: { alias: { fullrate: at('../src/index.ts') } },
  // 같은 네트워크의 휴대폰에서 열어 120Hz를 확인한다.
  server: { host: true },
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
});

export default config;
