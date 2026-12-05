import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  process.stdout.write('Usage: node scripts/build-api.mjs\nBuild the local Worker bundle after compiling the DB package; npm run build handles that order. No deployment or database writes.\n');
} else if (args.length) {
  process.stderr.write('Invalid build arguments. Use --help.\n');
  process.exitCode = 1;
} else {
  try {
    await build({
      entryPoints: [fileURLToPath(new URL('../apps/api/src/index.ts', import.meta.url))],
      outfile: fileURLToPath(new URL('../apps/api/dist/worker.mjs', import.meta.url)),
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      sourcemap: false,
      logLevel: 'silent'
    });
    process.stdout.write('Built local staff Worker: apps/api/dist/worker.mjs\n');
  } catch (error) {
    const details = error.errors?.map(item => item.text).join('\n') || error.message;
    process.stderr.write(`Worker bundle build failed: ${details}\n`);
    process.exitCode = 1;
  }
}
