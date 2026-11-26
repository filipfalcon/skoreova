import { Effect, Option, Schema } from 'effect';
import { Dom } from 'foldkit';
import type { Url } from 'foldkit/url';
import { load, pushUrl } from 'foldkit/navigation';

import { ApplicationBlock } from './block';
import { Message } from './message';

export const Navigate = ApplicationBlock.makeCommand('Navigate', {
  args: { url: Schema.String },
  messages: [Message.CompletedNavigate],
  handler: function* () {
    return ({ url }) => pushUrl(url).pipe(Effect.as(Message.CompletedNavigate()));
  },
});

/**
 * Puts a newly opened page at its top, at once rather than smoothly: the page is new, so there is
 * nowhere to glide from.
 */
export const ScrollToTop = ApplicationBlock.makeCommand('ScrollToTop', {
  messages: [Message.CompletedScrollToTop],
  handler: function* () {
    return () =>
      Effect.sync(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return Message.CompletedScrollToTop();
      });
  },
});

/**
 * Lands on the element a URL fragment names, once the page it lives on has painted, and moves focus
 * there so keyboard navigation continues from it.
 *
 * The fragment arrives percent-encoded and an element id is matched against its decoded form, so it
 * is decoded first; one that does not decode is looked up as written. A fragment that names no
 * element is a completed no-op. Whether the scroll is smooth is left to the document's
 * `scroll-behavior`.
 */
export const ScrollToAnchor = ApplicationBlock.makeCommand('ScrollToAnchor', {
  args: { hash: Schema.String },
  messages: [Message.CompletedScrollToAnchor],
  handler: function* () {
    return ({ hash }) =>
      Effect.gen(function* () {
        const id = yield* Effect.try(() => decodeURIComponent(hash)).pipe(
          Effect.orElseSucceed(() => hash),
        );
        const target = `#${CSS.escape(id)}`;
        yield* Dom.scrollIntoViewAfterPaint(target, { block: 'start' });
        yield* Dom.focus(target, { preventScroll: true, makeFocusable: true });
      }).pipe(Effect.ignore, Effect.as(Message.CompletedScrollToAnchor()));
  },
});

export const Load = ApplicationBlock.makeCommand('Load', {
  args: { href: Schema.String },
  messages: [Message.CompletedLoad],
  handler: function* () {
    return ({ href }) => load(href).pipe(Effect.as(Message.CompletedLoad()));
  },
});

// ——— THE PINS PORT. Every read and write of a visitor’s pins goes through
// this ONE object, so the whole app is blind to where pins actually live.
// Today that is localStorage, which needs no account — a guest keeps their
// pins on their own device.
//
// When accounts arrive, ONLY this object changes: `load`/`save` become
// calls to the pins API (a signed-in visitor’s list belongs on the server,
// keyed by their id). For that, KV is the fit — one small JSON value per
// user, read far more than written; D1 only earns its place if pins ever
// need cross-user queries ("who else pinned this"), and R2 never, it is for
// blobs. On first sign-in the guest’s local list merges up into the
// account, then this device defers to the server. None of the view or the
// update code has to know any of that happened.
const PINS_KEY = 'skoreova-pins';

// Trust nothing off the disk: the stored value must decode as an array of
// strings, or it counts as no pins at all — a hand-edited or half-written
// value can never crash the feed that renders them.
const decodeStoredPins = Schema.decodeUnknownOption(Schema.Array(Schema.String));

const noPins: ReadonlyArray<string> = [];

const pinsStore = {
  load: Effect.try((): unknown => {
    const raw = localStorage.getItem(PINS_KEY);
    return raw === null ? noPins : JSON.parse(raw);
  }).pipe(
    Effect.map((parsed) => Option.getOrElse(decodeStoredPins(parsed), () => noPins)),
    // Disabled storage / malformed JSON: start from no pins.
    Effect.orElseSucceed(() => noPins),
  ),
  save: (ids: ReadonlyArray<string>) =>
    Effect.try(() => localStorage.setItem(PINS_KEY, JSON.stringify(ids))).pipe(
      // Private-mode / quota / disabled storage: the pin still shows this
      // session (it is in the model), it just will not outlive the tab.
      Effect.ignore,
    ),
};

