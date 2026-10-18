import { grid } from '@skoreova/design/scale.stylex';
import * as stylex from '@stylexjs/stylex';

/**
 * The page's content column: centred, at most the grid's maximum width, gutters included, with the
 * gutter inside on either side.
 */
export const container = stylex.create({
  column: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: grid['max-width'],
    marginInline: 'auto',
    paddingInline: grid.gutter,
  },
});
