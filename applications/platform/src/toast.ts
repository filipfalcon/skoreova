import { Toast } from '@foldkit/ui';
import { Schema } from 'effect';

// THE PLATFORM'S TOAST STACK — one bound Toast Block for every passing
// confirmation of an action whose result is not visible on screen. None shows
// one yet: a follow confirms itself in its button and a polite live region.
// The payload is the sentence and nothing else: the entry's tone, place and
// timing are the stack's, so no caller can invent a toast that looks different.

/**
 * What a toast carries: one line of paper text.
 */
export const ToastPayload = Schema.Struct({ text: Schema.String });

/**
 * The bound Toast module — its Model lives in the app Model, its Messages route through its
 * Binding, and its headless view is drawn in the shell.
 */
export const AppToastBlock = Toast.makeBlock(ToastPayload);

/**
 * The stack's DOM id, which is also the prefix of every entry's id.
 */
export const TOAST_ID = 'toasts';

/**
 * How long a toast stays: long enough to read one line, short enough never to need dismissing.
 */
export const TOAST_DURATION = '3 seconds';
