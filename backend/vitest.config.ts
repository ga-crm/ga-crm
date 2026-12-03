import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    // Unit specs sit in the test/unit folder of their module (docs/kien-truc-backend.md, section 7);
    // test/architecture checks the code against that document
    include: ['src/**/*.spec.ts', 'test/architecture/**/*.spec.ts'],
  },
});
