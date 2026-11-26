import { Server } from 'foldkit/experimental';
import {
  consentScript,
  developmentStylesheets,
  fonts,
  heroImage,
  inlineStylesheets,
} from 'virtual:skoreova/document-assets';

import { SITE_ORIGIN } from './document-title';

const DESCRIPTION =
  'Czech women’s football, covered end to end — the top two leagues, the domestic cup, Europe, and the national team. Club by club, season by season.';

// The organization and the site, as search engines read them.
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'Skóreová',
      alternateName: 'Skoreova',
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/icon-512.png`,
      description: 'Czech Women’s Football Unlocked.',
      sameAs: [
        'https://instagram.com/skoreova',
        'https://tiktok.com/@skoreova',
        'https://youtube.com/@skoreova',
        'https://threads.net/@skoreova',
        'https://facebook.com/skoreova',
        'https://x.com/skoreova',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: `${SITE_ORIGIN}/`,
      name: 'Skóreová',
      alternateName: 'Skoreova',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      inLanguage: 'en-US',
    },
  ],
};

const attribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

// A `<` inside JSON in a script element could close it; JSON allows the escape anywhere in a string.
const scriptJson = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c');

/**
 * The cookie consent banner, outside the app's root.
 *
 * It survives route changes, fires the tag's consent updates, a side effect the Model does not own,
 * and keeps working when the app fails to boot. Its rules are in styles.css, under the names
 * consent-banner.stylex.ts gives them, and its behavior is the inlined consent script; neither is
 * part of the app bundle. The policy link's target is the app's policy route.
 */
export const consentBanner = [
  '<aside id="cookie-consent" aria-label="Cookie consent" hidden>',
  '<p class="cookie-consent-copy">We use cookies to get better. <a href="/policy">Learn more about the usage</a>.</p>',
  '<div class="cookie-consent-actions">',
  '<button type="button" id="cookie-consent-accept">Accept</button>',
  '<button type="button" id="cookie-consent-decline">Decline</button>',
  '</div>',
  '</aside>',
].join('');

const stylesheet = (href: string): string => {
  const inlined = inlineStylesheets[href];
  return inlined === undefined
    ? `<link rel="stylesheet" crossorigin href="${attribute(href)}">`
    : `<style>${inlined}</style>`;
};

// Font preloads fetch in CORS mode even same-origin; without `crossorigin` the preload's credential mode differs from the stylesheet's own request and the browser downloads the file twice.
const fontPreload = (href: string): string =>
  `<link rel="preload" as="font" type="font/woff2" href="${attribute(href)}" crossorigin>`;

/**
 * Renders the complete document around one server render, for a request and for a prerendered page
 * alike.
 *
 * The render supplies the title, language, canonical URL and Open Graph URL; the rest of the head
 * is the site's own. The hero photo and the fonts are preloaded so their downloads start as the
 * HTML is parsed, in parallel with the bundle, instead of after the first render.
 *
 * @param application The server render of one page.
 * @param assets The browser assets the build emitted for the client entry.
 */
export const renderDocument = (
  application: Server.RenderedApplication,
  assets: Server.DocumentAssets,
): string =>
  Server.injectIntoTemplate(
    [
      '<!doctype html>',
      '<html lang="en-US">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>Skóreová — Czech Women’s Football Unlocked</title>',
      ...developmentStylesheets.map(stylesheet),
      ...assets.stylesheets.map(stylesheet),
      '<meta name="color-scheme" content="dark">',
      '<meta name="theme-color" content="#0d0c0c">',
      `<link rel="canonical" href="${SITE_ORIGIN}/">`,
      `<meta name="description" content="${attribute(DESCRIPTION)}">`,
      '<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1">',
      '<link rel="icon" href="/favicon.ico" sizes="48x48">',
      '<link rel="icon" href="/icon.svg" type="image/svg+xml">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/site.webmanifest">',
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="Skóreová">',
      '<meta property="og:locale" content="en_US">',
      `<meta property="og:url" content="${SITE_ORIGIN}/">`,
      '<meta property="og:title" content="CZECH WOSO UNLOCKED 🇨🇿">',
      `<meta property="og:description" content="${attribute(DESCRIPTION)}">`,
      `<meta property="og:image" content="${SITE_ORIGIN}/og.png">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="Skóreová wordmark and the brand logo — a woman’s face inside a football.">',
      '<meta name="twitter:card" content="summary_large_image">',
      '<meta name="twitter:site" content="@skoreova">',
      `<script type="application/ld+json">${scriptJson(STRUCTURED_DATA)}</script>`,
      ...(heroImage === undefined
        ? []
        : [`<link rel="preload" as="image" href="${attribute(heroImage)}" fetchpriority="high">`]),
      ...fonts.map(fontPreload),
      ...assets.modulePreloads.map(
        (href) => `<link rel="modulepreload" crossorigin href="${attribute(href)}">`,
      ),
      '</head>',
      '<body>',
      '<div id="root"></div>',
      consentBanner,
      ...(consentScript === '' ? [] : [`<script>${consentScript}</script>`]),
      `<script type="module" crossorigin src="${attribute(assets.entryScript)}"></script>`,
      '</body>',
      '</html>',
    ].join('\n'),
    application,
  );
