import { Array, Option, Result, absurd, pipe } from 'effect';
import { AsyncData, Update } from 'foldkit';
import { modifyFields } from 'foldkit/struct';
import { UrlRequest } from 'foldkit/navigation';
import { toString as urlToString } from 'foldkit/url';

import {
  AppRoute,
  homeRouter,
  recordRouter,
  routeSection,
  sectionRouter,
  urlToAppRoute,
} from './route';
import { PAGE_SIZE } from './api';
import type { Column } from './api';
import { Section } from './section';
import {
  ColumnFilter,
  DrawerState,
  Entry,
  LOCAL_ID_PREFIX,
  LogEntry,
  Model,
  ParticipationsData,
  SectionData,
  Session,
} from './model';

import * as FieldValidation from 'foldkit/fieldValidation';

import {
  checkboxColumnLabels,
  columnRules,
  draftOf,
  draftValues,
  emptyDraft,
  isDraftSavable,
  drawerRecord,
  editRecord,
  findRecord,
  pointsFor,
  sectionData,
  statsFor,
  withDraft,
} from './data';
import {
  POINTS_CHART_HOST_ID,
  fetchAssociations,
  fetchClubs,
  fetchCompetitions,
  fetchEditions,
  fetchHealth,
  fetchNationals,
  fetchParticipations,
  fetchPlayers,
  fetchTeamById,
  load,
  navigate,
  stampDelete,
  stampSave,
  syncChart,
  syncPointsChart,
} from './command';
import {
  ApplicationComposition,
  DialogBinding,
  FilterListboxBinding,
  initDateFilterPickers,
} from './composition';
import { ApplicationBlock } from './block';
import { initialModel } from './initial-model';

const upsertEntry = (rows: ReadonlyArray<Entry>, entry: Entry): ReadonlyArray<Entry> => [
  ...rows.filter((row) => !(row.section === entry.section && row.id === entry.id)),
  entry,
];

// Evolves ONE section’s AsyncData field by name. The field names match the
// Section literals, but `modifyFields` needs a literal key, so the switch is what turns
// a runtime section into the right field — every handler that touches a
// section’s rows goes through here rather than naming the field itself.
const evolveSection = (
  model: Model,
  section: Section,
  f: (data: SectionData) => SectionData,
): Model => {
  switch (section) {
    case 'players':
      return modifyFields(model, { players: f });
    case 'clubs':
      return modifyFields(model, { clubs: f });
    case 'nationals':
      return modifyFields(model, { nationals: f });
    case 'competitions':
      return modifyFields(model, { competitions: f });
    case 'editions':
      return modifyFields(model, { editions: f });
    case 'associations':
      return modifyFields(model, { associations: f });
    default:
      return absurd(section);
  }
};

// LOCAL EDITS THE WIRE DOESN’T KNOW ABOUT. Deletes are soft and creates are
// client-side — neither ever reaches the backend, because there is no write
// endpoint yet. So any response that REPLACES a section’s rows would undo both:
// a Refresh, a Retry, or a fetch already in flight when the editor pressed
// delete. Fixing only the Back-button path (see applyRoute) left those open.
//
// The deleted ids come from the MODEL, not from the rows on hand. Deriving them
// from the loaded rows works for the five sections that load whole and fails on
// the one that doesn’t: Players pages server-side, so a merge against page 2
// never sees the id deleted on page 1 and quietly drops the marker.
//
// Locally created rows ride along on every page of a paged section, which is
// visibly odd on Players — but losing an unsaved record outright is worse, and
// both go away the moment a real save endpoint exists. (Signing out is NOT one
// of these paths: it swaps in a fresh model, ledger included, on purpose.)
const deletedKey = (section: Section, id: string): string => `${section}:${id}`;

const mergeLocalEdits = (
  current: SectionData,
  incoming: ReadonlyArray<Entry>,
  section: Section,
  deletedRecordIds: ReadonlyArray<string>,
): ReadonlyArray<Entry> => {
  const deleted = new Set(deletedRecordIds);
  const known = Option.getOrElse(AsyncData.getData(current), () => []);
  const localOnly = known.filter((row) => row.id.startsWith(LOCAL_ID_PREFIX));
  return [
    ...incoming.map((row) =>
      deleted.has(deletedKey(section, row.id)) ? modifyFields(row, { isDeleted: () => true }) : row,
    ),
    ...localOnly,
  ];
};

