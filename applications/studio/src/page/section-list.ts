import { Button, Input } from '@foldkit/ui';
import type { Calendar as UiCalendar } from '@foldkit/ui';
import { Array, Match, Option } from 'effect';
import { AsyncData, Calendar } from 'foldkit';
import clsx from 'clsx';
import type { Document, Html } from 'foldkit/html';

import {
  type ApplicationViewBuilder,
  DateFilterBinding,
  FilterListboxBinding,
  dateFilterKey,
} from '../composition';
import { PAGE_SIZE } from '../api';
import type { Column } from '../api';
import {
  type MenuLeaf,
  type MenuNode,
  accountName,
  countryFlags,
  countryNames,
  displayRows,
  findRecord,
  menu,
  sectionData,
  sectionLabels,
  sectionOrder,
  sectionRows,
  retryBySection,
  toIsoDate,
} from '../data';
import { Message } from '../message';
import { ColumnFilter } from '../model';
import type { Entry, Model } from '../model';
import { AppRoute, routeSection } from '../route';
import { Section } from '../section';
import {
  addNewStyle,
  brandButtonStyle,
  calendarHeadingStyle,
  calendarNavButtonStyle,
  dashboardChipStyle,
  datePickerPanelStyle,
  diodeColorStyle,
  diodeStyle,
  entryCardStyle,
  filterClearStyle,
  filterDropdownPanelStyle,
  filterDropdownRowStyle,
  filterSelectStyle,
  headerStyle,
  homeCardCountStyle,
  homeCardLabelStyle,
  homeCardStyle,
  menuToggleStyle,
  navGroupLabelStyle,
  navItemActiveStyle,
  navItemStyle,
  paginationButtonInertStyle,
  paginationButtonStyle,
  pillLabelStyle,
  pillValueStyle,
  pillWrapStyle,
  refreshButtonInertStyle,
  refreshButtonStyle,
  refreshControlStyle,
  retryButtonStyle,
  searchInputStyle,
  signOutStyle,
  skeletonCardStyle,
} from '../styles';
import * as Drawer from './drawer';

export const view = (model: Model, h: ApplicationViewBuilder): Document => {
  const account = accountName(model);
  // The screen is derived from the stored route: a section list when one is
  // addressed, the dashboard landing page otherwise (home and the 404
  // fallback).
  const maybeSection = routeSection(model.route);

  // The document title follows the route: a section’s name on its list, the
  // open record’s own title when one is addressed, 'Dashboard' otherwise.
  const documentTitle = AppRoute.match<string>(model.route, {
    Home: () => 'Dashboard',
    NotFound: () => 'Dashboard',
    Section: ({ section }) => sectionLabels[section],
    Record: ({ section, id }) => {
      const recordTitle = findRecord(model, section, id)?.values[0] ?? '';
      return recordTitle === ''
        ? sectionLabels[section]
        : `${recordTitle} — ${sectionLabels[section]}`;
    },
  });

  return {
    title: `Skóreová Studio — ${documentTitle}`,
    body: h.div(
      [h.Class('min-h-screen bg-neutral-100 text-neutral-900')],
      [
        h.header(
          [h.Class(headerStyle)],
          [
            h.div(
              [h.Class('flex items-center gap-3')],
              [
                Button.view(
                  {
                    onClick: Message.ClickedDashboard(),
                    toView: ({ button }) =>
                      h.button([...button, h.Class(brandButtonStyle)], ['Skóreová']),
                  },
                  h,
                ),
                h.span([h.Class(dashboardChipStyle)], ['Studio']),
              ],
            ),
            h.div(
              [h.Class('flex items-center gap-3')],
              [
                h.span(
                  [h.Class('hidden text-sm text-neutral-500 sm:inline')],
                  [`Signed in as ${account}`],
                ),
                Button.view(
                  {
                    onClick: Message.ClickedSignOut(),
                    toView: ({ button }) =>
                      h.button([...button, h.Class(signOutStyle)], ['Sign out']),
                  },
                  h,
                ),
                Button.view(
                  {
                    onClick: Message.ToggledMenu(),
                    toView: ({ button }) =>
                      h.button(
                        [
                          ...button,
                          h.AriaLabel('Menu'),
                          h.AriaExpanded(model.isMenuOpen),
                          h.Class(menuToggleStyle),
                        ],
                        [model.isMenuOpen ? '✕' : '☰'],
                      ),
                  },
                  h,
                ),
              ],
            ),
          ],
        ),
        h.div(
          [
            h.Class(
              'mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 md:flex-row md:gap-8 md:px-6 md:py-8',
            ),
          ],
          [
            sidebar(maybeSection, model.isMenuOpen, h),
            Option.match(maybeSection, {
              onNone: () => dashboardHome(model, h),
              onSome: (section) => content(model, section, h),
            }),
          ],
        ),
        Drawer.view(model, h),
      ],
    ),
  };
};

