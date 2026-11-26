import { createKeyedLazy } from 'foldkit/html';
import type { Document, Html } from 'foldkit/html';

import { ApplicationComposition, type ApplicationViewBuilder } from './composition';
import { footerView } from './footer';
import { headerView } from './header';
import { MAIN_CONTENT_ID } from './main-content';
import { menuOverlayView } from './menu';
import { SITE_ORIGIN, documentTitle } from './document-title';
import type { Model } from './model';
import { MountMotion, ObserveReveals } from './mount';
import { Policy } from './page';
import { routePath } from './route';
import {
  Champions,
  Clubs,
  Competitions,
  Follow,
  Hero,
  Marquee,
  National,
  Star,
  Statement,
  Story,
} from './section';

// MEMOIZED SECTIONS. Two of the landing sections take no Model at all, so
// their markup is identical on every render — and this view re-runs on every
// scroll step, because ChangedReveals writes to the Model constantly. A memo
// slot hands back the same VNode reference, which the patcher short-circuits
// on, skipping both construction and the subtree diff. The win is the SCROLL,
// not the boot: the first render has to build both sections anyway (and that is
// the render foldkit’s devtools flags as over budget — memoization can do
// nothing for it), while a reader scrolling the page re-runs this view dozens
// of times and now rebuilds neither. The rest of the sections all read
// `model.reveals` through revealClass, so there is nothing stable to memoize
// them on.
//
// Keyed rather than plain createLazy, and keyed on the SAME string as the root
// below: a cached VNode may only be rendered at one position, and a page swap
// re-keys the root, which tears this subtree down and builds a new one. Sharing
// the key means each page gets its own slot instead of reusing a VNode still
// pointing at the removed DOM.
const heroLazy = createKeyedLazy();
const marqueeLazy = createKeyedLazy();

const landingSections = (
  model: Model,
  rootKey: string,
  h: ApplicationViewBuilder,
): ReadonlyArray<Html> => [
  heroLazy(rootKey, Hero.view, [h]),
  Story.view(model, h),
  Competitions.view(model, h),
  // The map right after the competitions — first WHAT we cover, then WHERE
  // it all happens, before zooming into individual protagonists.
  Clubs.view(model, h),
  Champions.view(model, h),
  // Champion → her star player, then out to the national team.
  Star.view(model, h),
  National.view(model, h),
  Statement.view(model, h),
  // The competitions ticker answers the statement’s closing line — "Watch
  // it rise to the top." and every competition name rolls past (user call;
  // it used to close the competitions section instead).
  marqueeLazy(rootKey, Marquee.view, [h]),
  Follow.view(model, h),
];

export const view = ApplicationComposition.makeView((model, h): Document => {
  // Keyed on the page: navigating between the landing and the policy page
  // tears the motion mounts down and re-runs their setup against the page
  // actually on screen — the choreography's element lists are captured at
  // setup, so a mount surviving a page swap would drive detached nodes and
  // leave the new page inert. NotFound renders the landing, and shares its key
  // so the swap is a no-op. The reduced-motion preference is NOT part of the
  // key: it starts `false` in the served Model, and re-keying when it flips
  // would rebuild the whole hydrated page for every reader who asked for
  // stillness. The motion mounts follow the preference themselves (motion.ts).
  const isPolicy = model.route._tag === 'Policy';
  const rootKey = isPolicy ? 'policy' : 'landing';
  return {
    title: documentTitle(model.route),
    // Built from the ROUTE rather than the request, so the query string drops:
    // campaign and referral parameters arrive on shared links and name the same
    // document, and folding them onto one URL is the difference between one
    // page and a family of copies. The view states them because Foldkit only
    // writes what a view supplies, and a client-side swap to the policy page
    // would otherwise keep the landing page's URL.
    canonical: `${SITE_ORIGIN}${routePath(model.route)}`,
    ogUrl: `${SITE_ORIGIN}${routePath(model.route)}`,
    // American English, the language every string in this app is written in. The server render stamps it on <html>, so a crawler reads it in the served document, and the runtime keeps it there.
    lang: 'en-US',
    // The reveal observers sit HERE (one OnMount per element; <main> below
    // carries the per-frame choreography’s MountMotion).
    body: h.keyed('div')(
      rootKey,
      [h.Class('bg-ink font-body text-paper antialiased'), h.OnMount(ObserveReveals())],
      [
        headerView(model, h),
        menuOverlayView(model, h),
        // While the menu overlay is open, the page content behind it goes
        // `inert` — unfocusable and invisible to assistive tech, so Tab
        // cycles through the overlay (and header) only. The attribute is
        // added conditionally rather than set to `false` because `inert`
        // is a boolean attribute: its mere presence would disable the page.
        h.main(
          [
            h.Id(MAIN_CONTENT_ID),
            // The content layer: its sections' z-indexes stack within it, never over the layers
            // above (@skoreova/design's layer order).
            h.Class('isolate'),
            h.OnMount(MountMotion()),
            ...(model.isMenuOpen ? [h.Inert(true)] : []),
          ],
          isPolicy ? [Policy.view(h)] : landingSections(model, rootKey, h),
        ),
        footerView(model.isMenuOpen, h),
      ],
    ),
  };
});
