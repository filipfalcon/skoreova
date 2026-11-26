import { Schema } from 'effect';
import { Block } from 'foldkit';
import { Url } from 'foldkit/url';

import { Message } from './message';
import { Model } from './model';

const ApplicationKey = Symbol('Application');

/**
 * The landing page application's public contract: its Model and Message, the URL it starts from,
 * and the document it renders.
 */
export const ApplicationBlock = Block.make('Application', {
  key: ApplicationKey,
  InitArgs: Schema.Tuple([Url]),
  view: { kind: 'Document' },
  Model,
  Message,
});
