import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { assertNoEmulatorInProduction } from '../../scripts/assert-no-emulator.mjs'
import react from '@vitejs/plugin-react'

const NOT_FOR_PHONES = /\.map$|^(sw\.js|_headers|robots\.txt|sitemap\.xml)$/

/** Tells the service worker which files make up the app, so it can save them all. */
function saveAppOffline(): Plugin {
  return {
    name: 'save-app-offline',
    apply: 'build',
    writeBundle({ dir = 'dist' }) {
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(join(dir).length + 1))
        .map((path) => path.replaceAll('\\', '/'))
        .filter((path) => !NOT_FOR_PHONES.test(path))
        .sort()
      const hash = createHash('sha256')
      for (const path of files) hash.update(path).update(readFileSync(join(dir, path)))

      const worker = join(dir, 'sw.js')
      const source = readFileSync(worker, 'utf8')
      const filled = source
        .replace("VERSION = 'dev'", `VERSION = '${hash.digest('hex').slice(0, 12)}'`)
        .replace(
          'BUILD_FILES = []',
          `BUILD_FILES = ${JSON.stringify(files.map((path) => `/${path}`))}`,
        )
      if (filled.includes("VERSION = 'dev'") || filled.includes('BUILD_FILES = []')) {
        this.error('sw.js: the lines that list the saved files are gone')
      }
      writeFileSync(worker, filled)
    },
  }
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const rawEmulator = process.env.VITE_USE_EMULATOR ?? env.VITE_USE_EMULATOR
  assertNoEmulatorInProduction(command, mode, rawEmulator, 'citizen')

  return {
    plugins: [react(), saveAppOffline()],
    server: { port: 5173 },
    build: {
      outDir: 'dist',
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) return 'firebase'
              if (id.includes('leaflet') || id.includes('react-leaflet')) return 'map'
              if (id.includes('framer-motion')) return 'animation'
              if (id.includes('lucide-react')) return 'icons'
              if (id.includes('react') || id.includes('react-dom') || id.includes('react-router'))
                return 'react-vendor'
              return 'vendor'
            }
          },
        },
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
    },
  }
})
