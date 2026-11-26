import { Array, Option, Record } from 'effect';
import { UrlRequest } from 'foldkit/navigation';
import { modifyFields } from 'foldkit/struct';
import { toString as urlToString } from 'foldkit/url';

import {
  Load,
  Navigate,
  RevealJumpChip,
  ScrollTrending,
  WritePins,
  landingCommands,
} from './command';
import { ApplicationComposition } from './composition';
import { clubBySlug, competitionBySlug, featuredClubs, trending } from './data';
import { countTowardLimit, feedKey, isLabelBlock, limitFor } from './model';
import type { FeedBlock, Model } from './model';
import { AppRoute, routePath, urlToAppRoute } from './route';
import { competitionRoundCount } from './schedule';
import { widgetKind } from './widgets';

// A route change stores the new route and resets the transient per-view state
// (the edition/round pickers, the clubs search, the carousel index). A hash
// jump within a page arrives here as the same path again, so what the reader
// set on the page they are still on survives it: the sections they opened,
// the competition tab, the top-scorers scope. Opening a profile resets the
// scope; other routes leave it alone.
//
// The trending board's hold and lead tile reset on leaving the page too. Its
// tiles are links, so a click removes the board under the pointer before any
// mouseleave can release the hold; carried back to `/`, the hold would keep
// the countdown stopped, and the index would point past the fresh track's
// first tile.
const applyRoute = (model: Model, route: AppRoute): Model => {
  const isSamePage = routePath(route) === routePath(model.route);
  return modifyFields(model, {
    route: () => route,
    competitionEdition: () => Option.none(),
    competitionRounds: () => ({}),
    clubQuery: () => '',
    featuredClub: () => 0,
    scorerScope: (current) => (route._tag === 'Club' && !isSamePage ? 'All' : current),
    expandedClubSections: (current) => (isSamePage ? current : []),
    activeClubSection: (current) => (isSamePage ? current : Option.none()),
    competitionTab: (current) => (isSamePage ? current : 'League'),
    trendingIndex: (current) => (isSamePage ? current : 0),
    isTrendingHeld: (current) => isSamePage && current,
    isFeedEditing: () => false,
    isWidgetCatalogOpen: () => false,
    isWidgetAddRefused: () => false,
    followNotice: () => Option.none(),
  });
};

// The round picker’s bound, resolved from the competition the pick CAME
// FROM (the message carries its slug) rather than from the open route:
// /matches pages two leagues at once and has no competition route at all.
const roundBound = (slug: string): number =>
  Option.match(competitionBySlug(slug), { onNone: () => 1, onSome: competitionRoundCount });

// Membership toggle over a list of ids. Both lists the visitor builds by
// tapping — the clubs they follow and the boards they pin — are the same fold.
const toggleEntry = (entries: ReadonlyArray<string>, entry: string): ReadonlyArray<string> =>
  Array.contains(entries, entry)
    ? Array.filter(entries, (candidate) => candidate !== entry)
    : Array.append(entries, entry);

// Gives the block with this key the heading `toLabel` derives for it, and
// leaves every other block as it is.
const relabelFeedBlock = (key: string, toLabel: (block: FeedBlock) => Option.Option<string>) =>
  Array.map((block: FeedBlock) =>
    block.key === key ? modifyFields(block, { label: () => toLabel(block) }) : block,
  );

