// Every studio Command: the chart sync and the per-section API fetches. The
// chart's Mount lives in mount.ts.

import { Clock, Effect, Option, Schema } from 'effect';
import type { HttpClient } from 'effect/http';
import { Calendar } from 'foldkit';
import { load as loadUrl, pushUrl } from 'foldkit/navigation';

import { getDecoded } from './api';
import { HealthResponse, healthUrl } from './healthApi';
import { AssociationsResponse, associationToRow, associationsUrl } from './associationsApi';
import { getChart } from './chartHost';
import { CompetitionsResponse, competitionToRow, competitionsUrl } from './competitionsApi';
import { makePointsOption, makeStatsOption } from './echarts';
import { EditionsResponse, editionToRow, editionsUrl } from './editionsApi';
import { ParticipationsResponse, participationsUrl } from './participationsApi';
import { PlayersPage, playerToRow, playersUrl } from './playersApi';
import { TeamResponse, TeamsResponse, teamByIdUrl, teamToRow, teamsUrl } from './teamsApi';
import { ApplicationBlock } from './block';
import { type Entry } from './model';
import { Message } from './message';

export const CHART_HOST_ID = 'studio-record-chart';
export const POINTS_CHART_HOST_ID = 'studio-record-points-chart';

// Pushes the given stats into an already-mounted chart instance.
export const SyncChart = ApplicationBlock.makeCommand('SyncChart', {
  args: {
    hostId: Schema.String,
    title: Schema.String,
    categories: Schema.Array(Schema.String),
    values: Schema.Array(Schema.Number),
  },
  messages: [Message.SucceededSyncChart, Message.FailedSyncChart],
  handler: function* () {
    return (args) =>
      Effect.sync(() => {
        const maybeChart = getChart(args.hostId);
        if (Option.isNone(maybeChart)) {
          return Message.FailedSyncChart({ reason: `No live chart for hostId ${args.hostId}.` });
        }
        try {
          maybeChart.value.setOption(makeStatsOption(args), true);
          return Message.SucceededSyncChart();
        } catch (error) {
          return Message.FailedSyncChart({
            reason: error instanceof Error ? error.message : `${error}`,
          });
        }
      });
  },
});

// Same shape as SyncChart but for the points-over-time line chart, shown
// only for team records (Clubs/Nationals) — see POINTS_CHART_HOST_ID.
export const SyncPointsChart = ApplicationBlock.makeCommand('SyncPointsChart', {
  args: {
    hostId: Schema.String,
    title: Schema.String,
    weeks: Schema.Array(Schema.String),
    points: Schema.Array(Schema.Number),
  },
  messages: [Message.SucceededSyncChart, Message.FailedSyncChart],
  handler: function* () {
    return (args) =>
      Effect.sync(() => {
        const maybeChart = getChart(args.hostId);
        if (Option.isNone(maybeChart)) {
          return Message.FailedSyncChart({ reason: `No live chart for hostId ${args.hostId}.` });
        }
        try {
          maybeChart.value.setOption(makePointsOption(args), true);
          return Message.SucceededSyncChart();
        } catch (error) {
          return Message.FailedSyncChart({
            reason: error instanceof Error ? error.message : `${error}`,
          });
        }
      });
  },
});

// Fetches one page of the real player roster and maps it into `Entry` rows.
// Every other section (see below) fetches everything at once — theirs
// aren’t paginated.
export const FetchPlayers = ApplicationBlock.makeCommand('FetchPlayers', {
  args: { page: Schema.Number },
  messages: [Message.SucceededFetchPlayers, Message.FailedFetchPlayers],
  handler: function* () {
    return (args) =>
      getDecoded(playersUrl(args.page), PlayersPage).pipe(
        Effect.map((page) =>
          Message.SucceededFetchPlayers({
            entries: page.items.map((player) => ({
              section: 'players' as const,
              id: player.id,
              isDeleted: false,
              parentId: '',
              values: playerToRow(player),
            })),
            total: page.total,
          }),
        ),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchPlayers({ reason: error.message })),
        ),
      );
  },
});

// Fetches teams filtered by kind and maps them into `Entry` rows for the
// given section. Clubs and Nationals both use this — same backend shape,
// different `kind` query param. Only the fetch/parse/map is shared; each
// Command below wraps the result in its own success/failure message so the
// types line up with what each Command declares.
const fetchTeamEntries = (
  kind: 'CLUB' | 'NATIONAL',
  section: 'clubs' | 'nationals',
): Effect.Effect<ReadonlyArray<Entry>, Error, HttpClient.HttpClient> =>
  getDecoded(teamsUrl(kind), TeamsResponse).pipe(
    Effect.map((teams) =>
      teams.map((team) => ({
        section,
        id: team.id,
        isDeleted: false,
        parentId: '',
        values: teamToRow(team),
      })),
    ),
  );

