import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['AGENTS.md', 'MEMORY.md', 'README.md', 'docs/requirements.md', 'docs/architecture.md', 'docs/permissions.md', 'docs/delivery-plan.md', 'odd/tasks/local-foundation.md'];
const documents = new Map(files.map(file => [file, readFileSync(resolve(root, file), 'utf8')]));
const requirements = documents.get('docs/requirements.md');
const defined = new Set();
const errors = [];
for (const match of requirements.matchAll(/^\|\s*([BPA]\d{2,3})\s*\|/gm)) {
  if (defined.has(match[1])) errors.push(`Duplicate definition: ${match[1]}`);
  defined.add(match[1]);
}

function references(text) {
  const result = new Set();
  for (const match of text.matchAll(/\b([BPA])(\d{2,3})(?:\s*[–-]\s*\1(\d{2,3}))?\b/g)) {
    const start = Number(match[2]);
    const end = match[3] ? Number(match[3]) : start;
    if (end < start) { errors.push(`Invalid range: ${match[0]}`); continue; }
    for (let n = start; n <= end; n++) result.add(`${match[1]}${String(n).padStart(2, '0')}`);
  }
  return result;
}

let links = 0;
for (const [file, content] of documents) {
  for (const id of references(content)) if (!defined.has(id)) errors.push(`${file}: undefined ${id}`);
  for (const match of content.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
    const [path, fragment] = target.split('#');
    const fullPath = path ? resolve(root, dirname(file), decodeURIComponent(path)) : resolve(root, file);
    links++;
    if (!existsSync(fullPath)) { errors.push(`${file}: missing link ${target}`); continue; }
    if (fragment) {
      const headings = readFileSync(fullPath, 'utf8').match(/^#{1,6}\s+.+$/gm) ?? [];
      const anchors = headings.map(heading => heading.replace(/^#+\s+/, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-'));
      if (!anchors.includes(decodeURIComponent(fragment))) errors.push(`${file}: missing anchor ${target}`);
    }
  }
}
const delivery = documents.get('docs/delivery-plan.md').split('\n').filter(line => /^\| U\d+\s*\|/.test(line)).join('\n');
const covered = references(delivery);
for (const id of defined) if (id.startsWith('A') && !covered.has(id)) errors.push(`Missing delivery coverage: ${id}`);
const count = prefix => [...defined].filter(id => id.startsWith(prefix)).length;
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Definitions: B: ${count('B')}, P: ${count('P')}, A: ${count('A')}; delivery coverage: ${[...defined].filter(id => id.startsWith('A') && covered.has(id)).length}; local links: ${links}`);
}
