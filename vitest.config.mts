import { defineConfig } from 'vitest/config';

// DOM을 다루는 드라이버와 파사드의 테스트는 jsdom에서 돈다.
const domTests = [
  'src/drivers/**/*.test.ts',
  'src/view/**/*.test.ts',
  'src/Fullrate.test.ts',
  'src/Scroll.test.ts',
];
const config = defineConfig({
  test: {
    // 드라이버 테스트를 쓰기 전에도 테스트 명령이 실패하지 않게 한다.
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // 타입만 선언한 파일과 다시 내보내기만 하는 진입점은 실행할 코드가 없다.
      exclude: [
        'src/**/*.test.ts',
        'src/testing/**',
        'src/drivers/Driver.ts',
        'src/index.ts',
      ],
      thresholds: { lines: 70, branches: 70, functions: 70, statements: 70 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'rules',
          include: ['src/**/*.test.ts'],
          exclude: domTests,
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'drivers',
          include: domTests,
          environment: 'jsdom',
        },
      },
    ],
  },
});

export default config;
