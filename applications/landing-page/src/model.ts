import { Schema } from 'effect';

import { MapLeagueRadioGroupBlock } from './radio-groups';
import { AppRoute } from './route';

// A keyed reveal target’s on-screen state: 'entered' renders `.is-in`;
// 'drawn' additionally `.is-drawn` (a draw target whose pen finished its
// lap, or a downward-only pen re-entered from below). Absent = at rest.
export const RevealState = Schema.Literals(['entered', 'drawn']);
export type RevealState = typeof RevealState.Type;

// The map’s league filter. 'all' shows both flights; picking a league hides
// the other one’s pins outright (display:none on a wrapper — see the pin
// wrapper comment in section/clubs.ts).
export const MapLeague = Schema.Literals(['All', 'First', 'Second']);
export type MapLeague = typeof MapLeague.Type;

// Where the reader is in the logo's idle cycle: Active while they use the page;
// once idle, Measuring the header's room for a word until the render commits,
// then a Turn of 3 seconds (a variant, where one fits) and then Resting for 12,
// turn after turn, until activity makes them Active again. A measurement that
// reports outside Measuring belongs to a turn activity already ended.
export const IdleState = Schema.Literals(['Active', 'Measuring', 'Turn', 'Resting']);
export type IdleState = typeof IdleState.Type;

export const Model = Schema.Struct({
  // Which page is on screen — the landing at `/`, the cookie policy at
  // `/policy`. Unknown paths carry NotFound and render the landing.
  route: AppRoute,
  isMenuOpen: Schema.Boolean,
  // Id of the landing section the viewport sat in when the menu was last
  // opened (None at the hero). Resolved once per open by DetectActiveSection —
  // scroll is locked while the overlay is up, so it cannot go stale.
  activeSection: Schema.Option(Schema.String),
  mapLeague: MapLeague,
  // True between an in-app link click and the URL change it causes. Foldkit's
  // onUrlChange reports a link's push and a back/forward traversal alike, so
  // this is what tells ChangedUrl to land the reader on a link's target
  // (scroll to its fragment or the top, then move focus there) while a
  // traversal keeps the browser's own scroll restoration.
  isLandingLink: Schema.Boolean,
  // The league filter's own state. It owns keyboard focus; the committed
  // league stays in `mapLeague` above and is handed back as a view input.
  mapLeagueGroup: MapLeagueRadioGroupBlock.Model,
  // Slug of the club whose card is open over the map (None = closed). Pins
  // open the card; navigation to the profile happens via the card’s button.
  mapClub: Schema.Option(Schema.String),
  // Whether the country-area figure shows imperial units (the RESTING
  // unit — the site speaks American English). A tap toggle on touch;
  // desktop hover previews the other unit via CSS, no model round-trip.
  isMapAreaImperial: Schema.Boolean,
  // Whether the hero has scrolled up under the fixed header, so the header’s
  // persistent "Enter platform" CTA can take over from the hero’s own primary
  // CTA. Fed by an IntersectionObserver on the hero (see ObserveHeroPastHeader
  // in mount.ts) — the header owns the class in the view, so a re-render
  // can’t wipe it the way an imperatively-toggled class did.
  heroPastHeader: Schema.Boolean,
  // Mirrors the OS-level `prefers-reduced-motion` media query — established
  // AND kept fresh by the reducedMotion subscription, which reads the query on
  // subscribe. It is deliberately not a Flag: the document is prerendered once
  // for every visitor, so a boot-time flag could only carry a build-time guess.
  // Everything renders from `false` for the moment before the subscription
  // lands; the stylesheet's own reduced-motion rules cover that window. The
  // motion mounts follow the media query themselves rather than this field
  // (see REDUCED_MOTION_QUERY in motion.ts).
  prefersReducedMotion: Schema.Boolean,
  // The reveal system’s discrete state, keyed by each target’s
  // data-reveal-key: the observers (ObserveReveals in mount.ts) report
  // entries/exits as Messages, and the VIEW renders `.is-in`/`.is-drawn`
  // from this record (see reveal-class.ts). The patcher owns
  // the class strings again — the old "reveal targets' classes must stay
  // static forever" invariant is gone.
  reveals: Schema.Record(Schema.String, RevealState),
  // The logo's idle easter egg (see logoWords in data.ts): the cycle's state,
  // fed by the idle subscription; the word the current turn shows (None
  // between turns, or for a turn where none fits); and the word to try next.
  idleState: IdleState,
  shownLogoWord: Schema.Option(Schema.Number),
  nextLogoWord: Schema.Number,
});
export type Model = typeof Model.Type;
