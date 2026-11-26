import { Schema } from 'effect';
import { HttpClient } from 'effect/http';
import { Block } from 'foldkit';
import { Url } from 'foldkit/url';

import { Message } from './message';
import { Model } from './model';

const ApplicationKey = Symbol('Application');

/**
 * The studio application's public contract: its Model and Message, the URL it starts from, the
 * document it renders, and the HTTP client its API fetches run on.
 */
export const ApplicationBlock = Block.make('Application', {
  key: ApplicationKey,
  InitArgs: Schema.Tuple([Url]),
  view: { kind: 'Document' },
  Model,
  Message,
  effects: { services: [HttpClient.HttpClient] },
});