export const update = ApplicationComposition.makeUpdate({
  // Internal links only PUSH the url — the runtime answers with
  // ChangedUrl, which is the single place a route is applied to the
  // model (applying here too double-applied every navigation).
  ClickedLink: (model, { request }) =>
    UrlRequest.match(request, {
      Internal: ({ url }) => ({ model, commands: [Navigate({ url: urlToString(url) })] }),
      External: ({ href }) => ({ model, commands: [Load({ href })] }),
    }),
  ChangedUrl: (model, { url }) => {
    const route = urlToAppRoute(url);
    return {
      model: applyRoute(model, route),
      commands: landingCommands(url, routePath(route) !== routePath(model.route)),
    };
  },
  CompletedNavigate: (model) => ({ model }),
  CompletedLoad: (model) => ({ model }),
  CompletedScrollToTop: (model) => ({ model }),
  CompletedScrollToAnchor: (model) => ({ model }),
  // The chip sends '' for the current edition and 0 for the current
  // matchday; the Model holds None for "current" so the sentinel never
  // lives in the state.
  SelectedCompetitionEdition: (model, { label }) => ({
    model: modifyFields(model, {
      competitionEdition: () => (label === '' ? Option.none() : Option.some(label)),
    }),
  }),
  // Clamped HERE against that competition’s own schedule — the Model
  // never holds an out-of-range round (0 stays the "current" sentinel,
  // stored as a missing key so each panel keeps its own matchday).
  SelectedCompetitionRound: (model, { slug, round }) => ({
    model: modifyFields(model, {
      competitionRounds: (rounds) =>
        round === 0
          ? Record.remove(rounds, slug)
          : Record.set(rounds, slug, Math.min(roundBound(slug), Math.max(1, round))),
    }),
  }),
  UpdatedClubQuery: (model, { query }) => ({
    model: modifyFields(model, { clubQuery: () => query }),
  }),
  // Wrapped HERE, not in the view — `featuredClub` is always a valid
  // index into featuredClubs, so consumers read it straight.
  SelectedFeaturedClub: (model, { index }) => ({
    model: modifyFields(model, {
      featuredClub: () =>
        ((index % featuredClubs.length) + featuredClubs.length) % featuredClubs.length,
    }),
  }),
  // The countdown ran out. The Model advances first and the scroll follows
  // it as a Command, so a story can assert the move without a DOM; the
  // track's own observer answers back with ScrolledTrending once the glide
  // settles, which for this scroll is a no-op confirmation.
  AdvancedTrending: (model) => {
    const next = (model.trendingIndex + 1) % Math.max(trending.length, 1);
    return {
      model: modifyFields(model, { trendingIndex: () => next }),
      commands: [ScrollTrending({ index: next })],
    };
  },
  ScrolledTrending: (model, { index }) => ({
    model: modifyFields(model, { trendingIndex: () => index }),
  }),
  HeldTrending: (model, { isHeld }) => ({
    model: modifyFields(model, { isTrendingHeld: () => isHeld }),
  }),
  ChangedReducedMotion: (model, { reduce }) => ({
    model: modifyFields(model, { prefersReducedMotion: () => reduce }),
  }),
  CompletedScrollTrending: (model) => ({ model }),
  // A follow toggles and confirms itself in the button's own state; the notice is the same outcome in a sentence for a screen reader. Nothing asks for confirmation. Free plan, no account gate — every visitor can follow (see the Model).
  ToggledFollow: (model, { slug }) => {
    const isFollowing = !Array.contains(model.followed, slug);
    const name = Option.match(clubBySlug(slug), {
      onNone: () => slug,
      onSome: (club) => club.name,
    });
    return {
      model: modifyFields(model, {
        followed: (followed) => toggleEntry(followed, slug),
        followNotice: () => Option.some(`${isFollowing ? 'Following' : 'Unfollowed'} ${name}`),
      }),
    };
  },
  ToggledClubSection: (model, { anchor }) => ({
    model: modifyFields(model, { expandedClubSections: (open) => toggleEntry(open, anchor) }),
  }),
  // The jump row follows the reader: the chip of the section now in view is brought into the row's own scroll, so the active mark is never off the edge of the phone.
  ScrolledClubPage: (model, { anchor }) => ({
    model: modifyFields(model, {
      activeClubSection: () => (anchor === '' ? Option.none() : Option.some(anchor)),
    }),
    commands: anchor === '' ? [] : [RevealJumpChip({ anchor, reduce: model.prefersReducedMotion })],
  }),
  CompletedRevealJumpChip: (model) => ({ model }),
  CompletedObserveSectionRail: (model) => ({ model }),
  CompletedObserveHeaderHeight: (model) => ({ model }),
  LoadedPins: (model, { ids }) => ({ model: modifyFields(model, { pinned: () => ids }) }),
  ToggledPin: (model, { id }) => {
    const pinned = toggleEntry(model.pinned, id);
    // Update the model AND mirror it out in one step — the write is a
    // command so the reducer stays pure and testable.
    return {
      model: modifyFields(model, { pinned: () => pinned }),
      commands: [WritePins({ ids: pinned })],
    };
  },
  CompletedWritePins: (model) => ({ model }),
  ToggledFeedEditing: (model) => ({
    model: modifyFields(model, { isFeedEditing: (editing) => !editing }),
  }),
  ToggledWidgetCatalog: (model, { isOpen }) => ({
    model: modifyFields(model, {
      isWidgetCatalogOpen: () => isOpen,
      isWidgetAddRefused: () => false,
    }),
  }),
  // What an account buys is ROOM, not the feature: a signed-out reader
  // builds a real feed up to the cap and meets the offer at the point the
  // cap bites, which is the point they have something to lose by walking
  // away. Browsing the catalog is never gated — seeing the whole of what a
  // feed could hold is the argument, and hiding it would be arguing with
  // nothing.
  AddedFeedBlock: (model, { kind }) => {
    const widget = widgetKind(kind);
    if (widget === undefined) {
      return { model };
    }
    const isCapped =
      !model.isSignedIn && countTowardLimit(model.feedBlocks, kind) >= limitFor(kind);
    return isCapped
      ? { model: modifyFields(model, { isWidgetAddRefused: () => true }) }
      : {
          model: modifyFields(model, {
            feedBlocks: Array.append({
              kind,
              key: feedKey(model.nextFeedKey),
              label: Option.some(widget.defaultLabel),
            }),
            nextFeedKey: (sequence) => sequence + 1,
          }),
        };
  },
  UnpinnedFeedBlock: (model, { key }) => ({
    model: modifyFields(model, {
      feedBlocks: (blocks) => blocks.filter((block) => block.key !== key),
    }),
  }),
  RenamedFeedLabel: (model, { key, text }) => ({
    model: modifyFields(model, {
      feedBlocks: relabelFeedBlock(key, () => Option.some(text)),
    }),
  }),
  // A standalone heading IS its block, so taking its label away would
  // leave a block that draws nothing. Only the block itself can go.
  RemovedFeedLabel: (model, { key }) => ({
    model: modifyFields(model, {
      feedBlocks: relabelFeedBlock(key, (block) =>
        isLabelBlock(block) ? block.label : Option.none(),
      ),
    }),
  }),
  // A heading put back arrives as the one its kind ships with, not as the
  // one the reader had written: what they wrote left with the removal, and
  // guessing at it would be inventing their words for them.
  RestoredFeedLabel: (model, { key }) => ({
    model: modifyFields(model, {
      feedBlocks: relabelFeedBlock(key, (block) =>
        Option.some(widgetKind(block.kind)?.defaultLabel ?? ''),
      ),
    }),
  }),
});
