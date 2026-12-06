import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { canonicalLocalDirectory, acquireLocalLock } from './local-identity-lock.mjs';
import { localIdentityMigrations, openLocalIdentity } from './local-identity.mjs';

const help = 'Local-only API (run npm run build first)\nUsage: node scripts/dev-api.mjs --state-dir <existing-local-directory> [--port <0-65535>]\n';
const args = process.argv.slice(2);
function parse(input) {
  const result = { port: 8787 };
  const seen = new Set();
  for (let i = 0; i < input.length; i += 2) {
    const key = input[i], value = input[i + 1];
    if (!['--state-dir', '--port'].includes(key) || seen.has(key) || !value || value.startsWith('-')) return null;
    seen.add(key);
    if (key === '--state-dir') result.stateDir = value;
    else {
      if (!/^\d+$/.test(value) || Number(value) > 65535) return null;
      result.port = Number(value);
    }
  }
  return result.stateDir ? result : null;
}
if (args.length === 1 && args[0] === '--help') {
  process.stdout.write(help);
} else {
  const options = parse(args);
  if (!options) {
    process.stderr.write('Invalid arguments.\n');
    process.exitCode = 1;
  } else {
    let stopping = false, stop;
    const stopped = new Promise(resolve => { stop = resolve; });
    const requestStop = () => { stopping = true; stop(); };
    process.on('SIGINT', requestStop);
    process.on('SIGTERM', requestStop);
    process.on('message', message => { if (message?.type === 'shutdown') requestStop(); });
    let local, release;
    try {
      const scriptPath = fileURLToPath(new URL('../apps/api/dist/worker.mjs', import.meta.url));
      try { await access(scriptPath); }
      catch { throw new Error('Built Worker unavailable. Run npm run build.'); }
      const stateDir = await canonicalLocalDirectory(options.stateDir);
      release = await acquireLocalLock(stateDir);
      if (!stopping) {
        local = await openLocalIdentity(stateDir, {
          scriptPath, port: options.port, medicalKey: process.env.GYM_LOCAL_MEDICAL_KEY_HEX,
          qrSigningKey: process.env.QR_SIGNING_KEY_HEX
        });
        let versions;
        const requiredVersions = localIdentityMigrations.map(name => Number(name.split('_')[0]));
        try {
          const placeholders = requiredVersions.map(() => '?').join(', ');
          versions = await local.db.prepare(`SELECT version FROM identity_migrations WHERE version IN (${placeholders})`).bind(...requiredVersions).all();
        } catch { throw new Error('Migration required.'); }
        if (versions.results.length !== requiredVersions.length) throw new Error('Migration required.');
        const url = await local.ready;
        if (!stopping) {
          process.stdout.write(url.href + '\n');
          await stopped;
        }
      }
    } catch (error) {
      if (error?.disposalUncertain) release = null;
      const message = ['Migration required.', 'Built Worker unavailable. Run npm run build.'].includes(error?.message) ? error.message : 'Local API startup failed.';
      process.stderr.write(message + '\n');
      process.exitCode = 1;
    } finally {
      try { if (local) await local.close(); }
      catch { release = null; process.stderr.write('Local API disposal failed; lock retained.\n'); process.exitCode = 1; }
      if (release) {
        try { await release(); }
        catch { process.stderr.write('Local API lock release failed.\n'); process.exitCode = 1; }
      }
      if (process.connected) process.disconnect();
    }
  }
}