export const ReadPins = ApplicationBlock.makeCommand('ReadPins', {
  messages: [Message.LoadedPins],
  handler: function* () {
    return () => pinsStore.load.pipe(Effect.map((ids) => Message.LoadedPins({ ids })));
  },
});

export const WritePins = ApplicationBlock.makeCommand('WritePins', {
  args: { ids: Schema.Array(Schema.String) },
  messages: [Message.CompletedWritePins],
  handler: function* () {
    return ({ ids }) => pinsStore.save(ids).pipe(Effect.as(Message.CompletedWritePins()));
  },
});

// ——— THE TRENDING TRACK’S MOTOR. The track is a native horizontal scroller
// (swipe, snap points, scrollbar all stay), so “move right” is a scroll, not
// a transform — this Command scrolls the track to the tile the Model just
// advanced to, and ObserveTrendingScroll (mount.ts) reports where any scroll
// actually landed.

/**
 * The id the trending track renders under, and the one place the scroll Command and the view agree
 * on it.
 */
export const TRENDING_TRACK_ID = 'trending-track';

// Scrolls the trending track so the given tile leads it. Smooth is safe here:
// the Command only ever runs from AdvancedTrending, and the subscription that
// sends it stands down entirely for a reduced-motion reader — nothing scrolls,
// so there is no motion to soften. A missing track (the reader navigated away
// between the tick and the scroll) is a completed no-op, not an error.
export const ScrollTrending = ApplicationBlock.makeCommand('ScrollTrending', {
  args: { index: Schema.Number },
  messages: [Message.CompletedScrollTrending],
  handler: function* () {
    return ({ index }) =>
      Effect.sync(() => {
        const track = document.getElementById(TRENDING_TRACK_ID);
        if (track instanceof HTMLElement) {
          const children = [...track.children];
          const target = children[index];
          const base = children[0] instanceof HTMLElement ? children[0].offsetLeft : 0;
          if (target instanceof HTMLElement) {
            track.scrollTo({ left: target.offsetLeft - base, behavior: 'smooth' });
          }
        }
        return Message.CompletedScrollTrending();
      });
  },
});

/**
 * The id of the club profile's jump row list, which the reveal Command scrolls.
 */
export const JUMP_ROW_ID = 'club-jump-row';

/**
 * The id a jump-row chip renders under, from its section anchor.
 *
 * @param anchor The section anchor the chip leads to.
 */
export const jumpChipId = (anchor: string): string => `jump-${anchor}`;

// Scrolls the jump row horizontally until the given section's chip is inside it, and only then: a chip already in view is left where it is, so the row does not twitch on every section change. Horizontal only — the row itself is pinned, so nothing here can move the page. A missing row (the reader left the profile between the report and the scroll) is a completed no-op.
export const RevealJumpChip = ApplicationBlock.makeCommand('RevealJumpChip', {
  args: { anchor: Schema.String, reduce: Schema.Boolean },
  messages: [Message.CompletedRevealJumpChip],
  handler: function* () {
    return ({ anchor, reduce }) =>
      Effect.sync(() => {
        const row = document.getElementById(JUMP_ROW_ID);
        const chip = document.getElementById(jumpChipId(anchor));
        if (row instanceof HTMLElement && chip instanceof HTMLElement) {
          const left = chip.offsetLeft - row.offsetLeft;
          const right = left + chip.offsetWidth;
          const margin = 20;
          if (left - margin < row.scrollLeft) {
            row.scrollTo({ left: left - margin, behavior: reduce ? 'auto' : 'smooth' });
          } else if (right + margin > row.scrollLeft + row.clientWidth) {
            row.scrollTo({
              left: right + margin - row.clientWidth,
              behavior: reduce ? 'auto' : 'smooth',
            });
          }
        }
        return Message.CompletedRevealJumpChip();
      });
  },
});

/**
 * Where a URL lands the reader: on the element its fragment names, or at the top of a page they
 * were not already on. A fragment always wins, so a jump within a page never throws the reader back
 * to its top.
 *
 * @param url The URL being landed on.
 * @param isNewPage Whether the URL opens a page the reader was not already on.
 */
export const landingCommands = (url: Url, isNewPage: boolean) =>
  Option.match(url.hash, {
    onNone: () => (isNewPage ? [ScrollToTop()] : []),
    onSome: (hash) => [ScrollToAnchor({ hash })],
  });
