import { Effect, Stream } from 'effect';
import { ApplicationBlock } from './block';
import { Message } from './message';

// The platform's Mounts: work that lives exactly as long as its element.

// The tile index a scroll position means: the child whose left edge sits
// nearest the track's current scroll. Measured against the first child rather
// than the track box, so the track's own padding cannot shift every answer by
// one card.
const nearestTrendingIndex = (track: HTMLElement): number => {
  const children = [...track.children];
  const base = children[0] instanceof HTMLElement ? children[0].offsetLeft : 0;
  let nearest = 0;
  let distance = Number.POSITIVE_INFINITY;
  children.forEach((child, index) => {
    if (!(child instanceof HTMLElement)) return;
    const offset = Math.abs(child.offsetLeft - base - track.scrollLeft);
    if (offset < distance) {
      distance = offset;
      nearest = index;
    }
  });
  return nearest;
};

// Reports which tile leads the track after any scroll settles — the reader's
// own swipe and ScrollTrending's smooth glide alike. Feeding both back through
// one Message keeps the Model's index honest: the countdown always advances
// from the tile actually on screen, and a swipe can never be answered with a
// yank back to where the timer last stood. Debounced because scroll fires per
// frame and only the settled position means anything.
export const ObserveTrendingScroll = ApplicationBlock.makeMountStream('ObserveTrendingScroll', {
  messages: [Message.ScrolledTrending],
  handler: function* () {
    return ({ element }) =>
      element instanceof HTMLElement
        ? Stream.fromEventListener(element, 'scroll', { passive: true }).pipe(
            Stream.debounce('150 millis'),
            Stream.map(() => Message.ScrolledTrending({ index: nearestTrendingIndex(element) })),
          )
        : Stream.empty;
  },
});

/**
 * Keeps `--header-height` equal to the fixed header's rendered height for as long as the header is
 * mounted.
 *
 * Everything the shell hangs under the header reads the variable, directly or through
 * `--profile-offset`: the spacer, the pinned jump row and the section anchors the scroll-spy reads.
 * They move with the header — a label that wraps on another font engine, a rotation, a font
 * arriving late — instead of assuming its design height. Taking the header away hands the variable
 * back to the stylesheet's default.
 */
export const ObserveHeaderHeight = ApplicationBlock.makeMount('ObserveHeaderHeight', {
  messages: [Message.CompletedObserveHeaderHeight],
  handler: function* () {
    return ({ element }) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const root = document.documentElement;
          const observer = new ResizeObserver((entries) => {
            const height = entries[0]?.borderBoxSize[0]?.blockSize;
            if (height !== undefined) {
              root.style.setProperty('--header-height', `${height}px`);
            }
          });
          observer.observe(element, { box: 'border-box' });
          return () => {
            observer.disconnect();
            root.style.removeProperty('--header-height');
          };
        }),
        (teardown) => Effect.sync(teardown),
      ).pipe(Effect.as(Message.CompletedObserveHeaderHeight()));
  },
});

/**
 * Measures the section rail for anchor clearance throughout its mounted lifetime.
 */
export const ObserveSectionRail = ApplicationBlock.makeMount('ObserveSectionRail', {
  messages: [Message.CompletedObserveSectionRail],
  handler: function* () {
    return ({ element }) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const column = element.parentElement;
          const measure = (): void => {
            column?.style.setProperty(
              '--section-rail-height',
              `${element.getBoundingClientRect().height}px`,
            );
          };
          const observer = new ResizeObserver(measure);
          observer.observe(element, { box: 'border-box' });
          measure();
          return () => {
            observer.disconnect();
            column?.style.removeProperty('--section-rail-height');
          };
        }),
        (teardown) => Effect.sync(teardown),
      ).pipe(Effect.as(Message.CompletedObserveSectionRail()));
  },
});
