import { Effect, Queue, Stream } from 'effect';

import { ApplicationBlock } from './block';
import { Message } from './message';
import {
  DESKTOP_VIEWPORT_QUERY,
  REDUCED_MOTION_QUERY,
  followQueries,
  setUpMotion,
  setUpReveals,
  whileLive,
} from './motion';

// The page's two motion Mounts and the hero's observer. The choreography they install lives in
// motion.ts; these own each element's lifecycle and the Messages it reports.

/**
 * Installs the per-frame choreography on the page's main element, reporting whether it attached.
 */
export const MountMotion = ApplicationBlock.makeMount('MountMotion', {
  messages: [Message.CompletedMountMotion, Message.FailedMountMotion],
  handler: function* () {
    return ({ element, viewStateChanges }) =>
      Effect.gen(function* () {
        if (!(element instanceof HTMLElement)) {
          return Message.FailedMountMotion({ reason: 'Motion host is not an HTMLElement.' });
        }

        const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
        return yield* Effect.acquireRelease(
          Effect.try({
            try: () =>
              whileLive(() =>
                followQueries([reducedMotion], () => setUpMotion(element, reducedMotion.matches)),
              ),
            catch: (error) =>
              error instanceof Error ? error : new Error(`Failed to set up motion: ${error}`),
          }),
          (motion) => Effect.sync(motion.stop),
        ).pipe(
          Effect.tap((motion) =>
            Effect.forkScoped(
              Stream.runForEach(viewStateChanges, (viewState) =>
                Effect.sync(() => motion.follow(viewState)),
              ),
            ),
          ),
          Effect.map(() => Message.CompletedMountMotion()),
          Effect.catch((error) =>
            Effect.succeed(Message.FailedMountMotion({ reason: error.message })),
          ),
        );
      });
  },
});

// The reveal observers as their own streaming Mount — MountMotion keeps the
// per-frame choreography; this one only OBSERVES and reports, because
// reveal state is discrete and belongs to the Model. One OnMount per element,
// so this sits on the page root while <main> carries MountMotion.
//
// The observers are rebuilt whenever the reduced-motion preference flips or
// the viewport crosses the desktop breakpoint, on which the grouping policy
// depends: a rotated tablet regroups instead of keeping the formation it
// loaded with. Both queries are followed here, inside the Mount that owns the
// observers, for the reasons given at REDUCED_MOTION_QUERY.
export const ObserveReveals = ApplicationBlock.makeMountStream('ObserveReveals', {
  messages: [Message.ChangedReveals],
  handler: function* () {
    return ({ element, viewStateChanges }) =>
      Stream.callback<typeof Message.ChangedReveals.Type>((queue) =>
        Effect.gen(function* () {
          if (!(element instanceof HTMLElement)) {
            return yield* Effect.never;
          }
          const emit = (message: typeof Message.ChangedReveals.Type): void => {
            Queue.offerUnsafe(queue, message);
          };
          const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
          const desktop = window.matchMedia(DESKTOP_VIEWPORT_QUERY);
          const reveals = yield* Effect.acquireRelease(
            Effect.sync(() =>
              whileLive(() =>
                followQueries([reducedMotion, desktop], () =>
                  reducedMotion.matches
                    ? (): void => {}
                    : setUpReveals(element, desktop.matches, emit),
                ),
              ),
            ),
            (observers) => Effect.sync(observers.stop),
          );
          return yield* Stream.runForEach(viewStateChanges, (viewState) =>
            Effect.sync(() => reveals.follow(viewState)),
          );
        }),
      );
  },
});

// Watches the hero and reports when its bottom slips under the fixed header,
// so the header’s persistent "Enter platform" CTA can take over from the
// hero’s own primary CTA. A streaming Mount, not part of the rAF loop: the
// visibility is discrete state that belongs in the Model, and observing the
// element directly (rather than sampling geometry every frame) is both the
// element-scoped shape a Mount wants and cheaper. The header renders the
// class off the Model, so a header re-render can no longer wipe it.
export const ObserveHeroPastHeader = ApplicationBlock.makeMountStream('ObserveHeroPastHeader', {
  messages: [Message.DetectedHeroPastHeader],
  handler: function* () {
    return ({ element }) =>
      Stream.callback<typeof Message.DetectedHeroPastHeader.Type>((queue) =>
        Effect.gen(function* () {
          yield* Effect.acquireRelease(
            Effect.sync(() => {
              // The fixed header’s own height is the observer’s top inset: the
              // hero counts as "past" the instant its bottom crosses under the
              // bar, not once it clears the whole viewport. Measured once at
              // mount: the bar is the header-height token at every width.
              const headerHeight =
                document.querySelector('header')?.getBoundingClientRect().height ?? 64;
              const observer = new IntersectionObserver(
                (entries) => {
                  const entry = entries[entries.length - 1];
                  if (entry) {
                    Queue.offerUnsafe(
                      queue,
                      Message.DetectedHeroPastHeader({ past: !entry.isIntersecting }),
                    );
                  }
                },
                { rootMargin: `-${headerHeight}px 0px 0px 0px` },
              );
              observer.observe(element);
              return observer;
            }),
            (observer) => Effect.sync(() => observer.disconnect()),
          );
          return yield* Effect.never;
        }),
      );
  },
});
