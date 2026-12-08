import { defineConfig } from 'vite';

const config = defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: 'fullrate',
    },
    sourcemap: true,
  },
});

export default config;
