import { foldkit } from '@foldkit/vite-plugin';
import stylex from '@stylexjs/unplugin';
import tailwindcss from '@tailwindcss/vite';
import { statSync } from 'node:fs';

import type { Plugin, Rollup, ViteDevServer } from 'vite';
import { build } from 'vite';
import { defineConfig } from 'vite-plus';

// CONSENT MODE, INLINED FROM TYPESCRIPT.
//
// src/analytics/start.ts must run BEFORE gtag.js initializes, and it must not
// wait on the app bundle. Neither of the obvious routes gives both:
//
// - A module script importing src/analytics/start.ts is deferred AND Vite merges
//   it into the single app chunk, so consent would not register until ~570kB had
//   downloaded and parsed. Enabling `codeSplitting` does not separate them.
// - A hand-written inline script in the document runs at the right moment but is
//   untyped, unlinted, and cannot share the hostname list with entry.ts — the
//   duplication that makes a domain change silently disable measurement.
//
// So: bundle the TypeScript into one IIFE and inline the RESULT. The source
// stays a normal typed module under src/; the shipped page gets a blocking
// inline script with no extra request. `configFile: false` keeps this nested
// build from re-entering this config.
const CONSENT_ENTRY = 'src/analytics/start.ts';

// Alchemy sets this marker around the vite runs it drives.
const isUnderAlchemy = process.env['ALCHEMY_CLOUDFLARE_VITE_INJECTED'] === '1';

// A bundled entry, with each source file it was built from and that file's modification time.
interface Bundled {
  readonly code: string;
  readonly sources: ReadonlyMap<string, number>;
}

// The modification time of a file, or undefined once it is gone.
const modifiedAt = (file: string): number | undefined => {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
};

