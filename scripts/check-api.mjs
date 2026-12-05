import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../node_modules/@redocly/cli/bin/cli.js', import.meta.url));
const config = fileURLToPath(new URL('../redocly.yaml', import.meta.url));
if (process.argv.length > 3) {
  console.error('Usage: node scripts/check-api.mjs [openapi-file]');
  process.exit(2);
}
if (!existsSync(cli)) {
  console.error('Local @redocly/cli is not installed; install the pinned project dependencies.');
  process.exit(1);
}
const target = process.argv[2] ?? fileURLToPath(new URL('../docs/api/identity.openapi.json', import.meta.url));
const result = spawnSync(process.execPath, [cli, 'lint', '--config', config, target], { stdio: 'inherit' });
if (result.error) console.error(`Unable to start local validator: ${result.error.message}`);
process.exit(result.status ?? 1);
