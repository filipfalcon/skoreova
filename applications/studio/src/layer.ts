import { Layer } from 'effect';
import { DatePicker, Dialog, Listbox, Tabs } from '@foldkit/ui';

import {
  FetchAssociations,
  FetchClubs,
  FetchCompetitions,
  FetchEditions,
  FetchHealth,
  FetchNationals,
  FetchParticipations,
  FetchPlayers,
  FetchTeamById,
  FetchToday,
  Load,
  Navigate,
  StampDelete,
  StampSave,
  SyncChart,
  SyncPointsChart,
} from './command';
import { MountChart } from './mount';

import { ApplicationBlock } from './block';
import { init } from './init';
import { update } from './update';
import { view } from './view';

/**
 * The handler recipes of the studio's own Commands and Mount. The drawer's and the filters' arrive
 * through their Bindings.
 */
export const EffectsLayer = Layer.mergeAll(
  SyncChart.layer,
  SyncPointsChart.layer,
  FetchPlayers.layer,
  FetchClubs.layer,
  FetchNationals.layer,
  FetchCompetitions.layer,
  FetchEditions.layer,
  FetchParticipations.layer,
  FetchAssociations.layer,
  FetchHealth.layer,
  FetchToday.layer,
  StampSave.layer,
  StampDelete.layer,
  Navigate.layer,
  Load.layer,
  FetchTeamById.layer,
  MountChart.layer,
);

/**
 * The studio application's implementation, with the implementations of the UI Blocks it binds.
 */
export const layer = ApplicationBlock.makeLayer({
  init,
  update,
  view,
  EffectsLayer,
}).pipe(
  Layer.provide(Layer.mergeAll(DatePicker.layer, Dialog.layer, Listbox.Multi.layer, Tabs.layer)),
);
