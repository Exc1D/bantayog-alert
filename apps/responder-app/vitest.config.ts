import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@bantayog\/shared-ui$/,
        replacement: path.resolve(__dirname, '../../packages/shared-ui/src/index.ts'),
      },
      {
        find: /^@bantayog\/shared-ui\/image-compress$/,
        replacement: path.resolve(__dirname, '../../packages/shared-ui/src/image-compress.ts'),
      },
      {
        find: /^@bantayog\/shared-ui\/(sky|bantay|town-views)$/,
        replacement: path.resolve(__dirname, '../../packages/shared-ui/src/town/$1'),
      },
      {
        find: /^@bantayog\/shared-types/,
        replacement: path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      },
      {
        find: /^@bantayog\/shared-validators/,
        replacement: path.resolve(__dirname, '../../packages/shared-validators/src/index.ts'),
      },
    ],
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./src/vitest.setup.ts'],
    // One test reads the colors. The others need no styles.
    css: { include: [/design-tokens/] },
  },
})