export const FetchClubs = ApplicationBlock.makeCommand('FetchClubs', {
  messages: [Message.SucceededFetchClubs, Message.FailedFetchClubs],
  handler: function* () {
    return () =>
      fetchTeamEntries('CLUB', 'clubs').pipe(
        Effect.map((entries) => Message.SucceededFetchClubs({ entries })),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchClubs({ reason: error.message })),
        ),
      );
  },
});

export const FetchNationals = ApplicationBlock.makeCommand('FetchNationals', {
  messages: [Message.SucceededFetchNationals, Message.FailedFetchNationals],
  handler: function* () {
    return () =>
      fetchTeamEntries('NATIONAL', 'nationals').pipe(
        Effect.map((entries) => Message.SucceededFetchNationals({ entries })),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchNationals({ reason: error.message })),
        ),
      );
  },
});

// Fetches every competition in one request (this endpoint isn’t paginated).
export const FetchCompetitions = ApplicationBlock.makeCommand('FetchCompetitions', {
  messages: [Message.SucceededFetchCompetitions, Message.FailedFetchCompetitions],
  handler: function* () {
    return () =>
      getDecoded(competitionsUrl(), CompetitionsResponse).pipe(
        Effect.map((competitions) =>
          Message.SucceededFetchCompetitions({
            entries: competitions.map((competition) => ({
              section: 'competitions' as const,
              id: competition.id,
              isDeleted: false,
              parentId: '',
              values: competitionToRow(competition),
            })),
          }),
        ),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchCompetitions({ reason: error.message })),
        ),
      );
  },
});

// Fetches every edition across all competitions in one request (this
// endpoint isn’t paginated). An edition’s Competition cell carries the bare
// competitionId; the view resolves it to a name (see resolveDerivedCells), so
// this maps to Entry rows exactly like every other section.
export const FetchEditions = ApplicationBlock.makeCommand('FetchEditions', {
  messages: [Message.SucceededFetchEditions, Message.FailedFetchEditions],
  handler: function* () {
    return () =>
      getDecoded(editionsUrl(), EditionsResponse).pipe(
        Effect.map((editions) =>
          Message.SucceededFetchEditions({
            entries: editions.map((edition) => ({
              section: 'editions' as const,
              id: edition.id,
              isDeleted: false,
              parentId: edition.competitionId,
              values: editionToRow(edition),
            })),
          }),
        ),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchEditions({ reason: error.message })),
        ),
      );
  },
});

// Fetches every team/edition pairing in one request (this endpoint isn’t
// paginated) — used only to resolve an edition’s participating teams.
export const FetchParticipations = ApplicationBlock.makeCommand('FetchParticipations', {
  messages: [Message.SucceededFetchParticipations, Message.FailedFetchParticipations],
  handler: function* () {
    return () =>
      getDecoded(participationsUrl(), ParticipationsResponse).pipe(
        Effect.map((participations) => Message.SucceededFetchParticipations({ participations })),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchParticipations({ reason: error.message })),
        ),
      );
  },
});

// Fetches every association in one request (this endpoint isn’t paginated).
export const FetchAssociations = ApplicationBlock.makeCommand('FetchAssociations', {
  messages: [Message.SucceededFetchAssociations, Message.FailedFetchAssociations],
  handler: function* () {
    return () =>
      getDecoded(associationsUrl(), AssociationsResponse).pipe(
        Effect.map((associations) =>
          Message.SucceededFetchAssociations({
            entries: associations.map((association) => ({
              section: 'associations' as const,
              id: association.id,
              isDeleted: false,
              parentId: '',
              values: associationToRow(association),
            })),
          }),
        ),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchAssociations({ reason: error.message })),
        ),
      );
  },
});

// Whether the backend is up at all — drives the diode on every API-backed
// section’s Refresh button (see serverHealth on the Model).
export const FetchHealth = ApplicationBlock.makeCommand('FetchHealth', {
  messages: [Message.SucceededFetchHealth, Message.FailedFetchHealth],
  handler: function* () {
    return () =>
      getDecoded(healthUrl(), HealthResponse).pipe(
        Effect.map(() => Message.SucceededFetchHealth()),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchHealth({ reason: error.message })),
        ),
      );
  },
});

