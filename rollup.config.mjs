import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';
import terser from '@rollup/plugin-terser';
import { prepareMapAssets } from './scripts/build-map.mjs';

const require = createRequire(import.meta.url);
const workerImport = 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
const workerId = '\0maplibre-worker-source';
const runFile = promisify(execFile);
const styleBuilder = fileURLToPath(new URL('./scripts/build-style.mjs', import.meta.url));

function sharedPlugins() {
  return [
    nodeResolve({ browser: true }),
    commonjs(),
    typescript({ tsconfig: './tsconfig.json' }),
    terser({ module: true, maxWorkers: 1 }),
  ];
}

function onwarn(warning, warn) {
  // A missing dependency must fail the build instead of becoming a browser import.
  if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
  warn(warning);
}

const mapConfig = {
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
      async buildStart() {
        this.addWatchFile(styleBuilder);
        // A fresh process picks up generator edits during watch rebuilds.
        const { stdout } = await runFile(process.execPath, [styleBuilder]);
        if (stdout) process.stdout.write(stdout);
        await prepareMapAssets();
      },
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
    ...sharedPlugins(),
  ],
  onwarn,
};

const searchConfig = {
  input: 'src/ordinance-search.ts',
  output: {
    file: 'assets/js/ordinance-search.min.js',
    format: 'es',
    sourcemap: true,
  },
  plugins: sharedPlugins(),
  onwarn,
};

export default options => {
  const configurations = { map: mapConfig, search: searchConfig };
  if (!options.configTarget) return Object.values(configurations);
  const config = configurations[options.configTarget];
  if (!config) throw new Error(`Unknown build target: ${options.configTarget}`);
  return config;
};
