import { copyFile, mkdir, rm } from 'node:fs/promises';

// JavaScript is bundled by Rollup; only stylesheets and licenses are copied.
export async function prepareMapAssets() {
  const dependencies = [
    {
      source: 'maplibre-gl',
      destination: 'maplibre-gl',
      files: ['dist/maplibre-gl.css', 'LICENSE.txt'],
    },
    {
      source: '@watergis/maplibre-gl-legend',
      destination: 'maplibre-gl-legend',
      files: ['dist/maplibre-gl-legend.css'],
    },
    {
      source: '@versatiles/style',
      destination: 'versatiles-style',
      files: ['LICENSE.md'],
    },
  ];

  for (const dependency of dependencies) {
    const source = new URL(`../node_modules/${dependency.source}/`, import.meta.url);
    const destination = new URL(`../assets/vendor/${dependency.destination}/`, import.meta.url);
    // Clear the old, separately served modules and hashed chunks from earlier builds.
    await rm(destination, { recursive: true, force: true });
    await mkdir(destination, { recursive: true });
    for (const file of dependency.files) {
      await copyFile(new URL(file, source), new URL(file.split('/').pop(), destination));
    }
  }
  console.log('Prepared map stylesheets and licenses.');
}