// Reads the current calendar date (through Effect’s Clock, like StampSave) at
// boot — the date filter DatePickers open their calendar grid onto it.
export const FetchToday = ApplicationBlock.makeCommand('FetchToday', {
  messages: [Message.FetchedToday],
  handler: function* () {
    return () => Calendar.today.local.pipe(Effect.map((today) => Message.FetchedToday({ today })));
  },
});

// Reads the wall clock (through Effect’s Clock, so it’s swappable in tests) and
// hands the formatted timestamp back as Message.SavedRecordAt — the record commit needs
// a timestamp for its edit log, and this keeps `new Date()` out of `update`.
export const StampSave = ApplicationBlock.makeCommand('StampSave', {
  messages: [Message.SavedRecordAt],
  handler: function* () {
    return () =>
      Clock.currentTimeMillis.pipe(
        Effect.map((millis) =>
          Message.SavedRecordAt({ at: new Date(millis).toLocaleString('en-US') }),
        ),
      );
  },
});

// The delete’s own clock read. One Command per intent rather than one shared
// stamp the handler has to disambiguate from the drawer’s state.
export const StampDelete = ApplicationBlock.makeCommand('StampDelete', {
  messages: [Message.DeletedRecordAt],
  handler: function* () {
    return () =>
      Clock.currentTimeMillis.pipe(
        Effect.map((millis) =>
          Message.DeletedRecordAt({ at: new Date(millis).toLocaleString('en-US') }),
        ),
      );
  },
});

// ROUTING
//
// Navigate/Load are the two effects any URL change eventually goes through:
// Navigate updates the address bar for in-app moves (record opened/closed,
// section switched), Load is a real page navigation for external links.

export const Navigate = ApplicationBlock.makeCommand('Navigate', {
  args: { url: Schema.String },
  messages: [Message.CompletedNavigate],
  handler: function* () {
    return ({ url }) => pushUrl(url).pipe(Effect.as(Message.CompletedNavigate()));
  },
});

export const Load = ApplicationBlock.makeCommand('Load', {
  args: { href: Schema.String },
  messages: [Message.CompletedLoad],
  handler: function* () {
    return ({ href }) => loadUrl(href).pipe(Effect.as(Message.CompletedLoad()));
  },
});

// Resolves a single team by id (GET /teams/{id}) when a shared record link
// points at a team that isn’t already in the loaded list.
export const FetchTeamById = ApplicationBlock.makeCommand('FetchTeamById', {
  args: { section: Schema.Literals(['clubs', 'nationals']), id: Schema.String },
  messages: [Message.SucceededFetchTeamById, Message.FailedFetchTeamById],
  handler: function* () {
    return (args) =>
      getDecoded(teamByIdUrl(args.id), Schema.NullOr(TeamResponse)).pipe(
        Effect.map((team) =>
          team === null
            ? Message.FailedFetchTeamById({ reason: 'This team no longer exists.' })
            : Message.SucceededFetchTeamById({
                entry: {
                  section: args.section,
                  id: team.id,
                  isDeleted: false,
                  parentId: '',
                  values: teamToRow(team),
                },
              }),
        ),
        Effect.catch((error) =>
          Effect.succeed(Message.FailedFetchTeamById({ reason: error.message })),
        ),
      );
  },
});

// CALL-SITE FACTORIES
//
// Verb-named wrappers over the PascalCase definitions above — `update`
// dispatches intent (`fetchPlayers(page)`), while the definitions keep
// their PascalCase identities for Story matchers
// (`Story.Command.resolve(FetchPlayers, …)`).

export const navigate = (url: string) => Navigate({ url });

export const load = (href: string) => Load({ href });

export const fetchPlayers = (page: number) => FetchPlayers({ page });

export const fetchClubs = () => FetchClubs();

export const fetchNationals = () => FetchNationals();

export const fetchCompetitions = () => FetchCompetitions();

export const fetchEditions = () => FetchEditions();

export const fetchParticipations = () => FetchParticipations();

export const fetchAssociations = () => FetchAssociations();

export const fetchHealth = () => FetchHealth();

export const fetchTeamById = (section: 'clubs' | 'nationals', id: string) =>
  FetchTeamById({ section, id });

export const fetchToday = () => FetchToday();

export const stampSave = () => StampSave();

export const stampDelete = () => StampDelete();

export const syncChart = (
  args: Readonly<{
    hostId: string;
    title: string;
    categories: ReadonlyArray<string>;
    values: ReadonlyArray<number>;
  }>,
) => SyncChart(args);

export const syncPointsChart = (
  args: Readonly<{
    hostId: string;
    title: string;
    weeks: ReadonlyArray<string>;
    points: ReadonlyArray<number>;
  }>,
) => SyncPointsChart(args);
