import { foldkit } from '@foldkit/vite-plugin';
import stylex from '@stylexjs/unplugin';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from 'vite-plus/test/browser-playwright';
import { defineConfig } from 'vite-plus';

import { documentAssets, stylexOptions } from './vite.config';

// The half of web’s suite that a fake DOM cannot answer for: computed
// visibility, painted geometry, stroke-dashoffset, IntersectionObserver on an
// inner SVG node, and a real stylesheet to read `prefers-reduced-motion` rules
// out of. Browser mode and a Node-based environment cannot coexist in one
// project, so this is a second project over the same package — the shape
// Vitest’s own docs prescribe, and the reason the root config can no longer
// derive its project list from `workspaces`: a package is not a runner.
//
// A sidecar config file rather than an inline project entry in the root, for
// two reasons. `npx vp test run` inside this app keeps working (it runs the
// fast half from vite.config.ts, and this half with `--config`), and inline
// entries take their root from the ROOT project unless told otherwise, which
// silently matches zero files.
//
// The plugins are repeated rather than imported from vite.config.ts on
// purpose: `mergeConfig` concatenates arrays, so inheriting that config would
// also inherit its `include` and hand this runner the pure tests as well. Keep
// the two lists in step by hand — StyleX through its Vite entry, the one that
// serves the compiled rules to the page, because the tests read the header's
// computed styles (its CSS-update timer stops with the runner's HTTP server);
// tailwind because the tests read real stylesheet rules; foldkit because the
// identity branding must match what a build produces; the document assets
// because the hydration tests render through the server entry, which imports them.
export default defineConfig({
  plugins: [
    stylex.vite(stylexOptions),
    ...tailwindcss(),
    ...foldkit(),
    documentAssets(import.meta.dirname),
  ],
  optimizeDeps: {
    // The optimizer's initial crawl can only find imports that appear in source, and foldkit/brand arrives injected by the plugin's per-module transform instead. Left undeclared, a cold cache (fresh install, changed lockfile) discovers it mid-run and the re-optimization's full-page reload tears down the running suite. effect/http and @effect/platform-browser are imported by foldkit alone, which the plugin keeps out of pre-bundling, so the crawl misses them the same way. The devtools overlay's own imports are declared by the plugin itself since @foldkit/vite-plugin 0.20.1.
    include: ['foldkit/brand', 'effect/http', '@effect/platform-browser'],
  },
  test: {
    name: 'landing-page-browser',
    include: ['src/**/*.browser.test.ts'],
    setupFiles: ['src/browser-test.setup.ts'],
    // One file at a time. Every file mounts the whole landing page, whose
    // motion runs on every frame for as long as the page is open (the marquee
    // drifts at rest), and the assertions read painted geometry and wait on
    // renders. Files run side by side in two engines starved one another until
    // Playwright's role lookups over the page timed out.
    fileParallelism: false,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      // WebKit is Safari’s engine, so the overlay’s transform/visibility CSS
      // is verified there too. Note: neither engine renders the browser’s own
      // toolbar, so this can’t reproduce the original mobile-Safari safe-area
      // residue — it guards the fix’s invariant (a closed overlay is never
      // painted), which is the browser-agnostic root cause of that bug.
      instances: [{ browser: 'chromium' }, { browser: 'webkit' }],
    },
  },
});
