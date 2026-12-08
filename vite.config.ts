import { defineConfig } from 'vite';

const config = defineConfig({
  build: {
    // 지원 범위(package.json의 browserslist)에 맞춘다. Vite의 기본 대상은 iOS 16.0보다 높을 수 있다.
    target: [
      'es2022',
      'chrome111',
      'edge111',
      'firefox111',
      'safari16',
      'ios16',
    ],
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: 'fullrate',
    },
    sourcemap: true,
  },
});

export default config;
