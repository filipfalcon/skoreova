import { Option } from 'effect';

import { DrawerState, Model, ParticipationsData, SectionData, Session } from './model';
import { AppRoute } from './route';

/**
 * A fresh signed-out model. Every section starts Idle — nothing is fetched until sign-in, and
 * there’s no mock seed data. The drawer's Dialog and Tabs are initialized by their Bindings, and
 * the filters' pickers by FetchToday.
 */
export const initialModel = (): Omit<Model, 'dialog' | 'tabs'> => ({
  session: Session.Anonymous({ emailInput: '', passwordInput: '' }),
  route: AppRoute.Home(),
  isMenuOpen: false,
  search: '',
  filters: {},
  drawer: DrawerState.Closed(),
  nextLocalId: 1,
  editLog: [],
  chartError: Option.none(),
  players: SectionData.Idle(),
  clubs: SectionData.Idle(),
  nationals: SectionData.Idle(),
  competitions: SectionData.Idle(),
  editions: SectionData.Idle(),
  associations: SectionData.Idle(),
  participations: ParticipationsData.Idle(),
  playersPage: 1,
  playersTotal: 0,
  serverHealth: 'Unknown',
  clientPage: 1,
  deletedRecordIds: [],
  linkError: '',
  pendingLogRecordId: '',
  filterListboxes: {},
  dateFilters: {},
  dateFilterPickers: {},
});
