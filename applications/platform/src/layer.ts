import { Layer } from 'effect';
import { RadioGroup, Toast } from '@foldkit/ui';

import {
  Load,
  Navigate,
  ReadPins,
  RevealJumpChip,
  ScrollToAnchor,
  ScrollToTop,
  ScrollTrending,
  WritePins,
} from './command';
import { ObserveHeaderHeight, ObserveSectionRail, ObserveTrendingScroll } from './mount';
import { subscriptions } from './subscription';

import { ApplicationBlock } from './block';
import { init } from './init';
import { update } from './update';
import { view } from './view';

/**
 * The handler recipes of the platform's own Commands, Subscriptions and Mounts. The pickers' and
 * the toast stack's arrive through their Bindings.
 */
export const EffectsLayer = Layer.mergeAll(
  Navigate.layer,
  ScrollToTop.layer,
  ScrollToAnchor.layer,
  Load.layer,
  ReadPins.layer,
  WritePins.layer,
  ScrollTrending.layer,
  RevealJumpChip.layer,
  subscriptions.layer,
  ObserveTrendingScroll.layer,
  ObserveHeaderHeight.layer,
  ObserveSectionRail.layer,
);

/**
 * The platform application's implementation, with the implementations of the UI Blocks it binds.
 */
export const layer = ApplicationBlock.makeLayer({
  init,
  update,
  view,
  subscriptions,
  EffectsLayer,
}).pipe(Layer.provide(Layer.mergeAll(RadioGroup.layer, Toast.layer)));
