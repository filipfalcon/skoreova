import { Option } from 'effect';
import type { Block } from 'foldkit';
import { modifyFields } from 'foldkit/struct';

import { ApplicationBlock } from './block';
import type { Model } from './model';
import { MountMotion, ObserveHeroPastHeader, ObserveReveals } from './mount';
import { MAP_LEAGUE_GROUP_ID, MapLeagueRadioGroupBlock } from './radio-groups';

// Committing a league also drops the open club: the pin behind the card can be filtered away by
// the very pick that commits.
const foldMapLeagueGroupOutMessage = ApplicationBlock.makeOutMessageFold(MapLeagueRadioGroupBlock, {
  Selected:
    ({ value }) =>
    (model: Model) => ({
      model: modifyFields(model, { mapLeague: () => value, mapClub: () => Option.none() }),
    }),
});

/**
 * The club map's league filter. Its Messages route through this Binding; the committed league
 * arrives as its `Selected` OutMessage and lands in `mapLeague`.
 */
export const MapLeagueGroupBinding = ApplicationBlock.makeRequiredFieldBinding(
  MapLeagueRadioGroupBlock,
  {
    field: 'mapLeagueGroup',
    init: { contextToArgs: () => [{ id: MAP_LEAGUE_GROUP_ID }] },
  },
).withOutMessagePolicy({ fold: foldMapLeagueGroupOutMessage });

/**
 * The landing page's graph: the league filter, and the Mounts its view renders.
 */
export const ApplicationComposition = ApplicationBlock.makeComposition({
  mounts: [MountMotion, ObserveReveals, ObserveHeroPastHeader],
  bindings: [MapLeagueGroupBinding],
});
/**
 * The builder the landing page's views render with, carrying its Mounts and its league filter.
 */
export type ApplicationViewBuilder = Block.ViewBuilderFor<typeof ApplicationComposition>;
