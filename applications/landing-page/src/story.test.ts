import { Option, Effect } from 'effect';
import { Story } from 'foldkit';
import { UrlRequest } from 'foldkit/navigation';
import { fromString } from 'foldkit/url';
import { expect, test } from 'vite-plus/test';

import { ApplicationBlock } from './block';
import { layer } from './layer';

import { landingModel, menuOpenModel } from './model.fixtures';
import { AppRoute } from './route';
import { DetectActiveSection, FocusMenuToggle, LandOnLink, Load, Navigate } from './command';
import { Message } from './message';

const url = (path: string) => Option.getOrThrow(fromString(`https://skoreova.example${path}`));

test('opening the menu kicks off active-section detection', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(landingModel),
      Story.message(Message.ToggledMenu()),
      Story.model((model) => {
        expect(model.isMenuOpen).toBe(true);
        // Opening resets the marker so a stale highlight can’t flash.
        expect(model.activeSection).toEqual(Option.none());
      }),
      Story.Command.expectExact(DetectActiveSection),
      // Detection resolves with whichever section the viewport sat in.
      Story.Command.resolve(
        DetectActiveSection,
        Message.DetectedActiveSection({ section: Option.some('on-the-rise') }),
      ),
      Story.model((model) => {
        expect(model.activeSection).toEqual(Option.some('on-the-rise'));
      }),
    ),
  );
});

test('toggling an open menu closes it', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(menuOpenModel),
      Story.message(Message.ToggledMenu()),
      Story.model((model) => {
        expect(model.isMenuOpen).toBe(false);
      }),
      Story.Command.expectNone(),
    ),
  );
});

test('ClosedMenu closes the overlay', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(menuOpenModel),
      Story.message(Message.ClosedMenu()),
      Story.model((model) => {
        expect(model.isMenuOpen).toBe(false);
      }),
    ),
  );
});

// Escape is one factual Message; update decides what it closes. The menu
// wins while open and hands focus back to its toggle.
test('Escape closes the open menu and returns focus to its toggle', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(menuOpenModel),
      Story.message(Message.PressedEscape()),
      Story.model((model) => {
        expect(model.isMenuOpen).toBe(false);
      }),
      Story.Command.expectHas(FocusMenuToggle),
      Story.Command.resolveAll([FocusMenuToggle, Message.CompletedFocusMenuToggle()]),
    ),
  );
});

test('the hero observer drives the header CTA flag', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(landingModel),
      // Hero scrolled under the header → the persistent CTA takes over.
      Story.message(Message.DetectedHeroPastHeader({ past: true })),
      Story.model((model) => {
        expect(model.heroPastHeader).toBe(true);
      }),
      // Back on the hero → the CTA yields to the hero’s own.
      Story.message(Message.DetectedHeroPastHeader({ past: false })),
      Story.model((model) => {
        expect(model.heroPastHeader).toBe(false);
      }),
      Story.Command.expectNone(),
    ),
  );
});

test('the reveal fold enters, keeps drawn state, drops stale drawn reports, and exits', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(landingModel),
      Story.message(
        Message.ChangedReveals({ revealed: ['map', 'stat'], concealed: [], drawn: [] }),
      ),
      Story.model((model) => {
        expect(model.reveals).toEqual({ map: 'entered', stat: 'entered' });
      }),
      // The draw finishing promotes that one key; the others are untouched.
      Story.message(Message.ChangedReveals({ revealed: [], concealed: [], drawn: ['map'] })),
      Story.model((model) => {
        expect(model.reveals).toEqual({ map: 'drawn', stat: 'entered' });
      }),
      // NO DOWNGRADE: a re-entry report for an already-drawn target must not
      // send it back to 'entered' — the pen would replay under the reader.
      Story.message(Message.ChangedReveals({ revealed: ['map'], concealed: [], drawn: [] })),
      Story.model((model) => {
        expect(model.reveals['map']).toBe('drawn');
      }),
      // Concealed drops the key outright, so nothing renders is-in for it…
      Story.message(Message.ChangedReveals({ revealed: [], concealed: ['map'], drawn: [] })),
      Story.model((model) => {
        expect(model.reveals).toEqual({ stat: 'entered' });
      }),
      // …and a late 'drawn' for a target that has since left cannot resurrect
      // it: the fold only maps over keys that are present.
      Story.message(Message.ChangedReveals({ revealed: [], concealed: [], drawn: ['map'] })),
      Story.model((model) => {
        expect(model.reveals).toEqual({ stat: 'entered' });
      }),
      // The fourth case, and the one motion.ts actually emits most often: the
      // same key arriving as revealed AND drawn in one message — a downward-only
      // pen re-entered from below, which has to land fully drawn rather than
      // replaying its lap under the reader.
      Story.message(Message.ChangedReveals({ revealed: ['map'], concealed: [], drawn: ['map'] })),
      Story.model((model) => {
        expect(model.reveals['map']).toBe('drawn');
      }),
      Story.Command.expectNone(),
    ),
  );
});

// A link only pushes its URL; the URL change it causes applies the route,
// once, and lands the reader on the link's target.
test('an internal link pushes its URL, and the change it causes applies the route and lands', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(menuOpenModel),
      Story.message(
        Message.ClickedLink({ request: UrlRequest.Internal({ url: url('/#competitions') }) }),
      ),
      Story.model((model) => {
        expect(model.isLandingLink).toBe(true);
        expect(model.isMenuOpen).toBe(true);
      }),
      Story.Command.expectExact(Navigate),
      Story.Command.resolve(Navigate, Message.CompletedNavigate()),
      Story.message(Message.ChangedUrl({ url: url('/#competitions') })),
      Story.model((model) => {
        // Navigating always closes the menu.
        expect(model.isMenuOpen).toBe(false);
        expect(model.isLandingLink).toBe(false);
      }),
      Story.Command.expectExact(
        LandOnLink({ fragment: Option.some('competitions'), reduceMotion: false }),
      ),
      Story.Command.resolve(LandOnLink, Message.CompletedLandOnLink()),
    ),
  );
});

test('the policy link routes to the policy page and lands at its top', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(landingModel),
      Story.message(Message.ClickedLink({ request: UrlRequest.Internal({ url: url('/policy') }) })),
      Story.Command.resolve(Navigate, Message.CompletedNavigate()),
      Story.message(Message.ChangedUrl({ url: url('/policy') })),
      Story.model((model) => {
        expect(model.route._tag).toBe('Policy');
      }),
      Story.Command.expectExact(LandOnLink({ fragment: Option.none(), reduceMotion: false })),
      Story.Command.resolve(LandOnLink, Message.CompletedLandOnLink()),
    ),
  );
});

// A traversal arrives with no link behind it, so the browser's own scroll
// restoration stands.
test('browser back/forward applies the route without landing', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given({ ...menuOpenModel, route: AppRoute.Policy() }),
      Story.message(Message.ChangedUrl({ url: url('/') })),
      Story.model((model) => {
        expect(model.route._tag).toBe('Home');
        expect(model.isMenuOpen).toBe(false);
      }),
      Story.Command.expectNone(),
    ),
  );
});

test('an external link loads the href and leaves the model alone', async () => {
  await Effect.runPromise(
    Story.story(
      { block: ApplicationBlock, layer },
      Story.given(landingModel),
      Story.message(
        Message.ClickedLink({ request: UrlRequest.External({ href: 'https://uefa.com' }) }),
      ),
      Story.model((model) => {
        expect(model.isMenuOpen).toBe(false);
      }),
      Story.Command.expectHas(Load),
      Story.Command.resolve(Load, Message.CompletedLoad()),
    ),
  );
});
