import { osm, inlineSources } from '@versatiles/style';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../assets/tiles/osm-vector/', import.meta.url);
const destination = new URL('style.json', directory);

const style = osm({
  theme: 'colorful',
  text: { language: 'en' },
});

const json = `${JSON.stringify(await inlineSources(style))}\n`;
await mkdir(directory, { recursive: true });
let previous;
try {
  previous = await readFile(destination, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// Avoid unnecessary Jekyll rebuilds when watching TypeScript changes.
if (previous !== json) await writeFile(destination, json);
console.log('Prepared basemap style JSON.');
