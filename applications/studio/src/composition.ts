import { DatePickerBlock, DialogBlock } from '@foldkit/ui';
import { Array, Option } from 'effect';
import type { Block, Calendar } from 'foldkit';
import { makeInitIfMissingStep } from 'foldkit/binding';
import { modifyFields } from 'foldkit/struct';

import { navigate } from './command';
import {
  checkboxColumnLabels,
  dateColumnLabels,
  dateFilterPickerId,
  filterListboxId,
} from './data';
import { ApplicationBlock } from './block';
import { AppRoute, homeRouter, routeSection, sectionRouter } from './route';
import {
  ColumnFilter,
  DRAWER_DIALOG_ID,
  DRAWER_TABS_ID,
  DrawerState,
  DrawerTabsBlock,
  FilterListboxBlock,
} from './model';
import type { DrawerTab, Model } from './model';
import { MountChart } from './mount';

// The user-initiated close intent (Escape, backdrop click, the ✕/Cancel
// controls) arrives as the Dialog’s Closed OutMessage — fold it back into the
// drawer state and return to the current section’s list URL, or the dashboard
// if no section route is active.
const returnToList = ApplicationBlock.makeStep((model) =>
  Option.match(routeSection(model.route), {
    onNone: () => ({
      model: modifyFields(model, {
        route: () => AppRoute.Home(),
        drawer: () => DrawerState.Closed(),
      }),
      commands: [navigate(homeRouter())],
    }),
    onSome: (section) => ({
      model: modifyFields(model, {
        route: () => AppRoute.Section({ section }),
        drawer: () => DrawerState.Closed(),
      }),
      commands: [navigate(sectionRouter({ section }))],
    }),
  }),
);

// A close the parent asked for has already shut the drawer; only a user-initiated close (Escape,
// the backdrop, the ✕/Cancel controls) finds it open and returns to the list.
const closeToList = ApplicationBlock.makeStep((model) =>
  model.drawer._tag === 'Closed' ? ApplicationBlock.makeNoopStep()(model) : returnToList(model),
);

const foldDialogOutMessage = ApplicationBlock.makeOutMessageFold(DialogBlock, {
  Opened: () => ApplicationBlock.makeNoopStep(),
  Closed: () => closeToList,
  CompletedClose: () => ApplicationBlock.makeNoopStep(),
});

/**
 * The Dialog presenting the record drawer. Programmatic opens and closes go through its operations.
 */
export const DialogBinding = ApplicationBlock.makeRequiredFieldBinding(DialogBlock, {
  field: 'dialog',
  init: { contextToArgs: () => [{ id: DRAWER_DIALOG_ID }] },
}).withOutMessagePolicy({ fold: foldDialogOutMessage });

// A committed tab switch: fold the DrawerTab value into the editing state the parent owns.
const foldTabsOutMessage = ApplicationBlock.makeOutMessageFold(DrawerTabsBlock, {
  Selected:
    ({ value }) =>
    (model: Model) => ({
      model: modifyFields(model, {
        drawer: (drawer) =>
          drawer._tag === 'Editing'
            ? modifyFields(drawer, { tab: () => value satisfies DrawerTab })
            : drawer,
      }),
    }),
});

/**
 * The drawer's tab bar.
 */
export const TabsBinding = ApplicationBlock.makeRequiredFieldBinding(DrawerTabsBlock, {
  field: 'tabs',
  init: { contextToArgs: () => [{ id: DRAWER_TABS_ID }] },
}).withOutMessagePolicy({ fold: foldTabsOutMessage });

// A checkbox column's toggled value flips its membership in that column's excluded (unchecked)
// set. An emptied set drops the column's filter: nothing excluded is all checked, the default.
const toggleExcluded = (column: string, value: string) => (model: Model) => {
  const current = model.filters[column];
  const excluded = current?._tag === 'Excluded' ? current.excluded : [];
  const nextExcluded = excluded.includes(value)
    ? excluded.filter((candidate) => candidate !== value)
    : [...excluded, value];
  const { [column]: _removed, ...rest } = model.filters;
  return {
    model: modifyFields(model, {
      filters: () =>
        Array.isReadonlyArrayEmpty(nextExcluded)
          ? rest
          : { ...rest, [column]: ColumnFilter.Excluded({ excluded: nextExcluded }) },
      clientPage: () => 1,
    }),
  };
};

