// Pack the page into one file that opens anywhere. node pen/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url), read = (name) => readFileSync(new URL(name, here), 'utf8').replaceAll('\r\n', '\n');
const font = (name) => readFileSync(new URL(name, here)).toString('base64');

export function page() {
  const code = (read('../arm.js') + read('reach.js') + read('page/page.js')).replace(/^import .*\n/gm, '').replace(/^export /gm, '');
  const parts = { '@@SHOW@@': font('page/Titan.woff2'), '@@TEXT@@': font('page/Quicksand.woff2'), '@@CODE@@': code };
  return Object.entries(parts).reduce((out, [k, v]) => out.replace(k, () => v), read('page/source.html'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('index.html', here), page());
