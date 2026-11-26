import { Array, Option, Record } from 'effect';
import { UrlRequest } from 'foldkit/navigation';
import { modifyFields } from 'foldkit/struct';
import { toString as urlToString } from 'foldkit/url';

import {
  CancelMeasureFittingLogoWords,
  DetectActiveSection,
  FocusMenuToggle,
  LandOnLink,
  Load,
  MeasureFittingLogoWords,
  Navigate,
} from './command';
import { ApplicationComposition } from './composition';
import { logoWords } from './data';
import type { Model, RevealState } from './model';
import { AppRoute, urlToAppRoute } from './route';

// Applies a parsed URL to the model — used for the initial load, our own
// navigation, and browser back/forward. Unknown paths fall back to the
// landing page.
const applyRoute = (model: Model, route: AppRoute): Model => {
  const next = AppRoute.match<Model>(route, {
    Home: () => modifyFields(model, { isMenuOpen: () => false }),
    Policy: () => modifyFields(model, { isMenuOpen: () => false }),
    NotFound: () => modifyFields(model, { isMenuOpen: () => false }),
  });
  // Any navigation closes the map’s club card — landing back on the page
  // with a stale card open would be odd.
  return modifyFields(next, { route: () => route, mapClub: () => Option.none() });
};

export const update = ApplicationComposition.makeUpdate({
  ToggledMenu: (model) => {
    const isMenuOpen = !model.isMenuOpen;
    return {
      // Opening resets the marker to "unknown" so a stale highlight from
      // the previous open can’t flash before detection lands.
      model: modifyFields(model, {
        isMenuOpen: () => isMenuOpen,
        activeSection: (s) => (isMenuOpen ? Option.none() : s),
      }),
      commands: isMenuOpen ? [DetectActiveSection()] : [],
    };
  },
  ClosedMenu: (model) => ({
    model: modifyFields(model, { isMenuOpen: () => false }),
  }),
  // Escape closes whatever is up. The full-screen menu wins when open (it
  // covers the page) and hands focus back to the toggle, like a native
  // dialog returns focus to its opener — the overlay it sat in is hidden
  // now. Otherwise an open club card closes.
  PressedEscape: (model) => {
    if (model.isMenuOpen) {
      return {
        model: modifyFields(model, { isMenuOpen: () => false }),
        commands: [FocusMenuToggle()],
      };
    }
    return { model: modifyFields(model, { mapClub: () => Option.none() }) };
  },
  CompletedFocusMenuToggle: (model) => ({ model }),
  DetectedActiveSection: (model, { section }) => ({
    model: modifyFields(model, { activeSection: () => section }),
  }),
  // In-app links (club pins, menu anchors, back links) only push the URL;
  // the URL change that follows applies the route. External links load
  // normally.
  ClickedLink: (model, { request }) =>
    UrlRequest.match(request, {
      Internal: ({ url }) => ({
        model: modifyFields(model, { isLandingLink: () => true }),
        commands: [Navigate({ url: urlToString(url) })],
      }),
      External: ({ href }) => ({ model, commands: [Load({ href })] }),
    }),
  // Every URL change — a link's push or a back/forward traversal — applies
  // the route here, which also closes the menu. Only a link's lands the
  // reader on its target; a traversal keeps the browser's scroll restoration.
  ChangedUrl: (model, { url }) => ({
    model: modifyFields(applyRoute(model, urlToAppRoute(url)), { isLandingLink: () => false }),
    commands: model.isLandingLink
      ? [LandOnLink({ fragment: url.hash, reduceMotion: model.prefersReducedMotion })]
      : [],
  }),
  CompletedNavigate: (model) => ({ model }),
  CompletedLandOnLink: (model) => ({ model }),
  CompletedLoad: (model) => ({ model }),
  OpenedMapClub: (model, { slug }) => ({
    model: modifyFields(model, { mapClub: () => Option.some(slug) }),
  }),
  ClosedMapClub: (model) => ({ model: modifyFields(model, { mapClub: () => Option.none() }) }),
  ToggledAreaUnit: (model, { isImperial }) => ({
    model: modifyFields(model, { isMapAreaImperial: () => isImperial }),
  }),
  CompletedMountMotion: (model) => ({ model }),
  // Motion is decorative — if it fails to attach, the page still renders
  // fully readable (reveal targets just stay at their resting state).
  FailedMountMotion: (model) => ({ model }),
  // The hero observer reports whether it has scrolled under the header;
  // the header CTA renders off this flag.
  DetectedHeroPastHeader: (model, { past }) => ({
    model: modifyFields(model, { heroPastHeader: () => past }),
  }),
  // An idle turn starts by measuring the header's room for a word after the
  // render commits. Only an idle reader between turns, or one just gone idle,
  // takes a turn.
  ReachedIdleTurn: (model) =>
    model.idleState === 'Turn' || model.idleState === 'Measuring'
      ? { model }
      : {
          model: modifyFields(model, { idleState: () => 'Measuring' as const }),
          commands: [MeasureFittingLogoWords()],
        },
  // The turn shows the next word the header has room for, in the list's
  // order from the one due, cycling; where none fits, the turn passes with
  // the logo as it is. A measurement outside Measuring is stale: it finished
  // before the cancel reached it, which then finds nothing to stop and the
  // result dispatches anyway.
  CompletedMeasureFittingLogoWords: (model, { fitting }) => {
    if (model.idleState !== 'Measuring') return { model };
    const due = Array.findFirst(
      Array.makeBy(logoWords.length, (offset) => (model.nextLogoWord + offset) % logoWords.length),
      (index) => Array.contains(fitting, index),
    );
    return {
      model: modifyFields(model, {
        idleState: () => 'Turn' as const,
        shownLogoWord: () => due,
        nextLogoWord: (next) =>
          Option.match(due, {
            onNone: () => next,
            onSome: (index) => (index + 1) % logoWords.length,
          }),
      }),
    };
  },
  // Whether the cancel stopped a measurement or found it already finished,
  // the cycle has moved on.
  CompletedCancelMeasureFittingLogoWords: (model) => ({ model }),
  // The turn's 3 seconds ran out: the logo is itself for the rest of it.
  EndedIdleTurn: (model) =>
    model.idleState === 'Turn'
      ? {
          model: modifyFields(model, {
            idleState: () => 'Resting' as const,
            shownLogoWord: () => Option.none(),
          }),
        }
      : { model },
  // Activity ends a showing word, or the measurement for one, at once, and
  // starts the idle count afresh.
  ResumedActivity: (model) => ({
    model: modifyFields(model, {
      idleState: () => 'Active' as const,
      shownLogoWord: () => Option.none(),
    }),
    commands: model.idleState === 'Measuring' ? [CancelMeasureFittingLogoWords] : [],
  }),
  // The OS setting, on subscribe and on every flip. The view force-reveals
  // everything while it is set, and the wheel subscription follows it. The
  // motion mounts follow the query themselves; when motion comes back,
  // their rebuilt observers report every target's state afresh, so the
  // reveal record needs no reset here — a reset would race those reports.
  // Reduced motion also stops the logo's easter egg, a showing word or the
  // measurement for one included.
  ChangedReducedMotion: (model, { reduce }) => ({
    model: modifyFields(model, {
      prefersReducedMotion: () => reduce,
      idleState: (state) => (reduce ? ('Active' as const) : state),
      shownLogoWord: (shown) => (reduce ? Option.none() : shown),
    }),
    commands: reduce && model.idleState === 'Measuring' ? [CancelMeasureFittingLogoWords] : [],
  }),
  // The reveal observers' report, and the only message that moves a
  // target between reveal states. `revealed`
  // never downgrades an already-drawn target; `drawn` only upgrades one
  // that is on screen.
  ChangedReveals: (model, { revealed, concealed, drawn }) => ({
    model: modifyFields(model, {
      reveals: (reveals) => {
        const kept = Record.filter(reveals, (_, key) => !Array.contains(concealed, key));
        // union keeps the LEFT value on a conflict, which is the
        // no-downgrade rule: a target already 'drawn' stays drawn when its
        // observer re-reports it as merely entered.
        const entered = Record.union(
          kept,
          Record.fromIterableWith(revealed, (key): readonly [string, RevealState] => [
            key,
            'entered',
          ]),
          (known) => known,
        );
        // Record.map only visits keys that are present, so a `drawn`
        // report for a target that has since left the screen is dropped
        // rather than resurrecting it.
        return Record.map(entered, (state, key) => (Array.contains(drawn, key) ? 'drawn' : state));
      },
    }),
  }),
});