// The column descriptors behind whichever drawer state is open ([] when shut).
const drawerColumns = (drawer: Model['drawer']): ReadonlyArray<Column> =>
  drawer._tag === 'Closed' ? [] : sectionData[drawer.section].columns;

// IS THIS RECORD DELETED? Ask the LEDGER, not the rows. The row’s `isDeleted`
// flag is a render signal and a fallback: the row can be absent entirely — a
// list response that no longer carries it — while the ledger still knows. Both
// the route guard and the by-id response used `findRecord` alone, so once a
// refetch dropped the row they let the record back in live, and the NEXT
// refetch flipped it deleted again.
const isLedgerDeleted = (model: Model, section: Section, id: string): boolean =>
  model.deletedRecordIds.includes(deletedKey(section, id)) ||
  findRecord(model, section, id)?.isDeleted === true;

// Upserts a record into a section’s rows, forcing the section to Success —
// the row has to be there whatever state the list is in. Both callers need
// that: a deep-linked record can arrive before the section’s list has been
// fetched, and a newly created one can be saved after that fetch failed.
const upsertRecord = (data: SectionData, entry: Entry): SectionData =>
  SectionData.Success({
    data: upsertEntry(
      Option.getOrElse(AsyncData.getData(data), () => []),
      entry,
    ),
  });

// Maps a section’s loaded rows in place (no-op unless it holds data).
const mapSectionRows = (
  data: SectionData,
  f: (rows: ReadonlyArray<Entry>) => ReadonlyArray<Entry>,
): SectionData => AsyncData.map(data, f);

// Signed out there is no drawer in the DOM at all — the login view replaces
// the whole shell — so a show command would target a missing <dialog>. A
// pre-auth deep link still records what should be open in `drawer`; sign-in
// re-applies the route and opens it for real then. Both open and close are
// no-ops when the dialog is already in the target state, so callers can
// thread them unconditionally.
const openDialog = (model: Model) =>
  model.session._tag === 'Anonymous' ? [] : [DialogBinding.requestOpen()];

// One section's fetch Command.
type SectionFetch = ReturnType<
  | typeof fetchPlayers
  | typeof fetchClubs
  | typeof fetchNationals
  | typeof fetchCompetitions
  | typeof fetchEditions
  | typeof fetchAssociations
>;

// Every route that shows a LIST lands on the same state: the route stored, the
// nav closed, and the drawer shut for real — the Dialog Block included, so
// a back button out of an open record releases the scroll lock and focus trap
// rather than leaving them behind. Home, NotFound, Section and the
// record-that-can’t-be-opened fallback are all this.
const showList = (route: AppRoute) =>
  Update.combineSteps([
    ApplicationBlock.makeStep((stepModel) => ({
      model: modifyFields(stepModel, {
        route: () => route,
        isMenuOpen: () => false,
        drawer: () => DrawerState.Closed(),
        // Whatever went wrong reaching a record belongs to that attempt, not to
        // the list you land on. Callers that DO want to explain themselves set
        // linkError after this (see the deleted-record guard in applyRoute).
        linkError: () => '',
      }),
    })),
    DialogBinding.requestClose(),
  ]);

