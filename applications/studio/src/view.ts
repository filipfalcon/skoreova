// The studio view: dispatches to the sign-in screen or, once signed in, the
// dashboard (the section list and the record drawer). Each view lives in its
// own module under ./page (reached through that directory’s barrel); the
// shared class-string constants live in styles.ts.

import type { Document } from 'foldkit/html';

import { ApplicationComposition } from './composition';
import { SectionList, SignIn } from './page';

export const view = ApplicationComposition.makeView((model, h): Document => ({
  ...(model.session._tag === 'SignedIn' ? SectionList.view(model, h) : SignIn.view(model, h)),
  // American English, the language every string in this app is written in; the runtime writes it after the first render, so what a crawler reads is whatever the served document already carried.
  lang: 'en-US',
}));
