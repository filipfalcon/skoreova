import * as Alchemy from 'alchemy';
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';

export default Alchemy.Stack(
  'Skoreova',
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    // PRODUCTION KEEPS THE NAMES IT WAS FIRST DEPLOYED UNDER. Alchemy derives
    // each physical name from a random instance id kept in the state store;
    // that state was lost to a replaced encryption key, so without these the
    // next deploy would mint new Workers and a new, empty ticker namespace
    // beside the live ones. Pinned, `alchemy deploy --adopt` takes the live
    // resources back. Every other stage keeps the derived names.
    const stage = yield* Alchemy.Stage;
    const production = stage === 'production';

    const landingPage = yield* Cloudflare.Website.Foldkit('LandingPage', {
      ...(production ? { name: 'skoreova-landingpage-production-ddjgh75tppmnzfr4' } : {}),
      rootDir: 'applications/landing-page',
      workersDev: {
        enabled: false,
        previewsEnabled: false,
      },
      domain: {
        name: 'skoreova.com',
        aliases: ['skoreova.cz'],
      },
      dev: { port: 5180, strictPort: true },
      // The Worker is the one Foldkit generates from the server entry. The pages the build prerenders are files the asset layer serves under the default HTML handling; any other path reaches the Worker, which renders it with a 404.
      // `nosniff` holds the browser to each file's declared Content-Type; the Worker's own responses carry it from the server entry.
      assets: {
        headers: '/*\n  X-Content-Type-Options: nosniff\n',
      },
    });

    // The ticker’s club percentages — ONE KV key holding all clubs as one
    // JSON document ('ticker:clubs'). The platform Worker below both
    // refreshes it (daily cron) and serves it (/api/ticker), so reads stay
    // a single KV get per pageview behind the edge cache.
    const tickerKv = yield* Cloudflare.KV.Namespace('Ticker', {
      ...(production ? { title: 'Skoreova-Ticker-production-nbtdvvyu6n4ldis4' } : {}),
    });

    const platform = yield* Cloudflare.Website.Foldkit('Platform', {
      ...(production ? { name: 'skoreova-platform-production-ox5xyvdpj2l7newf' } : {}),
      rootDir: 'applications/platform',
      workersDev: {
        enabled: false,
        previewsEnabled: false,
      },
      domain: {
        name: 'platform.skoreova.com',
        aliases: ['platform.skoreova.cz'],
      },
      dev: { port: 5181, strictPort: true },
      // Custom Worker entry: /api/ticker from KV + assets pass-through,
      // plus the daily (04:00 UTC) scheduled refresh of the ticker key.
      // Mock numbers for now. Workers
      // Cache lets the /api/ticker Cache-Control header actually cache at
      // the edge, so most reads never invoke the Worker or KV.
      main: 'src/worker.ts',
      crons: ['0 4 * * *'],
      cache: { enabled: true },
      env: { TICKER: tickerKv },
      // THE PLATFORM RENDERS ON THE SERVER, so neither asset default may
      // stand. `single-page-application` answered every unmatched path with
      // the un-rendered shell, which is the whole of what SSR replaces —
      // every deep link would have been served the empty document again, and
      // nothing would have failed to say so. `htmlHandling: 'none'` is the
      // other half: without it the asset layer resolves `/` to `/index.html`
      // on its own and the front page alone would arrive unrendered.
      //
      // Files still come from the asset layer directly — only requests that
      // match no file reach the Worker, which is exactly the set of pages.
      // The one exception is `/index.html`: it is a file, the unrendered
      // shell the Worker reads through its ASSETS binding, and served as one
      // it would answer every visitor with an empty page at 200. Routed to
      // the Worker first, it redirects to `/`; the binding still reads the
      // file directly.
      assets: {
        htmlHandling: 'none',
        notFoundHandling: 'none',
        runWorkerFirst: ['/index.html'],
      },
    });

    const studio = yield* Cloudflare.Website.Foldkit('Studio', {
      ...(production ? { name: 'skoreova-studio-production-7yuxc7lrxfr34qfu' } : {}),
      rootDir: 'applications/studio',
      workersDev: {
        enabled: false,
        previewsEnabled: false,
      },
      domain: {
        name: 'studio.skoreova.com',
        aliases: ['studio.skoreova.cz'],
      },
      dev: { port: 5182, strictPort: true },
      assets: {
        notFoundHandling: 'single-page-application',
      },
    });

    return {
      landingPage: landingPage.urls,
      platform: platform.urls,
      studio: studio.urls,
    };
  }),
);
