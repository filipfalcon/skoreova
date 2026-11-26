import { Effect, Option } from 'effect';
import { Story } from 'foldkit';
import { fromString } from 'foldkit/url';

import { ApplicationBlock } from './block';
import { layer } from './layer';
import { Model } from './model';

const homeUrl = Option.getOrThrow(fromString('https://skoreova.example/'));

// The landing page at rest: the Model `init` builds for the home route, the league filter included.
export const landingModel: Model = await Effect.runPromise(
  Story.withBlock(
    { block: ApplicationBlock, layer },
    (application) => application.init(homeUrl).model,
  ),
);

// The full-screen menu overlay open.
export const menuOpenModel = Model.make({ ...landingModel, isMenuOpen: true });