const sidebar = (
  current: Option.Option<Section>,
  open: boolean,
  h: ApplicationViewBuilder,
): Html => {
  const currentSection = Option.getOrUndefined(current);

  const leafItem = (leaf: MenuLeaf): Html =>
    Button.view(
      {
        onClick: Message.SelectedSection({ section: leaf.section }),
        toView: ({ button }) =>
          h.button(
            [
              ...button,
              h.Class(leaf.section === currentSection ? navItemActiveStyle : navItemStyle),
            ],
            [leaf.label],
          ),
      },
      h,
    );

  const node = (entry: MenuNode): Html =>
    'group' in entry
      ? h.div(
          [h.Class('flex flex-col gap-1')],
          [
            h.span([h.Class(navGroupLabelStyle)], [entry.group.label]),
            ...entry.group.items.map(leafItem),
          ],
        )
      : leafItem(entry.leaf);

  const dashboardItem: Html = Button.view(
    {
      onClick: Message.ClickedDashboard(),
      toView: ({ button }) =>
        h.button(
          [...button, h.Class(Option.isNone(current) ? navItemActiveStyle : navItemStyle)],
          ['Dashboard'],
        ),
    },
    h,
  );

  return h.nav(
    [h.Class(clsx(open ? 'flex' : 'hidden', 'w-full flex-col gap-6 md:flex md:w-56 md:shrink-0'))],
    [dashboardItem, ...menu.map(node)],
  );
};

// The default landing page right after signing in — an overview of every
// section, each linking straight into its list.
const dashboardHome = (model: Model, h: ApplicationViewBuilder): Html => {
  const account = accountName(model);

  // Players is server-paginated, so its loaded rows are one page of ten —
  // the card shows the server’s total instead (0 until the first page lands).
  const countFor = (section: Section): number =>
    section === 'players'
      ? model.playersTotal
      : sectionRows(model, section).filter((row) => !row.isDeleted).length;

  const card = (section: Section): Html => {
    const count = countFor(section);
    return Button.view(
      {
        onClick: Message.SelectedSection({ section }),
        toView: ({ button }) =>
          h.button(
            [...button, h.Class(homeCardStyle)],
            [
              h.span([h.Class(homeCardCountStyle)], [count.toString()]),
              h.span([h.Class(homeCardLabelStyle)], [sectionLabels[section]]),
            ],
          ),
      },
      h,
    );
  };

  return h.main(
    [h.Class('flex-1')],
    [
      h.h1([h.Class('text-2xl font-medium md:text-3xl')], [`Welcome back, ${account}`]),
      h.p([h.Class('mt-1 text-sm text-neutral-500')], ['Pick a section below to get started.']),
      h.div([h.Class('mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3')], sectionOrder.map(card)),
    ],
  );
};

