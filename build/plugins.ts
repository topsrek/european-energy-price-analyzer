import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type { Plugin, Rolldown } from 'vite';
import { EARLY_LOAD_RECENT_REGION_CODES, EARLY_LOAD_REGION_CODES, earlyLoadScript } from './early-load.ts';

type Bundle = Rolldown.OutputBundle;

/** URLs of a page's chunk and its static imports, without those the entry already loads. */
const pageChunks = (bundle: Bundle, pageFile: string): string[] => {
  const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const collect = (fileName: string, seen: Set<string>) => {
    if (seen.has(fileName)) return seen;
    seen.add(fileName);
    byName.get(fileName)?.imports.forEach((imported) => collect(imported, seen));
    return seen;
  };

  const page = chunks.find((chunk) => chunk.facadeModuleId?.replace(/\\/g, '/').endsWith(pageFile));
  if (!page) throw new Error(`No chunk found for ${pageFile}`);
  const loaded = new Set<string>();
  chunks.filter((chunk) => chunk.isEntry).forEach((chunk) => collect(chunk.fileName, loaded));
  return [...collect(page.fileName, new Set())].filter((name) => !loaded.has(name)).map((name) => `/${name}`);
};

/** Puts the early-load script (build/early-load.ts) into index.html. */
export const earlyLoad = (): Plugin => {
  let dataBaseUrl = '';
  return {
    name: 'eepa-early-load',
    configResolved(config) {
      dataBaseUrl = String(config.env.VITE_DATA_BASE_URL ?? '').replace(/\/$/, '');
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle }) => {
        const script = earlyLoadScript({
          dataBaseUrl,
          regionCodes: EARLY_LOAD_REGION_CODES,
          recentRegionCodes: EARLY_LOAD_RECENT_REGION_CODES,
          chunks: bundle
            ? {
                region: pageChunks(bundle, '/src/pages/Index.tsx'),
                compare: pageChunks(bundle, '/src/pages/ComparisonPage.tsx'),
              }
            : { region: [], compare: [] },
        });
        // After the charset (which has to come first) and before the stylesheet (scripts wait for it).
        const charset = '<meta charset="UTF-8" />';
        if (!html.includes(charset)) throw new Error(`index.html lacks ${charset}`);
        return html.replace(charset, () => `${charset}\n    <script>${script}</script>`);
      },
    },
  };
};

/** Emits /sw.js with the list of this build's assets. */
export const serviceWorker = (): Plugin => {
  let root = '';
  return {
    name: 'eepa-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    generateBundle(_options, bundle) {
      // .woff is only the fallback for browsers without woff2.
      const assets = Object.keys(bundle)
        .filter((name) => name.startsWith('assets/') && !/\.(woff|map)$/.test(name))
        .map((name) => `/${name}`)
        .concat(fs.readdirSync(path.resolve(root, 'public/flags')).map((name) => `/flags/${name}`))
        .sort();
      const template = fs.readFileSync(path.resolve(root, 'build/service-worker.js'), 'utf-8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('= __ASSETS__', `= ${JSON.stringify(assets)}`),
      });
    },
  };
};

const COMPRESSIBLE_RE = /\.(js|css|html|svg|json|webmanifest|txt|xml)$/;
const MIN_COMPRESS_BYTES = 1024;

/** Writes .br and .gz copies next to text files; worker/server.py serves them (the proxy does not compress JS/CSS). */
export const precompress = (): Plugin => {
  let outDir = 'dist';
  const brotli = promisify(zlib.brotliCompress);
  const gzip = promisify(zlib.gzip);
  return {
    name: 'eepa-precompress',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const files = fs.readdirSync(outDir, { recursive: true, encoding: 'utf-8' })
        .filter((name) => COMPRESSIBLE_RE.test(name))
        .map((name) => path.join(outDir, name));
      await Promise.all(files.map(async (file) => {
        const source = fs.readFileSync(file);
        if (source.length < MIN_COMPRESS_BYTES) return;
        fs.writeFileSync(`${file}.br`, await brotli(source));
        fs.writeFileSync(`${file}.gz`, await gzip(source, { level: 9 }));
      }));
    },
  };
};
