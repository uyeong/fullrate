import { dts } from 'rolldown-plugin-dts';
import { defineConfig } from 'vite';

const config = defineConfig({
  plugins: [dts()],
  // 플러그인이 만든 타입 선언(.d.ts)을 Vite의 TypeScript 변환이 다시 건드리면 declare 선언이 지워진다.
  oxc: { exclude: [/\.d\.[cm]?ts$/] },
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
      // 문자열로 주면 타입 선언(index.d)까지 같은 이름이 되어 index.ts로 나온다.
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    sourcemap: true,
    // 라이브러리는 이름을 줄이지 않고 내보낸다. 줄이는 일은 쓰는 쪽 번들러가 한다.
    minify: false,
  },
});

export default config;
