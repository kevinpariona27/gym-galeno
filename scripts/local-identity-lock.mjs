import { resolve, join } from 'node:path';
import { mkdir, rmdir, realpath, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

export async function canonicalLocalDirectory(input) {
  const path = await realpath(resolve(input));
  if (path.startsWith('\\\\') || path.startsWith('//') || !(await stat(path)).isDirectory()) throw new Error('Non-local directory');
  return path;
}

// Crashed owners leave their lock in place; never remove an unknown lock.
export async function acquireLocalLock(stateDir) {
  const normalized = process.platform === 'win32' ? stateDir.toLowerCase() : stateDir;
  const key = createHash('sha256').update(normalized).digest('hex');
  const path = join(tmpdir(), `gym-identity-${key}.lock`);
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(path);
      return () => rmdir(path);
    } catch (error) {
      if (error?.code !== 'EEXIST' || attempt >= 100) throw error;
      await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
    }
  }
}