const bundleEntry = async (root: string, entry: string): Promise<Bundled> => {
  const result = await build({
    // No StyleX plugin, nor any other: the inlined entries are analytics modules that render nothing, so no stylex call is reachable from them.
    configFile: false,
    root,
    logLevel: 'error',
    build: {
      write: false,
      minify: true,
      lib: {
        entry,
        formats: ['iife'],
        name: 'skoreovaInlined',
        fileName: () => 'inlined.js',
      },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (bundle === undefined || !('output' in bundle)) {
    throw new Error(`documentAssets: ${entry} produced no output.`);
  }
  const chunk = bundle.output.find((item) => item.type === 'chunk');
  if (chunk === undefined || !('code' in chunk)) {
    throw new Error(`documentAssets: ${entry} produced no chunk.`);
  }
  // A literal </script> in the bundle would close the inline script early and spill the remainder into the document as markup.
  if (/<\/script/i.test(chunk.code)) {
    throw new Error(`documentAssets: ${entry} contains "</script" and cannot be inlined.`);
  }
  // Virtual modules, \0-prefixed, have no file to change.
  const files = chunk.moduleIds.filter((id) => !id.startsWith('\0'));
  return {
    code: chunk.code,
    sources: new Map(files.map((file) => [file, modifiedAt(file) ?? Number.NaN])),
  };
};

// A bundle is current while every file it was built from is unchanged; an edit to any of them, a
// new import included (its importer is one of them), or a deleted file rebuilds it.
const isCurrent = (bundled: Bundled): boolean =>
  [...bundled.sources].every(([file, time]) => modifiedAt(file) === time);

const DOCUMENT_ASSETS = 'virtual:skoreova/document-assets';
const RESOLVED_DOCUMENT_ASSETS = `\0${DOCUMENT_ASSETS}`;

// The one stylesheet, which the client entry imports.
const STYLESHEET = '/src/styles.css';

const HERO_IMAGE = 'src/assets/hero.webp';

// Archivo's latin file, which every line of the page needs, the above-the-fold intro included. The
// latin-ext file loads only where a page draws one of its characters.
const PRELOADED_FONTS: ReadonlyArray<string> = ['archivo-latin.woff2'];

// What src/document-assets.d.ts declares, apart from the consent script.
interface DocumentAssets {
  readonly inlineStylesheets: Readonly<Record<string, string>>;
  readonly developmentStylesheets: ReadonlyArray<string>;
  readonly heroImage: string | undefined;
  readonly fonts: ReadonlyArray<string>;
}

const NO_DOCUMENT_ASSETS: DocumentAssets = {
  inlineStylesheets: {},
  developmentStylesheets: [],
  heroImage: undefined,
  fonts: [],
};

// The client build's stylesheet, hero photo and fonts, under the URLs the build serves them at.
const builtDocumentAssets = (bundle: Rollup.OutputBundle, base: string): DocumentAssets => {
  const assets = Object.values(bundle).filter((item) => item.type === 'asset');
  const emitted = (source: string): string => {
    const matches = assets.filter((asset) =>
      asset.originalFileNames.some((name) => name.endsWith(source)),
    );
    const asset = matches[0];
    if (matches.length !== 1 || asset === undefined) {
      throw new Error(
        `documentAssets: expected exactly one emitted asset from ${source}, found ${matches.length}.`,
      );
    }
    return `${base}${asset.fileName}`;
  };
  const stylesheets = assets.filter((asset) => asset.fileName.endsWith('.css'));
  // More than one stylesheet would mean per-chunk CSS emission has begun; inlining only the first would ship the rest still render-blocking, with nothing visibly different.
  if (stylesheets.length !== 1) {
    throw new Error(
      `documentAssets: expected exactly one stylesheet, found ${stylesheets.length}.`,
    );
  }
  return {
    inlineStylesheets: Object.fromEntries(
      stylesheets.map((stylesheet) => {
        if (typeof stylesheet.source !== 'string') {
          throw new Error(`documentAssets: ${stylesheet.fileName} is not a text asset.`);
        }
        // A literal </style> in the CSS would close the tag early and spill the remainder into the document as markup.
        if (stylesheet.source.includes('</style>')) {
          throw new Error(
            `documentAssets: ${stylesheet.fileName} contains "</style>" and cannot be inlined.`,
          );
        }
        return [`${base}${stylesheet.fileName}`, stylesheet.source];
      }),
    ),
    developmentStylesheets: [],
    heroImage: emitted(HERO_IMAGE),
    fonts: PRELOADED_FONTS.map(emitted),
  };
};

// The development server's assets carry no stylesheet, so the document links the source one, and the fonts are preloaded under the URL the server rewrote the stylesheet's url() to.
const developmentDocumentAssets = async (server: ViteDevServer): Promise<DocumentAssets> => {
  // `?direct` asks for the stylesheet as CSS, as its link tag does, not as a JS module.
  const served = await server.transformRequest(`${STYLESHEET}?direct`);
  return {
    inlineStylesheets: {},
    developmentStylesheets: [STYLESHEET],
    heroImage: `/${HERO_IMAGE}`,
    fonts: PRELOADED_FONTS.map((font) => {
      const href = served?.code.match(
        new RegExp(`url\\(["']?([^"')]*/${font.replace('.', '\\.')})["']?\\)`),
      )?.[1];
      if (href === undefined) {
        throw new Error(`documentAssets: ${STYLESHEET} as served asks for no ${font}.`);
      }
      return href;
    }),
  };
};

const documentAssetsModule = (consentScript: string, assets: DocumentAssets): string =>
  [
    `export const consentScript = ${JSON.stringify(consentScript)};`,
    `export const inlineStylesheets = ${JSON.stringify(assets.inlineStylesheets)};`,
    `export const developmentStylesheets = ${JSON.stringify(assets.developmentStylesheets)};`,
    `export const heroImage = ${assets.heroImage === undefined ? 'undefined' : JSON.stringify(assets.heroImage)};`,
    `export const fonts = ${JSON.stringify(assets.fonts)};`,
  ].join('\n');

/**
 * Provides `virtual:skoreova/document-assets`, the build-time values src/document.ts places in the
 * document: the inlined consent script, and the stylesheet, hero photo and fonts of the client
 * build.
 *
 * A production build reads the client build's output, which Foldkit's build completes before the
 * server build that loads the module; the plugin instance is shared across those environments. The
 * development server supplies its own URLs, and a test run gets empty values.
 *
 * @param root The app's root directory, which the consent entry resolves from.
 */
export const documentAssets = (root: string): Plugin => {
  let consent: Bundled | undefined;
  let built: DocumentAssets | undefined;
  let server: ViteDevServer | undefined;
  return {
    name: 'skoreova:document-assets',
    sharedDuringBuild: true,
    configureServer: (devServer) => {
      server = devServer;
    },
    resolveId: (id) => (id === DOCUMENT_ASSETS ? RESOLVED_DOCUMENT_ASSETS : undefined),
    writeBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (this.environment.name === 'client') {
          built = builtDocumentAssets(bundle, this.environment.config.base);
        }
      },
    },
    async load(id) {
      if (id !== RESOLVED_DOCUMENT_ASSETS) return undefined;
      if (isUnderVitest) return documentAssetsModule('', NO_DOCUMENT_ASSETS);
      // Cached, and rebuilt only when a file the bundle was built from has changed: the development server reloads the module on every such change, and a rebuild takes 0.6–1.4s.
      if (consent === undefined || !isCurrent(consent)) {
        consent = await bundleEntry(root, CONSENT_ENTRY);
      }
      for (const file of consent.sources.keys()) this.addWatchFile(file);
      if (this.environment.mode === 'build') {
        if (built === undefined) {
          throw new Error('documentAssets: the server build ran before the client build.');
        }
        return documentAssetsModule(consent.code, built);
      }
      if (server === undefined) {
        throw new Error('documentAssets: neither a client build nor a dev server to read.');
      }
      return documentAssetsModule(consent.code, await developmentDocumentAssets(server));
    },
  };
};

// The Foldkit plugin runs in tests too. It brands view-function identity, and
// that IS the differ's second axis: an identity mismatch replaces a node where a
// bare tag match would have patched it. Dropping the plugin wholesale left these
// tests diffing on tag and position alone while production diffed on identity
// too.

// Pins the inner dev server's port under `alchemy dev` (web 5273, platform
// 5274, studio 5275). Alchemy starts each app's vite with an inline
// `server: { port: 0 }` meaning "any port" — Vite resolves the 0 to its
// 5173 default, all three apps then race for it, and whoever loses silently
// shifts one over, serving one app's traffic from another's URL. The inline
// config outranks this file's `server.port`, so the pin rides a plugin
// `config` hook, which Vite merges after the inline config. Gated on the
// env marker alchemy sets around its vite runs, so `vp dev`, tests, and
// builds keep Vite's own behavior.
const pinAlchemyDevPort = (port: number): Plugin => ({
  name: 'skoreova:pin-alchemy-dev-port',
  config: () => (isUnderAlchemy ? { server: { port, strictPort: true } } : {}),
});

/**
 * The StyleX options every config of this app passes, the browser-test one included.
 *
 * `useCSSLayers` with a prefix nests StyleX's priority layers under one `stylex` layer, which
 * src/styles.css declares last, after Tailwind's; see the cascade note there. Without it StyleX
 * emits unlayered rules, and an unlayered rule beats every layered Tailwind utility.
 */
export const stylexOptions = { useCSSLayers: { prefix: 'stylex' } } as const;

// Vitest serves a test run from a Vite server with no HTTP server, and the Vite entry's CSS-update
// timer is cleared only when an HTTP server closes, so it would outlive the run. The Rollup entry
// carries the same transform without it, as on the platform.
const isUnderVitest = process.env['VITEST'] !== undefined;

export default defineConfig({
  // IPv4 loopback, explicitly: under `alchemy dev` all three apps' inner
  // vite servers race for ports, and a dual-stack bind lets two of them
  // "own" the same port (one v4, one v6) — the workerd proxy then routes
  // one app’s traffic to another. On one family the collision is real and
  // vite increments to a free port instead.
  server: { host: '127.0.0.1' },
  plugins: [
    isUnderVitest ? stylex.rollup(stylexOptions) : stylex.vite(stylexOptions),
    ...tailwindcss(),
    ...foldkit({
      // The development server renders pages through the same entry the deployed Worker calls, so a hydration mismatch shows up while editing rather than after a deploy. The build generates that Worker from the entry and prerenders its `prerenderPaths` into static pages.
      ssr: {
        serverEntry: '/src/entry.server.ts',
        clientEntry: '/src/entry.ts',
        build: { prerender: true },
      },
    }),
    documentAssets(import.meta.dirname),
    pinAlchemyDevPort(5273),
  ],
  optimizeDeps: {
    entries: ['src/entry.ts'],
    // The plugin's per-module transform injects the foldkit/brand import, so the optimizer's crawl never sees it. Left undeclared, the first page load on a cold cache (fresh install, changed lockfile) discovers it, re-optimizes, and reloads the page. effect/http and @effect/platform-browser are imported by foldkit alone, which the plugin keeps out of pre-bundling, so the crawl never reaches them either; served unbundled, each pulled a second copy of effect's modules into the page, 195 requests and 17 MB for effect/http, 166 and 16 MB for @effect/platform-browser. foldkit's other bare imports are the app's own (effect, effect/Function) or never reach the browser. The browser test suite declares both separately in vite.browser.config.ts, which does not inherit this file.
    include: ['foldkit/brand', 'effect/http', '@effect/platform-browser'],
  },
  test: {
    name: 'landing-page',
    // Compiled modules persist in node_modules/.vitest-cache between runs; recompiling them was most of this project's time. Set per project, because a project named by its config file does not inherit the root's test options.
    fsModuleCache: true,
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.browser.test.ts'],
    // src/analytics/gtag.test.ts reads and assigns window.dataLayer.
    environment: 'happy-dom',
    // Inlining foldkit and @foldkit/ui keeps component rendering on the same runtime instance as Scene.
    server: { deps: { inline: ['foldkit', '@foldkit/ui'] } },
  },
});