// Applies a parsed URL to the model, as a Step — on browser back/forward
// (ChangedUrl) and again at sign-in. Deep-linking to a specific record is fully
// reliable for Clubs/Nationals (fetched by id via GET /teams/{id} if not already
// loaded); other sections have no single-record endpoint, so a link only opens
// the record if it’s already in the currently loaded list — otherwise it falls
// back to that section’s list.
const applyRoute = (route: AppRoute) =>
  ApplicationBlock.makeStep((model) =>
    AppRoute.match(route, {
      // The dashboard landing page — the default entrypoint after signing in.
      Home: () => showList(route),
      NotFound: () => showList(route),
      Section: () => showList(route),
      Record: ({ section, id }) => {
        const found = findRecord(model, section, id);
        // A row that IS loaded and soft-deleted is not the same as one that
        // isn’t loaded, and collapsing the two RESURRECTED it: the id fetch
        // below still succeeds (the delete is mock-only and never reached the
        // backend), and SucceededFetchTeamById upserts what comes back as
        // live. Delete a club, land on the section list, press Back — the
        // record returned and its drawer reopened on it. This is one of three
        // doors: SucceededFetchTeamById guards the in-flight response, and
        // mergeLocalEdits guards every full section refetch.
        if (isLedgerDeleted(model, section, id)) {
          return Update.combineSteps([
            showList(route),
            ApplicationBlock.makeStep((stepModel) => ({
              model: modifyFields(stepModel, { linkError: () => 'That record was deleted.' }),
            })),
          ]);
        }
        const entry = found;
        if (entry) {
          return Update.combineSteps([
            ...openDialog(model),
            ApplicationBlock.makeStep((stepModel) => ({
              model: modifyFields(stepModel, {
                route: () => route,
                isMenuOpen: () => false,
                drawer: () => editRecord(entry),
                chartError: () => Option.none(),
                linkError: () => '',
              }),
            })),
          ]);
        }
        if (section === 'clubs' || section === 'nationals') {
          return {
            model: modifyFields(model, {
              route: () => route,
              isMenuOpen: () => false,
            }),
            // Not while signed out: the shell isn’t on screen to show the
            // record, and sign-in re-applies this very route — which fetched
            // the same team a second time for nothing.
            commands: model.session._tag === 'Anonymous' ? [] : [fetchTeamById(section, id)],
          };
        }
        // No single-record endpoint for this section (or it’s mock-only) —
        // fall back to the section’s list instead of a broken "open" state
        // (routeSection still selects the list to show).
        return showList(route);
      },
    }),
  );

// The browsable sections and the fetch each kicks off at sign-in. Driving the
// fan-out from this list keeps SubmittedSignIn declarative instead of an
// imperative push per section. (Participations isn’t here — it has no section
// UI and is fetched alongside.)
const SIGN_IN_SECTIONS: ReadonlyArray<{
  readonly section: Section;
  readonly fetch: (model: Model) => SectionFetch;
}> = [
  { section: 'players', fetch: (model) => fetchPlayers(model.playersPage) },
  { section: 'clubs', fetch: () => fetchClubs() },
  { section: 'nationals', fetch: () => fetchNationals() },
  { section: 'competitions', fetch: () => fetchCompetitions() },
  { section: 'editions', fetch: () => fetchEditions() },
  { section: 'associations', fetch: () => fetchAssociations() },
];

// A retry transitions the section to Refreshing (if it holds data) or Loading
// and re-fetches; if it’s already pending, revalidateOrLoad returns None and
// nothing happens (no double-fetch).
const retrySection = <Retry>(model: Model, section: Section, commands: ReadonlyArray<Retry>) =>
  Option.match(AsyncData.revalidateOrLoad(model[section]), {
    onNone: () => ({ model }),
    onSome: (next) => ({ model: evolveSection(model, section, () => next), commands }),
  });
