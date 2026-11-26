import { Option } from 'effect';
import type { Block } from 'foldkit';
import type { HtmlBuilder } from 'foldkit/html';
import { modifyFields } from 'foldkit/struct';

import { ApplicationBlock } from './block';
import type { Model } from './model';
import { ObserveHeaderHeight, ObserveSectionRail, ObserveTrendingScroll } from './mount';
import {
  COMPETITION_GROUP_ID,
  CompetitionRadioGroupBlock,
  EDITION_GROUP_ID,
  EditionRadioGroupBlock,
  SCOPE_GROUP_ID,
  ScopeRadioGroupBlock,
} from './radio-groups';
import { AppToastBlock, TOAST_DURATION, TOAST_ID } from './toast';

const foldScopeGroupOutMessage = ApplicationBlock.makeOutMessageFold(ScopeRadioGroupBlock, {
  Selected:
    ({ value }) =>
    (model: Model) => ({ model: modifyFields(model, { scorerScope: () => value }) }),
});

/**
 * The club profile's top-scorers scope picker.
 */
export const ScopeGroupBinding = ApplicationBlock.makeRequiredFieldBinding(ScopeRadioGroupBlock, {
  field: 'scopeGroup',
  init: { contextToArgs: () => [{ id: SCOPE_GROUP_ID }] },
}).withOutMessagePolicy({ fold: foldScopeGroupOutMessage });

const foldCompetitionGroupOutMessage = ApplicationBlock.makeOutMessageFold(
  CompetitionRadioGroupBlock,
  {
    Selected:
      ({ value }) =>
      (model: Model) => ({ model: modifyFields(model, { competitionTab: () => value }) }),
  },
);

/**
 * The club profile's competition picker.
 */
export const CompetitionGroupBinding = ApplicationBlock.makeRequiredFieldBinding(
  CompetitionRadioGroupBlock,
  {
    field: 'competitionGroup',
    init: { contextToArgs: () => [{ id: COMPETITION_GROUP_ID }] },
  },
).withOutMessagePolicy({ fold: foldCompetitionGroupOutMessage });

// The picker's own chip for the current edition sends the empty label, which is what the Model
// holds for "the current one": the sentinel never becomes state.
const foldEditionGroupOutMessage = ApplicationBlock.makeOutMessageFold(EditionRadioGroupBlock, {
  Selected:
    ({ value }) =>
    (model: Model) => ({
      model: modifyFields(model, {
        competitionEdition: () => (value === '' ? Option.none() : Option.some(value)),
      }),
    }),
});

/**
 * The competition profile's edition picker.
 */
export const EditionGroupBinding = ApplicationBlock.makeRequiredFieldBinding(
  EditionRadioGroupBlock,
  {
    field: 'editionGroup',
    init: { contextToArgs: () => [{ id: EDITION_GROUP_ID }] },
  },
).withOutMessagePolicy({ fold: foldEditionGroupOutMessage });

// A dismissed toast leaves nothing behind; the sentence was the whole of it.
const foldToastOutMessage = ApplicationBlock.makeOutMessageFold(AppToastBlock, {
  DismissedToast: () => ApplicationBlock.makeNoopStep(),
});

/**
 * The platform's toast stack.
 */
export const ToastBinding = ApplicationBlock.makeRequiredFieldBinding(AppToastBlock, {
  field: 'toasts',
  init: { contextToArgs: () => [{ id: TOAST_ID, defaultDuration: TOAST_DURATION }] },
}).withOutMessagePolicy({ fold: foldToastOutMessage });

/**
 * The platform's graph: the pickers, the toast stack, and the Mounts its views render.
 */
export const ApplicationComposition = ApplicationBlock.makeComposition({
  mounts: [ObserveTrendingScroll, ObserveHeaderHeight, ObserveSectionRail],
  bindings: [ScopeGroupBinding, CompetitionGroupBinding, EditionGroupBinding, ToastBinding],
});
/**
 * The builder the platform's views render with, carrying its Mounts and its children.
 */
export type ApplicationViewBuilder = Block.ViewBuilderFor<typeof ApplicationComposition>;
/**
 * Every Message the application dispatches: its own, and the envelopes its Bindings generate for
 * their children. The Composition does not name it, so it is read off the builder its views render
 * with.
 */
export type ApplicationMessage =
  ApplicationViewBuilder extends HtmlBuilder<infer Dispatched> ? Dispatched : never;
