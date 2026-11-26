import type { UrlRequest } from 'foldkit/navigation';
import type { Url } from 'foldkit/url';

import { Message } from './message';

/**
 * How the runtime turns link clicks and history moves into Messages. Shared by the browser entry
 * and the browser tests that boot the same application.
 */
export const routing = {
  onUrlRequest: (request: UrlRequest): Message => Message.ClickedLink({ request }),
  onUrlChange: (url: Url): Message => Message.ChangedUrl({ url }),
};