export const update = ApplicationComposition.makeUpdate({
  // The credential fields only exist while signed out — a stray input
  // message after sign-in has nothing to write into.
  UpdatedEmail: (model, { value }) => ({
    model: modifyFields(model, {
      session: (session) =>
        session._tag === 'Anonymous' ? modifyFields(session, { emailInput: () => value }) : session,
    }),
  }),
  UpdatedPassword: (model, { value }) => ({
    model: modifyFields(model, {
      session: (session) =>
        session._tag === 'Anonymous'
          ? modifyFields(session, { passwordInput: () => value })
          : session,
    }),
  }),
  // NOTE: mock sign-in — there is no backend authentication endpoint
  // yet, so any credentials (including empty ones) are accepted. Signing
  // in kicks off every section’s first fetch.
  SubmittedSignIn: (model) => {
    // Fan out over the section list: every section that isn’t already in
    // flight gets fetched, flipping to Loading — or to Refreshing, which
    // keeps what it holds on screen meanwhile. Fetching only the IDLE
    // sections stranded any section a pre-sign-in deep link had already
    // force-populated with its single record (upsertRecord makes that a
    // Success): it stayed a one-row list until a manual Refresh.
    // Sections and participations are different AsyncData instances but
    // the same six tags, so the in-flight question is asked once — over the
    // union of the two, not over a bare `{_tag: string}` that would accept
    // any struct and let a misspelled tag through.
    const isInFlight = (data: SectionData | ParticipationsData): boolean =>
      data._tag === 'Loading' || data._tag === 'Refreshing';
    const start = (data: SectionData): SectionData =>
      isInFlight(data)
        ? data
        : Option.match(AsyncData.getData(data), {
            onNone: () => SectionData.Loading(),
            onSome: (rows) => SectionData.Refreshing({ data: rows }),
          });
    const startParticipations = (data: ParticipationsData): ParticipationsData =>
      isInFlight(data)
        ? data
        : Option.match(AsyncData.getData(data), {
            onNone: () => ParticipationsData.Loading(),
            onSome: (rows) => ParticipationsData.Refreshing({ data: rows }),
          });
    const sectionFetches = SIGN_IN_SECTIONS.filter(
      (entry) => !isInFlight(model[entry.section]),
    ).map((entry) => entry.fetch(model));
    // Participations gets the same treatment for the same reason: an
    // Idle-only guard stranded a Failure (or a pre-auth deep link’s
    // forced Success) until someone hit Retry by hand.
    const participationsFetch = isInFlight(model.participations) ? [] : [fetchParticipations()];
    const signIn = ApplicationBlock.makeFieldsStep(() => ({
      // Only the email crosses into the signed-in state — the password
      // input is dropped here, not carried along.
      session: (session) =>
        session._tag === 'Anonymous' ? Session.SignedIn({ email: session.emailInput }) : session,
      players: start,
      clubs: start,
      nationals: start,
      competitions: start,
      editions: start,
      associations: start,
      participations: startParticipations,
    }));
    // Re-apply the route now that the shell is on screen: a deep link that
    // arrived before sign-in parked its Record route in the model, but the
    // drawer couldn’t be presented from behind the login view (openDialog
    // no-ops while Anonymous). This is what finally opens it.
    return Update.combineSteps(model, [
      signIn,
      applyRoute(model.route),
      ApplicationBlock.makeStep((stepModel) => ({
        model: stepModel,
        commands: [...sectionFetches, ...participationsFetch, fetchHealth()],
      })),
    ]);
  },
  // Signing out swaps in the fresh model but keeps the live dialog
  // Block's Model: the login view doesn’t render the dialog, so if the drawer
  // was open its element unmounts and the component’s Unmounted backstop
  // reclaims the scroll lock and focus trap (a fresh closed dialog model
  // would skip that release). The Tabs, the filter Listboxes and the date
  // filter pickers survive as they are: they hold no selection, and the
  // pickers are seeded once by FetchToday at boot. The URL returns home with the
  // model (leaving /players in the bar would deep-link the next sign-in).
  ClickedSignOut: (model) => ({
    model: {
      ...initialModel(),
      dialog: model.dialog,
      tabs: model.tabs,
      filterListboxes: model.filterListboxes,
      dateFilterPickers: model.dateFilterPickers,
    },
    commands: [navigate(homeRouter())],
  }),
  // Switching section closes the mobile nav and drawer, and clears filters.
  SelectedSection: (model, { section }) =>
    Update.combineSteps(model, [
      ApplicationBlock.makeStep((stepModel) => ({
        model: modifyFields(stepModel, {
          route: () => AppRoute.Section({ section }),
          isMenuOpen: () => false,
          search: () => '',
          filters: () => ({}),
          dateFilters: () => ({}),
          drawer: () => DrawerState.Closed(),
          clientPage: () => 1,
          linkError: () => '',
        }),
        commands: [navigate(sectionRouter({ section }))],
      })),
      DialogBinding.requestClose(),
      // Closed, so a dropdown left open on the previous section can’t carry its
      // open state across.
      ...checkboxColumnLabels.map((column) => FilterListboxBinding.requestClose(column)),
    ]),
  // Back to the dashboard landing page.
  ClickedDashboard: (model) => ({
    model: modifyFields(model, {
      route: () => AppRoute.Home(),
      isMenuOpen: () => false,
      linkError: () => '',
    }),
    commands: [navigate(homeRouter())],
  }),
  ToggledMenu: (model) => ({ model: modifyFields(model, { isMenuOpen: (open) => !open }) }),
  UpdatedSearch: (model, { value }) => ({
    model: modifyFields(model, { search: () => value, clientPage: () => 1 }),
  }),
  // A dropdown column’s exact-match choice; '' (the "All" option) drops
  // the column’s filter entirely.
  SelectedFilter: (model, { column, value }) => {
    const { [column]: _removed, ...rest } = model.filters;
    return {
      model: modifyFields(model, {
        filters: () => (value === '' ? rest : { ...rest, [column]: ColumnFilter.Exact({ value }) }),
        clientPage: () => 1,
      }),
    };
  },
  // Today’s date arrived from the clock at boot — seed the date filter
  // DatePickers with it so their calendar grids open onto it.
  FetchedToday: (model, { today }) => Update.combineSteps(model, initDateFilterPickers(today)),
  // Drops both bounds of a date column’s range. Purely parent-side — the
  // DatePickers hold no selection state to reset.
  ClearedDateFilter: (model, { column }) => {
    const { [column]: _removed, ...rest } = model.dateFilters;
    return { model: modifyFields(model, { dateFilters: () => rest, clientPage: () => 1 }) };
  },
  // Open the drawer in creation mode: a blank draft, no existing record.
  // Only reachable from a section list — on the dashboard there is no
  // section to create into.
  ClickedAddNew: (model) =>
    Option.match(routeSection(model.route), {
      onNone: () => ApplicationBlock.makeNoopStep()(model),
      onSome: (section) =>
        Update.combineSteps(model, [
          ...openDialog(model),
          (stepModel) => ({
            model: modifyFields(stepModel, {
              drawer: () => DrawerState.Creating({ section, draft: emptyDraft(section) }),
              chartError: () => Option.none(),
            }),
          }),
        ]),
    }),
  // Open the profile drawer with a working copy of the record’s values.
  ClickedRecord: (model, { section, id }) => {
    const entry = findRecord(model, section, id);
    if (!entry) return { model };
    return Update.combineSteps(model, [
      ...openDialog(model),
      (stepModel) => ({
        model: modifyFields(stepModel, {
          route: () => AppRoute.Record({ section, id }),
          drawer: () => editRecord(entry),
          chartError: () => Option.none(),
          linkError: () => '',
        }),
        commands: [navigate(recordRouter({ section, id }))],
      }),
    ]);
  },
  // Every keystroke is judged by the column’s own rules, and the verdict is
  // what the Model holds — so the view renders an error without deciding
  // what an error is, and the save asks the same question the field already
  // answered rather than re-implementing it.
  UpdatedDraftField: (model, { index, value }) => ({
    model: modifyFields(model, {
      drawer: (drawer) => {
        const column = drawerColumns(drawer)[index];
        const judge = (text: string): FieldValidation.Field<string> =>
          column === undefined
            ? FieldValidation.NotValidated({ value: text })
            : FieldValidation.validate(columnRules(column))(text);
        return withDraft(
          drawer,
          draftOf(drawer).map((current, i) => (i === index ? judge(value) : current)),
        );
      },
    }),
  }),
  // Commit the draft — either creating a new record or updating an
  // existing one (logging which fields changed, for the History tab).
  // Mock only, no backend yet.
  ClickedSaveRecord: (model) => {
    const drawer = model.drawer;
    if (drawer._tag === 'Creating') {
      const { section } = drawer;
      // A derived column’s draft cell holds the PARENT’S ID — creating is
      // the one mode where it’s editable, and the drawer renders it as a
      // picker over the referenced section. Lifting it into parentId is
      // what actually files the record under its parent: a new edition
      // used to be born with parentId '' and no way to fix it, since the
      // cell goes read-only the moment the record exists.
      const columns = sectionData[section].columns;
      const values = draftValues(drawer);
      const referenceIndex = Array.findFirstIndex(
        columns,
        (column) => column.derived !== undefined,
      );
      const parentId = pipe(
        referenceIndex,
        Option.flatMap((index) => Array.get(values, index)),
        Option.getOrElse(() => ''),
      );
      // The same question the drawer asks to block Save, asked of the same
      // rules — not a second implementation of it. A held Enter or a
      // replayed message must not file a record the form would refuse.
      if (!isDraftSavable(section, drawer.draft)) return ApplicationBlock.makeNoopStep()(model);
      const entry: Entry = {
        section,
        values,
        isDeleted: false,
        id: `${LOCAL_ID_PREFIX}${model.nextLocalId}`,
        parentId,
      };
      // Forced in rather than mapped over the loaded rows: AsyncData.map
      // is a no-op on Idle/Loading/Failure, so saving a new record after a
      // failed section fetch used to discard it silently while the drawer
      // closed as though it had saved.
      return Update.combineSteps(model, [
        (stepModel) => ({
          model: modifyFields(
            evolveSection(stepModel, section, (data) => upsertRecord(data, entry)),
            {
              route: () => AppRoute.Section({ section }),
              nextLocalId: (n) => n + 1,
              drawer: () => DrawerState.Closed(),
              // The record exists NOW; its History entry needs a clock, which
              // `update` can’t read. StampSave answers with SavedRecordAt, and
              // the drawer is closed by then — that is how the handler knows a
              // create is what it is stamping (see SavedRecordAt).
              pendingLogRecordId: () => entry.id,
            },
          ),
          commands: [stampSave(), navigate(sectionRouter({ section }))],
        }),
        DialogBinding.requestClose(),
      ]);
    }
    if (drawer._tag !== 'Editing') return ApplicationBlock.makeNoopStep()(model);
    // Editing commits with a timestamped edit log. The timestamp comes from
    // the clock via StampSave (keeping `update` pure); SavedRecordAt then
    // does the commit with it.
    return ApplicationBlock.makeCommandsStep(() => [stampSave()])(model);
  },
  SavedRecordAt: (model, { at }) => {
    // A create left its id behind and closed the drawer; an edit still has
    // it open. One stamp, two events.
    if (model.pendingLogRecordId !== '') {
      return {
        model: modifyFields(model, {
          editLog: (log) => [
            LogEntry.RecordCreated({ recordId: model.pendingLogRecordId, at }),
            ...log,
          ],
          pendingLogRecordId: () => '',
        }),
      };
    }
    const drawer = model.drawer;
    if (drawer._tag !== 'Editing') return { model };
    const { section, id } = drawer;
    const entry = findRecord(model, section, id);
    if (!entry) return { model };

    const draft = draftValues(drawer);
    const columns = sectionData[section].columns;
    const changes: ReadonlyArray<LogEntry> = columns.flatMap((column, i) => {
      const from = entry.values[i] ?? '';
      const to = draft[i] ?? '';
      return from === to
        ? []
        : [LogEntry.FieldChanged({ recordId: id, field: column.label, from, to, at })];
    });

    return Update.combineSteps(model, [
      (stepModel) => ({
        model: modifyFields(
          evolveSection(stepModel, section, (data) =>
            mapSectionRows(data, (rows) =>
              rows.map((row) => (row.id === id ? modifyFields(row, { values: () => draft }) : row)),
            ),
          ),
          {
            route: () => AppRoute.Section({ section }),
            editLog: (log) => [...changes, ...log],
            drawer: () => DrawerState.Closed(),
          },
        ),
        commands: [navigate(sectionRouter({ section }))],
      }),
      DialogBinding.requestClose(),
    ]);
  },
  ClickedDeleteRecord: (model) => ({
    model: modifyFields(model, {
      drawer: (drawer) =>
        drawer._tag === 'Editing'
          ? modifyFields(drawer, { isConfirmingDelete: () => true })
          : drawer,
    }),
  }),
  ClickedCancelDelete: (model) => ({
    model: modifyFields(model, {
      drawer: (drawer) =>
        drawer._tag === 'Editing'
          ? modifyFields(drawer, { isConfirmingDelete: () => false })
          : drawer,
    }),
  }),
  // Soft-delete: mark the record and close the drawer (mock — no backend yet).
  ClickedConfirmDelete: (model) => {
    const drawer = model.drawer;
    if (drawer._tag !== 'Editing') return { model };
    const { section, id } = drawer;
    return Update.combineSteps(model, [
      (stepModel) => ({
        model: modifyFields(
          evolveSection(stepModel, section, (data) =>
            mapSectionRows(data, (rows) =>
              rows.map((row) =>
                row.id === id ? modifyFields(row, { isDeleted: () => true }) : row,
              ),
            ),
          ),
          {
            route: () => AppRoute.Section({ section }),
            drawer: () => DrawerState.Closed(),
            // The ledger, not the row flag, is what survives a refetch.
            deletedRecordIds: (ids) => [...ids, deletedKey(section, id)],
            pendingLogRecordId: () => id,
          },
        ),
        commands: [stampDelete(), navigate(sectionRouter({ section }))],
      }),
      DialogBinding.requestClose(),
    ]);
  },
  DeletedRecordAt: (model, { at }) => ({
    model: modifyFields(model, {
      editLog: (log) =>
        model.pendingLogRecordId === ''
          ? log
          : [LogEntry.RecordDeleted({ recordId: model.pendingLogRecordId, at }), ...log],
      pendingLogRecordId: () => '',
    }),
  }),
  // Once a chart’s host element is mounted, push the current record’s
  // data into it (mirrors Foldkit’s charting example: Mount only creates
  // the chart instance, Command feeds it data). Two hosts share this
  // message — branch on which one just mounted.
  SucceededMountChart: (model, { hostId }) => {
    const entry = drawerRecord(model);
    if (!entry) return { model: modifyFields(model, { chartError: () => Option.none() }) };
    if (hostId === POINTS_CHART_HOST_ID) {
      return {
        model: modifyFields(model, { chartError: () => Option.none() }),
        commands: [syncPointsChart({ hostId, ...pointsFor(entry) })],
      };
    }
    return {
      model: modifyFields(model, { chartError: () => Option.none() }),
      commands: [syncChart({ hostId, ...statsFor(entry) })],
    };
  },
  FailedMountChart: (model, { reason }) => ({
    model: modifyFields(model, { chartError: () => Option.some(reason) }),
  }),
  SucceededSyncChart: (model) => ({ model }),
  FailedSyncChart: (model, { reason }) => ({
    model: modifyFields(model, { chartError: () => Option.some(reason) }),
  }),
  // A fetched page replaces the section’s rows (one page at a time, not the
  // running total). settle folds the result into the AsyncData: success →
  // Success, failure → Failure or, if a prior page is still shown, Stale.
  SucceededFetchPlayers: (model, { entries, total }) => ({
    model: modifyFields(model, {
      players: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'players', model.deletedRecordIds),
        }),
      playersTotal: () => total,
    }),
  }),
  FailedFetchPlayers: (model, { reason }) => ({
    model: modifyFields(model, {
      players: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryPlayers: (model) =>
    retrySection(model, 'players', [fetchPlayers(model.playersPage), fetchHealth()]),
  // Clamped against the advertised page count, and a no-op while a page
  // fetch is already in flight (revalidateOrLoad answers None) — the
  // arrows disable themselves, but a double click or a held key can still
  // land two messages before the view catches up.
  ClickedPlayersPage: (model, { page }) => {
    const totalPages = Math.max(1, Math.ceil(model.playersTotal / PAGE_SIZE));
    const target = Math.min(totalPages, Math.max(1, page));
    return Option.match(AsyncData.revalidateOrLoad(model.players), {
      onNone: () => ({ model }),
      onSome: (players) => ({
        model: modifyFields(model, { players: () => players, playersPage: () => target }),
        commands: [fetchPlayers(target)],
      }),
    });
  },
  ClickedClientPage: (model, { page }) => ({
    model: modifyFields(model, { clientPage: () => page }),
  }),
  SucceededFetchClubs: (model, { entries }) => ({
    model: modifyFields(model, {
      clubs: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'clubs', model.deletedRecordIds),
        }),
    }),
  }),
  FailedFetchClubs: (model, { reason }) => ({
    model: modifyFields(model, { clubs: (data) => AsyncData.settle(data, Result.fail(reason)) }),
  }),
  ClickedRetryClubs: (model) => retrySection(model, 'clubs', [fetchClubs(), fetchHealth()]),
  SucceededFetchNationals: (model, { entries }) => ({
    model: modifyFields(model, {
      nationals: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'nationals', model.deletedRecordIds),
        }),
    }),
  }),
  FailedFetchNationals: (model, { reason }) => ({
    model: modifyFields(model, {
      nationals: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryNationals: (model) =>
    retrySection(model, 'nationals', [fetchNationals(), fetchHealth()]),
  SucceededFetchCompetitions: (model, { entries }) => ({
    model: modifyFields(model, {
      competitions: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'competitions', model.deletedRecordIds),
        }),
    }),
  }),
  FailedFetchCompetitions: (model, { reason }) => ({
    model: modifyFields(model, {
      competitions: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryCompetitions: (model) =>
    retrySection(model, 'competitions', [fetchCompetitions(), fetchHealth()]),
  SucceededFetchEditions: (model, { entries }) => ({
    model: modifyFields(model, {
      editions: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'editions', model.deletedRecordIds),
        }),
    }),
  }),
  FailedFetchEditions: (model, { reason }) => ({
    model: modifyFields(model, {
      editions: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryEditions: (model) =>
    retrySection(model, 'editions', [fetchEditions(), fetchHealth()]),
  SucceededFetchAssociations: (model, { entries }) => ({
    model: modifyFields(model, {
      associations: (data) =>
        SectionData.Success({
          data: mergeLocalEdits(data, entries, 'associations', model.deletedRecordIds),
        }),
    }),
  }),
  FailedFetchAssociations: (model, { reason }) => ({
    model: modifyFields(model, {
      associations: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryAssociations: (model) =>
    retrySection(model, 'associations', [fetchAssociations(), fetchHealth()]),
  SucceededFetchParticipations: (model, { participations }) => ({
    model: modifyFields(model, {
      participations: () => ParticipationsData.Success({ data: participations }),
    }),
  }),
  FailedFetchParticipations: (model, { reason }) => ({
    model: modifyFields(model, {
      participations: (data) => AsyncData.settle(data, Result.fail(reason)),
    }),
  }),
  ClickedRetryParticipations: (model) =>
    Option.match(AsyncData.revalidateOrLoad(model.participations), {
      onNone: () => ({ model }),
      onSome: (next) => ({
        model: modifyFields(model, { participations: () => next }),
        commands: [fetchParticipations(), fetchHealth()],
      }),
    }),
  SucceededFetchHealth: (model) => ({ model: modifyFields(model, { serverHealth: () => 'Ok' }) }),
  FailedFetchHealth: (model) => ({ model: modifyFields(model, { serverHealth: () => 'Down' }) }),
  // Internal anchor clicks navigate within the app; anything else is a
  // real page load.
  ClickedLink: (model, { request }) =>
    UrlRequest.match(request, {
      Internal: ({ url }) => ({ model, commands: [navigate(urlToString(url))] }),
      External: ({ href }) => ({ model, commands: [load(href)] }),
    }),
  // Fires on browser back/forward and after our own Navigate command too:
  // pushUrl reports the new URL here, so this is the one place a route is
  // applied.
  ChangedUrl: (model, { url }) => applyRoute(urlToAppRoute(url))(model),
  CompletedNavigate: (model) => ({ model }),
  CompletedLoad: (model) => ({ model }),
  // The record wasn’t in the currently loaded list, so it was fetched
  // directly by id — insert it into its section and open its drawer.
  SucceededFetchTeamById: (model, { entry }) => {
    // The response is authoritative about the record’s FIELDS and knows
    // nothing about the editor deleting it — and this fetch can still be in
    // flight when they do. Landing it as live would resurrect the record and
    // reopen its drawer, which is the same defect the route guard fixes from
    // the other side.
    if (isLedgerDeleted(model, entry.section, entry.id)) {
      return { model: modifyFields(model, { linkError: () => 'That record was deleted.' }) };
    }
    return Update.combineSteps(model, [
      (stepModel) => ({
        model: evolveSection(stepModel, entry.section, (data) => upsertRecord(data, entry)),
      }),
      ...openDialog(model),
      (stepModel) => ({
        model: modifyFields(stepModel, {
          drawer: () => editRecord(entry),
          chartError: () => Option.none(),
          linkError: () => '',
        }),
      }),
    ]);
  },
  FailedFetchTeamById: (model, { reason }) => ({
    model: modifyFields(model, { linkError: () => reason }),
  }),
});
