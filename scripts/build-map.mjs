import { copyFile, cp, mkdir, readFile, rm } from 'node:fs/promises';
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

const legendSource = new URL('../node_modules/@watergis/maplibre-gl-legend/', import.meta.url);
const legendDestination = new URL('../assets/vendor/maplibre-gl-legend/', import.meta.url);
await mkdir(legendDestination, { recursive: true });
for (const file of ['maplibre-gl-legend.es.js', 'maplibre-gl-legend.es.js.map', 'maplibre-gl-legend.css']) {
  await copyFile(new URL(`dist/${file}`, legendSource), new URL(file, legendDestination));
}
console.log('Prepared MapLibre legend assets.');

const styleSource = new URL('../node_modules/@versatiles/style/', import.meta.url);
const styleDestination = new URL('../assets/vendor/versatiles-style/', import.meta.url);
await mkdir(styleDestination, { recursive: true });
await copyFile(new URL('dist/index.js', styleSource), new URL('index.js', styleDestination));
await copyFile(new URL('LICENSE.md', styleSource), new URL('LICENSE.md', styleDestination));
// Preserve relative module imports and clear outdated hashed chunks after upgrades.
await rm(new URL('chunks/', styleDestination), { recursive: true, force: true });
await cp(new URL('dist/chunks/', styleSource), new URL('chunks/', styleDestination), { recursive: true });
console.log('Prepared VersaTiles style assets.');
