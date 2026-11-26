import type { Html } from 'foldkit/html';

import clsx from 'clsx';

import type { ApplicationViewBuilder } from '../composition';
import { displayArrowExternal } from '../arrow';
import { container } from '../container';
import { getStyleXAttributes } from '../stylex-attributes';
import { kicker } from '../kicker';
import { maskedLine } from '../masked-line';
import { revealClass } from '../reveal-class';
import { socialChannels } from '../data';
import type { Model } from '../model';

export const view = (model: Model, h: ApplicationViewBuilder): Html =>
  h.section(
    [h.Id('follow'), h.Class('bg-ink py-16 text-paper md:py-24')],
    [
      h.div(
        [...getStyleXAttributes(h, container.column)],
        [
          kicker(model, '07', 'Week-in-week-out', 'ink', '/#follow', h),
          h.h2(
            [h.Class('mt-10 md:mt-16')],
            [
              // The full stop wears the brand pink — the same mark the
              // wordmark carries, closing the page the way the header
              // opens it.
              maskedLine(
                model,
                'follow-headline',
                ['Follow the game', h.span([h.Class('text-pink')], ['.'])],
                'text-fluid-5xl-9xl',
                0,
                h,
              ),
            ],
          ),
          h.ul(
            // ONE reveal beat ('replay' group): on a menu-jump landing the
            // third row sits in the observer’s bottom dead zone and never
            // fired on its own (1280×800 first frame ended mid-list) — the
            // group keys every row off the list’s own entry instead.
            [h.Class('mt-14 md:mt-20'), h.DataAttribute('reveal-group', 'replay')],
            socialChannels.map((channel, index) =>
              h.li(
                [
                  // Hairlines only BETWEEN rows — the list opens under the
                  // headline and closes into the section’s edge, and rules
                  // on those outer sides framed air (user call).
                  h.Class(
                    clsx(
                      'border-b border-paper/15 last:border-b-0',
                      revealClass(model, `follow-row-${index}`),
                    ),
                  ),
                  h.DataAttribute('reveal', 'up'),
                  h.DataAttribute('reveal-key', `follow-row-${index}`),
                  h.Style({ '--reveal-delay': `${index * 0.08}s` }),
                ],
                [
                  h.a(
                    [
                      h.Href(channel.href),
                      h.Target('_blank'),
                      h.Rel('noopener noreferrer'),
                      h.Class(
                        'social-row group flex items-baseline justify-between gap-4 px-2 py-5 md:py-7',
                      ),
                    ],
                    [
                      h.span(
                        [
                          h.Class(
                            'display text-fluid-4xl-6xl text-paper transition-colors duration-300 group-hover:text-ink',
                          ),
                        ],
                        [channel.name],
                      ),
                      h.span(
                        [
                          h.Class(
                            'text-sm tracking-[0.2em] text-paper/60 transition-colors duration-300 group-hover:text-ink md:text-base',
                          ),
                        ],
                        [channel.handle, displayArrowExternal],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ],
  );