/**
 * One checkbox column's filter Listbox, keyed by the column, in `filterListboxes`.
 */
export const FilterListboxBinding = ApplicationBlock.makeRecordBinding(FilterListboxBlock, {
  field: 'filterListboxes',
}).withOutMessagePolicy({
  fold: (column) =>
    ApplicationBlock.makeOutMessageFold(FilterListboxBlock, {
      Selected: ({ value }) => toggleExcluded(column, value),
    }),
});

type DateBound = 'from' | 'to';

/**
 * The key of one bound of a date column's filter, which keys its picker in `dateFilterPickers`: the
 * bound, then its column. A bound never holds the separator, so the first one splits the two.
 *
 * @param column The date column.
 * @param bound Which bound of its range.
 */
export const dateFilterKey = (column: string, bound: DateBound): string => `${bound}:${column}`;

const parseDateFilterKey = (key: string): { column: string; bound: DateBound } => {
  const separator = key.indexOf(':');
  return {
    bound: key.slice(0, separator) === 'from' ? 'from' : 'to',
    column: key.slice(separator + 1),
  };
};

// Commits one bound of a date column's range filter.
const setDateBound =
  (key: string, date: Option.Option<typeof Calendar.CalendarDate.Type>) => (model: Model) => {
    const { column, bound } = parseDateFilterKey(key);
    return {
      model: modifyFields(model, {
        dateFilters: (ranges) => ({
          ...ranges,
          [column]: {
            ...(ranges[column] ?? { from: Option.none(), to: Option.none() }),
            [bound]: date,
          },
        }),
        clientPage: () => 1,
      }),
    };
  };

/**
 * One bound of a date column's range filter, keyed by bound and column, in `dateFilterPickers`.
 */
export const DateFilterBinding = ApplicationBlock.makeRecordBinding(DatePickerBlock, {
  field: 'dateFilterPickers',
}).withOutMessagePolicy({
  fold: (key) =>
    ApplicationBlock.makeOutMessageFold(DatePickerBlock, {
      ChangedViewMonth: () => ApplicationBlock.makeNoopStep(),
      SelectedDate: ({ date }) => setDateBound(key, Option.some(date)),
      ClearedDate: () => setDateBound(key, Option.none()),
    }),
});

/**
 * The studio's graph: the drawer's Dialog and Tabs, the column filters, and the chart's Mount.
 */
/**
 * Creates each checkbox column's closed filter Listbox that is missing. The set of checkbox columns
 * is static, so every Listbox exists from boot and the view always finds one for the current
 * section's columns.
 */
export const initFilterListboxes = checkboxColumnLabels.map((column) =>
  makeInitIfMissingStep(FilterListboxBinding, {
    key: column,
    args: [{ id: filterListboxId(column) }],
  }),
);

/**
 * Creates each date column's missing from and to DatePickers, opening onto today.
 *
 * @param today The date the calendar grids open onto.
 */
export const initDateFilterPickers = (today: Calendar.CalendarDate) =>
  dateColumnLabels.flatMap((column) =>
    (['from', 'to'] as const).map((bound) =>
      makeInitIfMissingStep(DateFilterBinding, {
        key: dateFilterKey(column, bound),
        args: [{ id: dateFilterPickerId(column, bound), today }],
      }),
    ),
  );

export const ApplicationComposition = ApplicationBlock.makeComposition({
  mounts: [MountChart],
  bindings: [DialogBinding, TabsBinding, FilterListboxBinding, DateFilterBinding],
});
/**
 * The builder the studio's views render with, carrying its Mount and its children.
 */
export type ApplicationViewBuilder = Block.ViewBuilderFor<typeof ApplicationComposition>;
