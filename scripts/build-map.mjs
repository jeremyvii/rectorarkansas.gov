import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../node_modules/maplibre-gl/', import.meta.url);
const destination = new URL('../assets/vendor/maplibre-gl/', import.meta.url);

await mkdir(destination, { recursive: true });

// Serve MapLibre and its worker locally, preserving source maps and the license.
for (const file of [
  'dist/maplibre-gl.mjs',
  'dist/maplibre-gl.mjs.map',
  'dist/maplibre-gl-worker.mjs',
  'dist/maplibre-gl-worker.mjs.map',
  'dist/maplibre-gl.css',
  'LICENSE.txt',
]) {
  await copyFile(new URL(file, source), new URL(file.split('/').pop(), destination));
}

const { version } = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
console.log(`Prepared MapLibre GL JS ${version} in ${fileURLToPath(destination)}`);