const content = (model: Model, current: Section, h: ApplicationViewBuilder): Html => {
  const label = sectionLabels[current];
  const meta = sectionData[current];
  const columns = meta.columns;
  // Every column but the title (index 0) gets its own dropdown filter.
  const filterColumns = columns.map((column, index) => ({ column, index })).slice(1);
  const query = model.search.trim().toLowerCase();

  // The current section’s rows as displayed (edition competition names resolved
  // in the view), minus soft-deleted ones. Kept in the `{ entry, index }` shape
  // the filter and pagination chain below expects.
  const entries = displayRows(model, current)
    .filter((entry) => !entry.isDeleted)
    .map((entry, index) => ({ entry, index }));

  const optionsFor = (columnIndex: number) =>
    [...new Set(entries.map(({ entry }) => entry.values[columnIndex] ?? ''))].sort();

  const visible = entries.filter(({ entry }) => {
    const matchesFilters = filterColumns.every(({ column, index }) => {
      const value = entry.values[index] ?? '';
      // Date columns filter through the typed range in `dateFilters`; the
      // rows' ISO date cells compare lexicographically against the bounds.
      if (column.kind === 'date') {
        const range = model.dateFilters[column.label];
        if (!range) return true;
        const isBelowFrom = Option.match(range.from, {
          onNone: () => false,
          onSome: (from) => value < toIsoDate(from),
        });
        const isAboveTo = Option.match(range.to, {
          onNone: () => false,
          onSome: (to) => value > toIsoDate(to),
        });
        return !isBelowFrom && !isAboveTo;
      }
      const filter = model.filters[column.label];
      if (!filter) return true;
      return ColumnFilter.match<boolean>(filter, {
        Exact: ({ value: selected }) => value === selected,
        // The *excluded* (unchecked) set; a row passes unless its value is
        // in it.
        Excluded: ({ excluded }) => !excluded.includes(value),
      });
    });
    const matchesQuery =
      query === '' || entry.values.some((cell) => cell.toLowerCase().includes(query));
    return matchesFilters && matchesQuery;
  });

  // Players is the one server-paginated section, and GET /players takes no
  // query parameters yet — so its search and filters can only narrow the ONE
  // page that’s loaded. The count line, the empty state, and a note under the
  // controls all say so; left unsaid, a "0 entries" on page 1 read as "this
  // record isn’t in the table" when it was simply on another page.
  const isServerPaged = current === 'players';
  const isNarrowed =
    query !== '' ||
    filterColumns.some(({ column }) => {
      if (column.kind !== 'date') return model.filters[column.label] !== undefined;
      const range = model.dateFilters[column.label];
      return range !== undefined && (Option.isSome(range.from) || Option.isSome(range.to));
    });
  const entryCount = (count: number): string => `${count} ${count === 1 ? 'entry' : 'entries'}`;
  const countLine =
    isServerPaged && !isNarrowed ? entryCount(model.playersTotal) : entryCount(visible.length);

  // A two-part pill: the column label on a darker segment, then the value
  // (or its flag) on a lighter one.
  const fieldBadge = (column: Column, value: string): Html =>
    h.span(
      [h.Class(pillWrapStyle)],
      [
        h.span([h.Class(pillLabelStyle)], [column.label]),
        h.span([h.Class(pillValueStyle)], [column.flag ? (countryFlags[value] ?? value) : value]),
      ],
    );

  // Keyed by record id so re-sorting under search/filter/pagination patches by
  // identity, not position — otherwise a card’s OnClick(ClickedRecord) can end
  // up over a different row. Each card is a real <button> in a list item, so
  // it’s focusable and announced as one of N records.
  const entryCard = ({ entry }: { entry: Entry }): Html =>
    h.keyed('li')(
      entry.id,
      [],
      [
        Button.view(
          {
            onClick: Message.ClickedRecord({ section: entry.section, id: entry.id }),
            toView: ({ button }) =>
              h.button(
                [...button, h.Class(entryCardStyle)],
                [
                  h.span([h.Class('font-medium text-neutral-900')], [entry.values[0] ?? '']),
                  h.div(
                    [h.Class('mt-1 flex flex-wrap items-center gap-2')],
                    columns
                      .slice(1)
                      .map((column, i) => fieldBadge(column, entry.values[i + 1] ?? '')),
                  ),
                ],
              ),
          },
          h,
        ),
      ],
    );

  const filterSelect = (column: string, columnIndex: number): Html => {
    const active = model.filters[column];
    const selected = active?._tag === 'Exact' ? active.value : '';

    const option = (optionValue: string, optionLabel: string): Html =>
      h.option([h.Value(optionValue), h.Selected(optionValue === selected)], [optionLabel]);

    return h.select(
      [
        h.OnChange((value) => Message.SelectedFilter({ column, value })),
        h.Class(filterSelectStyle),
      ],
      [
        option('', `All ${column}`),
        ...optionsFor(columnIndex).map((value) => option(value, value)),
      ],
    );
  };

  const filterRange = (column: string): Html => {
    const from = model.dateFilterPickers[dateFilterKey(column, 'from')];
    const to = model.dateFilterPickers[dateFilterKey(column, 'to')];
    if (from === undefined || to === undefined) return h.empty;
    const pickers = { from, to };
    const range = model.dateFilters[column];
    const hasRange = range !== undefined && (Option.isSome(range.from) || Option.isSome(range.to));

    const picker = (bound: 'from' | 'to'): Html =>
      h.block(
        DateFilterBinding.embedView({
          key: dateFilterKey(column, bound),
          slotId: `date-filter-${column}-${bound}`,
          model: pickers[bound],
          viewInputs: {
            anchor: { placement: 'bottom-start', gap: 4 },
            maybeSelectedDate: (bound === 'from' ? range?.from : range?.to) ?? Option.none(),
            ariaLabel: `${column} ${bound}`,
            triggerContent: (maybeDate) =>
              h.span(
                [],
                [
                  Option.match(maybeDate, {
                    onNone: () => `${column} ${bound}`,
                    onSome: (date) => Calendar.formatShort(date, Calendar.defaultEnglishLocale),
                  }),
                ],
              ),
            triggerClassName: filterSelectStyle,
            panelClassName: datePickerPanelStyle,
            toCalendarView: (attributes) => calendarView(attributes, h),
          },
        }),
      );

    return h.div(
      [h.Class('flex items-center gap-1')],
      [
        picker('from'),
        h.span([h.Class('text-sm text-neutral-400')], ['–']),
        picker('to'),
        hasRange
          ? Button.view(
              {
                onClick: Message.ClearedDateFilter({ column }),
                toView: ({ button }) =>
                  h.button(
                    [...button, h.AriaLabel(`Clear ${column} filter`), h.Class(filterClearStyle)],
                    ['✕'],
                  ),
              },
              h,
            )
          : h.empty,
      ],
    );
  };

  const filterCheckbox = (column: string, columnIndex: number): Html => {
    // The filter stores the set of *excluded* (unchecked) values. No filter =
    // nothing excluded = every option checked, which is the default.
    const active = model.filters[column];
    const excludedValues = active?._tag === 'Excluded' ? active.excluded : [];
    const listbox = model.filterListboxes[column];
    if (!listbox) return h.empty;
    const options = optionsFor(columnIndex);

    return h.block(
      FilterListboxBinding.embedView({
        key: column,
        slotId: `filter-${column}`,
        model: listbox,
        viewInputs: {
          items: options,
          // The Listbox highlights what’s *included* — the complement of the
          // stored excluded set.
          selectedValues: options.filter((value) => !excludedValues.includes(value)),
          // Label is always just the column name, regardless of what’s selected.
          buttonContent: h.span([], [column]),
          buttonClassName: filterSelectStyle,
          itemsClassName: filterDropdownPanelStyle,
          itemToConfig: (item, { isSelected }) => ({
            className: filterDropdownRowStyle,
            content: h.span(
              [h.Class('flex items-center gap-2')],
              [
                h.span([h.Class('w-4 text-center')], [isSelected ? '✓' : '']),
                h.span(
                  [],
                  [
                    countryFlags[item]
                      ? `${countryFlags[item]} ${countryNames[item] ?? item}`
                      : item,
                  ],
                ),
              ],
            ),
          }),
          ariaLabel: `${column} filter`,
          anchor: { placement: 'bottom-start', gap: 4 },
        },
      }),
    );
  };

  // Every section is backed by the real API; its state drives the skeleton,
  // the failure banner, and the Refresh control.
  const sectionState = model[current];
  const retry = retryBySection[current];
  const pending = AsyncData.isPending(sectionState);
  // Skeleton only on a cold load (no data yet); a Refreshing reload keeps the
  // current rows on screen (stale-while-revalidate).
  const showSkeleton = sectionState._tag === 'Loading';
  // A failure with no data to fall back on — Stale keeps its rows instead.
  const failureError = sectionState._tag === 'Failure' ? sectionState.error : '';

  const skeletonBar = (widthClass: string): Html =>
    h.div([h.Class(`h-3 rounded bg-neutral-200 ${widthClass}`)]);

  const skeletonCard = (): Html =>
    h.div(
      [h.Class(skeletonCardStyle)],
      [
        skeletonBar('h-4 w-1/3'),
        h.div(
          [h.Class('mt-2 flex flex-wrap gap-x-4 gap-y-1')],
          [skeletonBar('w-20'), skeletonBar('w-24'), skeletonBar('w-16')],
        ),
      ],
    );

  // Players pages server-side (see FetchPlayers), 10 records per request.
  // Every other section fetches its full list and pages through it
  // client-side, 10 records per page, over the already search/filtered list.
  const clientTotalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const clientPage = Math.min(Math.max(1, model.clientPage), clientTotalPages);
  const pageItems =
    current === 'players'
      ? visible
      : visible.slice((clientPage - 1) * PAGE_SIZE, clientPage * PAGE_SIZE);

  const pageButton = (label: string, disabled: boolean, onClick: Message): Html =>
    // An end-stop arrow STAYS in the tab order — not by choice: `isDisabled`
    // is Ui.Button’s one blocked mode and it is the aria-disabled treatment,
    // `tabindex="0"` included. (An earlier note here claimed the opposite and
    // called it deliberate.) It does drop the OnClick, so the arrow is inert
    // where it matters; what it costs is a tab stop that does nothing, which
    // is why the label has to look blocked.
    Button.view(
      {
        onClick,
        isDisabled: disabled,
        toView: ({ button }) =>
          h.button(
            [...button, h.Class(disabled ? paginationButtonInertStyle : paginationButtonStyle)],
            [label],
          ),
      },
      h,
    );

  const pagination = (): Html => {
    if (current === 'players') {
      if (model.players._tag === 'Idle') return h.empty;
      const totalPages = Math.max(1, Math.ceil(model.playersTotal / PAGE_SIZE));
      const page = model.playersPage;
      const busy = AsyncData.isPending(model.players);

      return h.div(
        [h.Class('mt-6 flex items-center justify-between border-t border-neutral-200 pt-4')],
        [
          h.span(
            [h.Class('text-sm text-neutral-500')],
            [`Page ${page} of ${totalPages} — ${model.playersTotal} total`],
          ),
          h.div(
            [h.Class('flex gap-2')],
            [
              pageButton(
                'Previous',
                busy || page <= 1,
                Message.ClickedPlayersPage({ page: page - 1 }),
              ),
              pageButton(
                'Next',
                busy || page >= totalPages,
                Message.ClickedPlayersPage({ page: page + 1 }),
              ),
            ],
          ),
        ],
      );
    }

    if (visible.length <= PAGE_SIZE) return h.empty;

    return h.div(
      [h.Class('mt-6 flex items-center justify-between border-t border-neutral-200 pt-4')],
      [
        h.span(
          [h.Class('text-sm text-neutral-500')],
          [`Page ${clientPage} of ${clientTotalPages} — ${visible.length} total`],
        ),
        h.div(
          [h.Class('flex gap-2')],
          [
            pageButton(
              'Previous',
              clientPage <= 1,
              Message.ClickedClientPage({ page: clientPage - 1 }),
            ),
            pageButton(
              'Next',
              clientPage >= clientTotalPages,
              Message.ClickedClientPage({ page: clientPage + 1 }),
            ),
          ],
        ),
      ],
    );
  };

  const sectionStatusBanner = (): Html => {
    if (sectionState._tag !== 'Failure') return h.empty;
    return h.div(
      [
        h.Role('alert'),
        h.Class(
          'mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3',
        ),
      ],
      [
        h.span(
          [h.Class('text-sm text-rose-700')],
          [`Couldn’t load ${label.toLowerCase()}: ${failureError}`],
        ),
        Button.view(
          {
            onClick: retry,
            toView: ({ button }) => h.button([...button, h.Class(retryButtonStyle)], ['Retry']),
          },
          h,
        ),
      ],
    );
  };

  // A shared link couldn’t resolve its record (e.g. a deleted team, or a
  // player not on the currently loaded page).
  const linkErrorBanner = (): Html => {
    if (model.linkError === '') return h.empty;
    return h.div(
      [
        h.Role('alert'),
        h.Class(
          'mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3',
        ),
      ],
      [
        // No "shared link" prefix: this banner started life as a deep-link
        // failure, but the delete guard writes it on a plain Back/Forward too,
        // where no link was involved. The message says what happened.
        h.span([h.Class('text-sm text-amber-800')], [model.linkError]),
      ],
    );
  };

  return h.main(
    [h.Class('flex-1')],
    [
      h.div(
        [h.Class('flex items-start justify-between gap-4')],
        [
          h.div(
            [],
            [
              h.h1([h.Class('text-2xl font-medium md:text-3xl')], [label]),
              showSkeleton
                ? h.div([h.Class('mt-2 h-4 w-20 rounded bg-neutral-200')])
                : h.p([h.Class('mt-1 text-sm text-neutral-500')], [countLine]),
            ],
          ),
          h.div(
            [h.Class('flex shrink-0 gap-2')],
            [
              // Only sections backed by the real API have anything to refresh.
              // The left segment is just a health diode (from GET /health) —
              // not clickable; only the label on the right triggers a refetch.
              h.div(
                [h.Class(refreshControlStyle)],
                [
                  // Role('status') makes the diode a live region, so a health
                  // flip is announced, not just recolored.
                  h.span([
                    h.Role('status'),
                    h.AriaLabel(
                      model.serverHealth === 'Down' ? 'Server unreachable' : 'Server reachable',
                    ),
                    h.Class(`${diodeStyle} ${diodeColorStyle[model.serverHealth]}`),
                  ]),
                  Button.view(
                    {
                      onClick: retry,
                      // Keeping the tab stop is right here whatever the
                      // component did: the label reads "Refreshing…" and the
                      // AriaLive below announces it, so the button is worth
                      // reaching while the fetch is in flight. It just isn’t the
                      // native `disabled` an earlier note here claimed.
                      isDisabled: pending,
                      toView: ({ button }) =>
                        h.button(
                          [
                            ...button,
                            h.AriaLive('polite'),
                            h.Class(pending ? refreshButtonInertStyle : refreshButtonStyle),
                          ],
                          [
                            pending
                              ? 'Refreshing…'
                              : model.serverHealth === 'Down'
                                ? 'Retry'
                                : 'Refresh',
                          ],
                        ),
                    },
                    h,
                  ),
                ],
              ),
              Button.view(
                {
                  onClick: Message.ClickedAddNew(),
                  toView: ({ button }) =>
                    h.button([...button, h.Class(addNewStyle)], ['+ Add new']),
                },
                h,
              ),
            ],
          ),
        ],
      ),
      sectionStatusBanner(),
      linkErrorBanner(),
      // Placeholder-only visually; the real <label> is sr-only so the search
      // field is properly labeled without a visible caption.
      Input.view(
        {
          id: 'section-search',
          type: 'search',
          placeholder: `Search ${label.toLowerCase()}…`,
          value: model.search,
          onInput: (value) => Message.UpdatedSearch({ value }),
          toView: (attributes) =>
            h.div(
              [h.Class('mt-6')],
              [
                h.label([...attributes.label, h.Class('sr-only')], [`Search ${label}`]),
                h.input([...attributes.input, h.Class(searchInputStyle)]),
              ],
            ),
        },
        h,
      ),
      h.div(
        [h.Class('mt-3 flex flex-wrap gap-2')],
        filterColumns.map(({ column, index }) => {
          if (column.kind === 'date') return filterRange(column.label);
          if (column.kind === 'checkbox') return filterCheckbox(column.label, index);
          return filterSelect(column.label, index);
        }),
      ),
      isServerPaged && isNarrowed
        ? h.p(
            [h.Role('status'), h.Class('mt-3 text-xs text-neutral-500')],
            [
              `Searching page ${model.playersPage} only — the players list is paginated by the server, so records on other pages are not included.`,
            ],
          )
        : h.empty,
      showSkeleton
        ? h.div(
            [h.Class('mt-6 flex flex-col gap-2')],
            Array.makeBy(5, () => skeletonCard()),
          )
        : Array.isReadonlyArrayNonEmpty(pageItems)
          ? h.ul([h.Class('mt-6 flex flex-col gap-2')], pageItems.map(entryCard))
          : h.p(
              [h.Role('status'), h.Class('mt-6 text-sm text-neutral-500')],
              [isServerPaged && isNarrowed ? 'No matches on this page.' : 'No matches.'],
            ),
      pagination(),
    ],
  );
};

