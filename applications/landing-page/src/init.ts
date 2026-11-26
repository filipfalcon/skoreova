import { Option } from 'effect';
import type { Url } from 'foldkit/url';

import { ApplicationComposition } from './composition';
import { urlToAppRoute } from './route';

// No Flags: every screen derives from the URL, so the server knows everything
// the browser knows at render time and a hydrating client rebuilds the same
// Model from the same URL — no serialized handoff to keep honest. Reduced
// motion is the one thing the server cannot know, and the reducedMotion
// subscription reads it on the client instead of riding in here. The league
// filter is initialized by its Binding.
export const init = ApplicationComposition.makeInit((url: Url) => ({
  model: {
    route: urlToAppRoute(url),
    isMenuOpen: false,
    activeSection: Option.none(),
    mapLeague: 'All' as const,
    isLandingLink: false,
    mapClub: Option.none(),
    isMapAreaImperial: true,
    heroPastHeader: false,
    prefersReducedMotion: false,
    reveals: {},
    idleState: 'Active' as const,
    shownLogoWord: Option.none(),
    nextLogoWord: 0,
  },
}));
