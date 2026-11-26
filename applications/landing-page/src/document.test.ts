import { expect, test } from 'vite-plus/test';

import { renderDocument } from './document';
import { SITE_ORIGIN } from './document-title';
import { renderPage } from './entry.server';

// The values the build hands the document; the test run's document assets inline nothing, so the stylesheet stays a link.
const ASSETS = {
  entryScript: '/assets/app.js',
  stylesheets: ['/assets/app.css'],
  modulePreloads: ['/assets/chunk.js'],
};

const documentFor = async (path: string): Promise<string> => {
  const result = await renderPage(new Request(`${SITE_ORIGIN}${path}`));
  if (result._tag !== 'Rendered') throw new Error(`expected a rendered page for ${path}`);
  return renderDocument(result.application, ASSETS);
};

test('the consent banner follows the app root rather than sitting inside it', async () => {
  const html = await documentFor('/');
  const root = html.indexOf('data-foldkit-app');
  const banner = html.indexOf('<aside id="cookie-consent"');
  expect(root).toBeGreaterThan(-1);
  expect(banner).toBeGreaterThan(root);
  // The server render is one element, so its closing tag is the last before the banner; the banner after it is outside the root.
  expect(html.slice(root, banner).trimEnd().endsWith('</div>')).toBe(true);
  expect(html.slice(root, banner)).not.toContain('cookie-consent');
});

test('the document links the browser assets it was given', async () => {
  const html = await documentFor('/');
  expect(html).toContain('<link rel="stylesheet" crossorigin href="/assets/app.css">');
  expect(html).toContain('<link rel="modulepreload" crossorigin href="/assets/chunk.js">');
  expect(html).toContain('<script type="module" crossorigin src="/assets/app.js"></script>');
});

test('the render names its own page in the head', async () => {
  const html = await documentFor('/policy');
  expect(html).toContain('<title>Cookies &amp; Privacy — Skóreová</title>');
  expect(html).toContain(`<link rel="canonical" href="${SITE_ORIGIN}/policy"`);
  expect(html).toContain(`<meta property="og:url" content="${SITE_ORIGIN}/policy"`);
});