// Lays out a DatePicker’s embedded calendar from the component’s attribute
// bundles: the Days grid, plus the Months/Years drill-downs reached through
// the heading button.
const calendarView = (
  attributes: UiCalendar.CalendarAttributes,
  h: ApplicationViewBuilder,
): Html => {
  const dayStyle = (cell: UiCalendar.DayCell): string =>
    clsx(
      'h-8 w-8 cursor-pointer rounded-md text-sm transition',
      cell.isSelected
        ? 'bg-neutral-900 text-white'
        : cell.isInViewMonth
          ? 'text-neutral-700 hover:bg-neutral-100'
          : 'text-neutral-300 hover:bg-neutral-100',
      !cell.isSelected && cell.isToday && 'ring-1 ring-neutral-400',
    );

  const gridCellStyle = (isSelected: boolean): string =>
    clsx(
      'cursor-pointer rounded-md px-2 py-2 text-center text-sm transition',
      isSelected ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100',
    );

  return Match.value(attributes).pipe(
    Match.tagsExhaustive({
      Days: (mode) =>
        h.div(
          [...mode.root, h.Class('w-64 p-3')],
          [
            h.div(
              [h.Class('flex items-center justify-between pb-2')],
              [
                h.button([...mode.previousMonthButton, h.Class(calendarNavButtonStyle)], ['‹']),
                h.button(
                  [...mode.headingButton, h.Class(calendarHeadingStyle)],
                  [mode.heading.text],
                ),
                h.button([...mode.nextMonthButton, h.Class(calendarNavButtonStyle)], ['›']),
              ],
            ),
            h.div(
              [...mode.grid],
              [
                h.div(
                  [...mode.headerRow, h.Class('grid grid-cols-7')],
                  mode.columnHeaders.map((header) =>
                    h.div(
                      [...header.attributes, h.Class('py-1 text-center text-xs text-neutral-400')],
                      [header.name],
                    ),
                  ),
                ),
                ...mode.weeks.map((week) =>
                  h.div(
                    [...week.attributes, h.Class('grid grid-cols-7')],
                    week.cells.map((cell) =>
                      h.div(
                        [...cell.cellAttributes],
                        [
                          h.button(
                            [...cell.buttonAttributes, h.Class(dayStyle(cell))],
                            [cell.label],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      Months: (mode) =>
        h.div(
          [...mode.root, h.Class('w-64 p-3')],
          [
            h.button([...mode.headingButton, h.Class(calendarHeadingStyle)], [mode.heading.text]),
            h.div(
              [...mode.grid, h.Class('grid grid-cols-3 gap-1 pt-2')],
              mode.cells.map((cell) =>
                h.div(
                  [...cell.cellAttributes],
                  [
                    h.button(
                      [...cell.buttonAttributes, h.Class(gridCellStyle(cell.isSelected))],
                      [cell.shortLabel],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      Years: (mode) =>
        h.div(
          [...mode.root, h.Class('w-64 p-3')],
          [
            h.div(
              [h.Class('flex items-center justify-between')],
              [
                h.button([...mode.previousPageButton, h.Class(calendarNavButtonStyle)], ['‹']),
                h.span(
                  [
                    h.Id(mode.heading.id),
                    h.Class('px-2 py-1 text-sm font-medium text-neutral-900'),
                  ],
                  [mode.heading.text],
                ),
                h.button([...mode.nextPageButton, h.Class(calendarNavButtonStyle)], ['›']),
              ],
            ),
            h.div(
              [...mode.grid, h.Class('grid grid-cols-3 gap-1 pt-2')],
              mode.cells.map((cell) =>
                h.div(
                  [...cell.cellAttributes],
                  [
                    h.button(
                      [...cell.buttonAttributes, h.Class(gridCellStyle(cell.isSelected))],
                      [cell.label],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
    }),
  );
};
