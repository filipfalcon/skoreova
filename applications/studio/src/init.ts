import { modifyFields } from 'foldkit/struct';
import type { Url } from 'foldkit/url';

import { fetchToday } from './command';
import { ApplicationComposition, initFilterListboxes } from './composition';
import { initialModel } from './initial-model';
import { urlToAppRoute } from './route';

// Boot stores the initial URL's route and fetches today’s date for the date
// filter pickers (see FetchedToday). The visitor starts signed out with nothing
// loaded and the drawer shut, so applying the route opens nothing and fetches
// nothing yet; sign-in re-applies it once the shell is on screen (see
// SubmittedSignIn).
export const init = ApplicationComposition.makeInit((url: Url) => ({
  model: modifyFields(initialModel(), { route: () => urlToAppRoute(url) }),
  steps: initFilterListboxes,
  commands: [fetchToday()],
}));
