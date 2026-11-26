import { Option, Effect } from 'effect';
import { Scene } from 'foldkit';
import { describe, test } from 'vite-plus/test';

import { ApplicationBlock } from './block';
import { layer } from './layer';

import { landingModel, menuOpenModel } from './model.fixtures';
import { DetectActiveSection } from './command';
import { Message } from './message';
import { MountMotion, ObserveHeroPastHeader, ObserveReveals } from './mount';

// The landing view mounts three decorative controllers — the motion loop on
// <main> (`MountMotion`), the reveal observers on the root
// (`ObserveReveals`), and the hero-past-header observer on the hero
// (`ObserveHeroPastHeader`). Every scene acknowledges all three; their real
// effects need a browser and IntersectionObserver and never run here — the
// motion-regression browser tests cover those paths.
const acknowledgeMounts = [
  Scene.Mount.resolve(MountMotion, Message.CompletedMountMotion()),
  Scene.Mount.resolve(
    ObserveReveals,
    Message.ChangedReveals({ revealed: [], concealed: [], drawn: [] }),
  ),
  Scene.Mount.resolve(ObserveHeroPastHeader, Message.DetectedHeroPastHeader({ past: false })),
];

describe('view', async () => {
  test('the landing page renders the closed-menu control', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(landingModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('button', { name: 'Menu' })).toHaveAttr('aria-expanded', 'false'),
      ),
    );
  });

  test('opening the menu expands the control and reveals the section links', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(menuOpenModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('button', { name: 'Menu' })).toHaveAttr('aria-expanded', 'true'),
        Scene.expect(Scene.role('link', { name: 'On the rise' })).toExist(),
      ),
    );
  });

  // The one INTERACTION scene: the tests above render fixed models, which
  // proves the view but not the loop. Clicking the toggle runs ToggledMenu
  // through update and re-renders the header from the new Model — including
  // the accessible name and aria-expanded the icon-only button relies on.
  test('clicking the menu toggle opens the overlay', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(landingModel),
        ...acknowledgeMounts,
        Scene.click(Scene.role('button', { name: 'Menu' })),
        // Opening asks which section the reader is in; the scroll lock is a Subscription.
        Scene.Command.resolve(
          DetectActiveSection,
          Message.DetectedActiveSection({ section: Option.none() }),
        ),
        Scene.expect(Scene.role('button', { name: 'Menu' })).toHaveAttr('aria-expanded', 'true'),
        Scene.expect(Scene.role('link', { name: 'On the rise' })).toExist(),
        // At the hero there is no section to mark.
        Scene.expectAll(Scene.all.role('link', { current: 'location' })).toHaveCount(0),
      ),
    );
  });

  // The open menu marks the section the reader was in, so they can see where they are before they
  // jump elsewhere. The browser test proves the detection; this proves what the mark lands on.
  test('the open menu marks the section the reader was in', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(landingModel),
        ...acknowledgeMounts,
        Scene.click(Scene.role('button', { name: 'Menu' })),
        Scene.Command.resolve(
          DetectActiveSection,
          Message.DetectedActiveSection({ section: Option.some('across-the-lands') }),
        ),
        Scene.expect(
          Scene.role('link', { name: /^Across the lands/, current: 'location' }),
        ).toExist(),
        Scene.expectAll(Scene.all.role('link', { current: 'location' })).toHaveCount(1),
      ),
    );
  });
});
