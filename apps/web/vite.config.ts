import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { publicCatalogDocs } from './public-catalog-docs.ts';

const rawPort = process.env.GYM_API_PORT ?? '8787';
if (!/^[0-9]+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
  throw new Error('GYM_API_PORT must be a local port between 1 and 65535');
}
const proxy = { '/api/v1': { target: `http://127.0.0.1:${Number(rawPort)}` } };

function staticWorker(): Plugin {
  let root: string;
  return {
    name: 'gym-static-worker',
    enforce: 'post',
    apply: 'build',
    configResolved(config) { root = config.root; },
    async generateBundle(_options, bundle) {
      const template = await readFile(resolve(root, 'public/sw.js'), 'utf8');
      const assets: [string, string | Uint8Array][] = [];
      for (const file of Object.values(bundle)) {
        // The deployed asset server redirects /index.html to /.
        const path = file.fileName === 'index.html' ? '/' : '/' + file.fileName;
        if (file.fileName === 'index.html' || /^assets\/[^/]+(\.(js|css)|-latin-(?!ext-)[^/]+\.woff2)$/.test(file.fileName)) {
          assets.push([path, file.type === 'chunk' ? file.code : file.source]);
        }
      }
      if (!assets.some(([path]) => path === '/')) throw new Error('Missing built index.html');
      for (const path of ['/icon.svg', '/manifest.webmanifest']) {
        assets.push([path, await readFile(resolve(root, 'public', path.slice(1)))]);
      }
      assets.sort(([a], [b]) => a.localeCompare(b));
      const hash = createHash('sha256').update(template);
      // Refresh cached HTML when the asset response policy changes.
      hash.update(await readFile(resolve(root, 'public/_headers')));
      for (const [path, content] of assets) hash.update(JSON.stringify(path)).update(content);
      const paths = assets.map(([path]) => path);
      const source = template.replace("'BUILD_VERSION'", JSON.stringify(hash.digest('hex')))
        .replace("'BUILD_ASSETS'", JSON.stringify(paths));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    }
  };
}

export default defineConfig({
  plugins: [tailwindcss(), publicCatalogDocs(), staticWorker()],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  server: { host: '127.0.0.1', proxy },
  preview: { host: '127.0.0.1', proxy }
});
