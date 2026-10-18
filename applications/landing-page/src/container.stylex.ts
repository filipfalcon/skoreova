import { grid } from '@skoreova/design/scale.stylex';
import * as stylex from '@stylexjs/stylex';

/**
 * The content column's edges, for what reaches past it.
 *
 * `bleed` is the margin that takes a block in the column back out across the gutter to the
 * viewport's edge. `rim` is the distance from the viewport's right edge to the column's content
 * edge, the free space beside the column and then the gutter, for figures anchored to it from a
 * section the viewport's width.
 */
export const column = stylex.defineVars({
  bleed: `calc(-1 * ${grid.gutter})`,
  rim: `calc(max(0px, (100vw - ${grid['max-width']}) / 2) + ${grid.gutter})`,
});
