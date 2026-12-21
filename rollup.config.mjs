import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';
import terser from '@rollup/plugin-terser';
import { prepareMapAssets } from './scripts/build-map.mjs';

const require = createRequire(import.meta.url);
const workerImport = 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
const workerId = '\0maplibre-worker-source';

export default {
  input: 'src/zoning-map.ts',
  output: {
    file: 'assets/js/zoning-map.min.js',
    format: 'es',
    sourcemap: true,
    inlineDynamicImports: true,
  },
  plugins: [
    {
      name: 'map-assets',
      buildStart: prepareMapAssets,
    },
    {
      name: 'inline-maplibre-worker',
      resolveId(id) {
        if (id === workerImport) return workerId;
      },
      async load(id) {
        if (id !== workerId) return;
        const workerPath = require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs');
        this.addWatchFile(workerPath);
        const source = (await readFile(workerPath, 'utf8'))
          .replace(/^\/\/# sourceMappingURL=.*$/gm, '');
        return `export default ${JSON.stringify(source)};`;
      },
    },
    nodeResolve({ browser: true }),
    commonjs(),
    typescript({ tsconfig: './tsconfig.json' }),
    terser({ module: true, maxWorkers: 1 }),
  ],
  onwarn(warning, warn) {
    // A missing dependency must fail the build instead of becoming a browser import.
    if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
    warn(warning);
  },
};
