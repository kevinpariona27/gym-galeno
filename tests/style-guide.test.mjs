import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const theme = await read('apps/web/src/theme.css');
const color = name => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(theme)?.[1] ?? assert.fail(`Missing --${name}`);
const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
  .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (one, two) => {
  const [low, high] = [light(one), light(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

test('A86 theme colors reach AA contrast where they are used', () => {
  const bases = ['background', 'sand', 'hover'];
  const pairs = [
    ...['foreground', 'muted-foreground', 'brand'].flatMap(text => bases.map(base => [text, base])),
    ['destructive', 'background'], ['success', 'success-soft'], ['warning', 'warning-soft'],
    ...['success-soft', 'warning-soft', 'destructive-soft'].map(base => ['foreground', base])
  ].map(([text, base]) => [`${text} on ${base}`, contrast(color(text), color(base)), 4.5]);
  pairs.push(['white on destructive', contrast('#ffffff', color('destructive')), 4.5]);
  pairs.push(['destructive icon on its notice', contrast(color('destructive'), color('destructive-soft')), 3]);
  for (const [name, found, least] of pairs) assert.ok(found >= least, `${name}: ${found.toFixed(2)}`);
});

test('A86 the written guide names the colors in use', async () => {
  const guide = await read('docs/style-guide.md');
  for (const [, token, value] of guide.matchAll(/^\| `([a-z-]+)` \| `(#[0-9A-F]{6})`/gm)) {
    assert.equal(color(token), value.toLowerCase(), token);
  }
});

test('A87 every provisional photo has a recorded source', async () => {
  const [guide, photos] = [await read('docs/style-guide.md'), await read('apps/web/src/photos.ts')];
  const files = [...photos.matchAll(/photos\/([a-z-]+)\.webp/g)].map(([, name]) => name);
  assert.ok(files.length > 0);
  for (const name of files) assert.ok(guide.includes(`\`${name}\``), name);
});
