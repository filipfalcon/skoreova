import { Program, Runtime } from 'foldkit';
import { beforeAll, expect, test } from 'vite-plus/test';

import { ApplicationBlock } from './block';
import { layer } from './layer';
import { platformUrl } from './data';
import { routing } from './routing';
import './styles.css';

// Regression test for the header "Enter platform" CTA: it must stay hidden
// while the hero (which carries the primary CTA) is on screen, slide in once
// the hero disappears under the fixed header, and hide again on the way back
// up. The contract under test is the whole round trip — the hero observer
// (ObserveHeroPastHeader) reporting into `model.heroPastHeader`, and the
// header view rendering the shown or hidden style from it. That is what a
// real scroll exercises and what the earlier rAF-loop version got wrong twice
// over: it re-asserted a class every frame against the vdom, and its
// mount-time header lookup pinned `null` whenever the header wasn’t in the
// DOM yet. Asserted on the computed `visibility` the style resolves to — the
// hidden state’s job is to keep the link out of the tab order and out of the
// accessibility tree, and only a real `visibility: hidden` does that.
// Opacity and pointer-events, which is what this used to be, left an
// invisible focusable link on the hero.

const headerCta = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`header a[href="${platformUrl}"]`);
  if (!element) throw new Error('header CTA not rendered');
  return element;
};

const ctaComputedVisibility = (): string => getComputedStyle(headerCta()).visibility;

const waitUntil = async (predicate: () => boolean, timeout = 3000): Promise<void> => {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeout) throw new Error('waitUntil timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);

  Runtime.run(
    Program.make({
      block: ApplicationBlock,
      layer,
      container: root,
      routing,
    }),
  );

  await waitUntil(
    () =>
      document.querySelector(`header a[href="${platformUrl}"]`) !== null &&
      document.querySelector('#top') !== null,
  );
});

test('the CTA stays hidden while the hero is on screen', async () => {
  window.scrollTo({ top: 0, behavior: 'instant' });
  // Asserting a negative: give the rAF sync a few frames to (not) act.
  await new Promise((resolve) => setTimeout(resolve, 200));
  // Unfocusable and unannounced, not merely transparent.
  expect(ctaComputedVisibility()).toBe('hidden');
});

test('the CTA appears once the hero scrolls away and hides again on return', async () => {
  window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  await expect.poll(ctaComputedVisibility, { timeout: 3000 }).toBe('visible');

  window.scrollTo({ top: 0, behavior: 'instant' });
  // The visibility leg is delayed by the fade’s duration, so this is also the
  // guard that the delay is on the way OUT only.
  await expect.poll(ctaComputedVisibility, { timeout: 3000 }).toBe('hidden');
});
