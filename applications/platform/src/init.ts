import { Option } from 'effect';
import type { Url } from 'foldkit/url';

import { ReadPins, landingCommands } from './command';
import { ApplicationComposition } from './composition';
import { DEFAULT_FEED_BLOCKS, DEFAULT_NEXT_FEED_KEY } from './model';
import { urlToAppRoute } from './route';

// The pickers and the toast stack are initialized by their Bindings.
export const init = ApplicationComposition.makeInit((url: Url) => ({
  model: {
    route: urlToAppRoute(url),
    competitionEdition: Option.none(),
    competitionRounds: {},
    clubQuery: '',
    featuredClub: 0,
    trendingIndex: 0,
    isTrendingHeld: false,
    // Corrected by the reducedMotion subscription on the first tick.
    prefersReducedMotion: false,
    followed: [],
    // Real value arrives from storage via ReadPins (init) — empty until then.
    pinned: [],
    expandedClubSections: [],
    activeClubSection: Option.none(),
    competitionTab: 'League' as const,
    scorerScope: 'All' as const,
    isSignedIn: false,
    feedBlocks: DEFAULT_FEED_BLOCKS,
    isFeedEditing: false,
    isWidgetCatalogOpen: false,
    isWidgetAddRefused: false,
    nextFeedKey: DEFAULT_NEXT_FEED_KEY,
    followNotice: Option.none(),
  },
  // Hydrate pins from storage on boot. Any pin toggle before this resolves
  // is fine — ReadPins only seeds the initial list, it never clobbers a
  // later one (localStorage is synchronous, so this lands on the first tick
  // anyway).
  // A fresh document already opens at its top, so only a fragment moves it. The server render runs no Commands, and the landing waits for the hydrated page's first paint, which the served markup has already filled.
  commands: [ReadPins(), ...landingCommands(url, false)],
}));
