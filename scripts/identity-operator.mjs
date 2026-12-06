import { canonicalLocalDirectory, acquireLocalLock } from './local-identity-lock.mjs';
import { openLocalIdentity, migrateIdentity, localIdentityMigrations } from './local-identity.mjs';

const commands = ['migrate', 'bootstrap', 'status', 'recover-sole-admin'];

const help = `Local-only identity operator (run npm run build before state operations)
Usage: node scripts/identity-operator.mjs <migrate|bootstrap|status|recover-sole-admin> --state-dir <existing-local-directory>
Bootstrap reads JSON with name, dni, email and password from non-terminal stdin. Never pass credentials as arguments.
Sole Admin recovery reads email, observedDni, originalDocumentChecked and temporaryPassword from non-terminal stdin.
An authorized operator must verify the original physical document before asserting originalDocumentChecked.
Only local persistence is supported; remote and unknown flags are rejected.
`;
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  process.stdout.write(help);
} else if (args.length !== 3 || !commands.includes(args[0]) || args[1] !== '--state-dir' || !args[2] || args[2].startsWith('-')) {
  process.stderr.write('Invalid command or arguments.\n');
  process.exitCode = 1;
} else {
  let operators;
  const recovering = args[0] === 'recover-sole-admin';
  const needsInput = recovering || args[0] === 'bootstrap';
  try {
    operators = await import('@gym/db');
    if ((args[0] === 'bootstrap' && operators.BOOTSTRAP_RETURNS_ID !== true)
      || (recovering && (typeof operators.recoverSoleAdmin !== 'function'
        || typeof operators.validateSoleAdminRecovery !== 'function'))) {
      operators = null;
      throw new Error('Stale identity package');
    }
  }
  catch {
    process.stderr.write('Built identity package unavailable. Run npm run build.\n');
    process.exitCode = 1;
  }
  if (operators) {
  const { bootstrap, identityStatus, validateBootstrap, recoverSoleAdmin, validateSoleAdminRecovery } = operators;
  let input;
  if (needsInput) {
    try {
      if (process.stdin.isTTY) throw new Error('Terminal input is not accepted');
      let raw = '';
      const decoder = recovering ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }) : null;
      if (!decoder) process.stdin.setEncoding('utf8');
      for await (const chunk of process.stdin) {
        raw += decoder ? decoder.decode(chunk, { stream: true }) : chunk;
        if (raw.length > 16384) throw new Error('Input too large');
      }
      if (decoder) raw += decoder.decode();
      input = (recovering ? validateSoleAdminRecovery : validateBootstrap)(JSON.parse(raw));
    } catch { input = null; }
  }
  if (needsInput && !input) {
    process.stderr.write(recovering ? 'Invalid recovery input.\n' : 'Invalid bootstrap input.\n');
    process.exitCode = 1;
  } else {
    let local, release;
    try {
      const stateDir = await canonicalLocalDirectory(args[2]);
      release = await acquireLocalLock(stateDir);
      local = await openLocalIdentity(stateDir);
      if (args[0] === 'migrate') {
        await migrateIdentity(local.db);
        process.stdout.write('{"migrated":true}\n');
      } else if (args[0] === 'status') {
        process.stdout.write(JSON.stringify(await identityStatus(local.db)) + '\n');
      } else if (!(await identityStatus(local.db)).migrated) {
        process.stderr.write('Migration required.\n');
        process.exitCode = 1;
      } else if (recovering) {
        const versions = localIdentityMigrations.map(name => Number(name.split('_')[0]));
        const placeholders = versions.map(() => '?').join(', ');
        const ready = await local.db.prepare(`
          SELECT count(*) AS n FROM identity_migrations WHERE version IN (${placeholders})`).bind(...versions).first();
        if (ready?.n !== versions.length) {
          process.stderr.write('Migration required.\n');
          process.exitCode = 1;
        } else if (await recoverSoleAdmin(local.db, input)) {
          process.stdout.write('{"recovered":true}\n');
        } else {
          process.stderr.write('Sole administrator recovery refused.\n');
          process.exitCode = 1;
        }
      } else {
        const staffId = await bootstrap(local.db, input);
        if (staffId) process.stdout.write(JSON.stringify({ created: true, staffId }) + '\n');
        else {
          process.stderr.write('An administrator already exists.\n');
          process.exitCode = 1;
        }
      }
    } catch (error) {
      if (error?.disposalUncertain) release = null;
      process.stderr.write('Local identity operation failed.\n');
      process.exitCode = 1;
    } finally {
      try { if (local) await local.close(); }
      catch { release = null; process.stderr.write('Local identity operation failed.\n'); process.exitCode = 1; }
      if (release) await release();
    }
  }
  }
}
