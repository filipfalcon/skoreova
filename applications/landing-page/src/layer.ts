import { Layer } from 'effect';
import { RadioGroup } from '@foldkit/ui';

import {
  DetectActiveSection,
  FocusMenuToggle,
  LandOnLink,
  Load,
  MeasureFittingLogoWords,
  Navigate,
} from './command';
import { MountMotion, ObserveHeroPastHeader, ObserveReveals } from './mount';
import { subscriptions } from './subscription';

import { ApplicationBlock } from './block';
import { init } from './init';
import { update } from './update';
import { view } from './view';

/**
 * The handler recipes of the landing page's own Commands, Subscriptions and Mounts. The league
 * filter's arrive through its Binding.
 */
export const EffectsLayer = Layer.mergeAll(
  Navigate.layer,
  LandOnLink.layer,
  Load.layer,
  FocusMenuToggle.layer,
  DetectActiveSection.layer,
  MeasureFittingLogoWords.layer,
  subscriptions.layer,
  MountMotion.layer,
  ObserveReveals.layer,
  ObserveHeroPastHeader.layer,
);

/**
 * The landing page application's implementation, with the implementations of the UI Blocks it
 * binds.
 */
export const layer = ApplicationBlock.makeLayer({
  init,
  update,
  view,
  subscriptions,
  EffectsLayer,
}).pipe(Layer.provide(Layer.mergeAll(RadioGroup.layer)));
