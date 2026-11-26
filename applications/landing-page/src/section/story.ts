import { color } from '@skoreova/design/color.stylex';
import { font } from '@skoreova/design/font.stylex';
import { duration, easing } from '@skoreova/design/motion.stylex';
import { grid, space, type } from '@skoreova/design/scale.stylex';
import * as stylex from '@stylexjs/stylex';
import type { Html } from 'foldkit/html';

import clsx from 'clsx';

import type { ApplicationViewBuilder } from '../composition';
import knightImage from '../assets/knight-mascot.webp';
import { displayArrowExternal, externalArrowIcon } from '../arrow';
import { container } from '../container';
import { column } from '../container.stylex';
import { ctaLink } from '../cta';
import { cta } from '../cta.stylex';
import { focusRing } from '../focus-ring';
import { kicker } from '../kicker';
import { maskedLine } from '../masked-line';
import { revealClass } from '../reveal-class';
import { unstoppableProof, youthPhotos } from '../data';
import type { Model } from '../model';
import { getStyleXAttributesWith } from '../stylex-attributes';

const HOVER = '@media (hover: hover)';
const SM = '@media (min-width: 40rem)';
const MD = '@media (min-width: 48rem)';

// The widest line of the section's two shouts as phones set them, in em, in the brand face with caps tracking: "unstoppable.", 5.8461em, against "Officially" at 4.4068em, "Let’s put" at 3.9237em, "Czechia" at 3.3310em and "on top." at 3.1513em. Rounded up, so the line never overflows.
const STORY_SHOUT_WIDEST_EM = 5.8461;
// From md the climax sets on one line, "Let’s put Czechia on top.", 10.9747em, rounded up.
const STORY_SHOUT_MD_WIDEST_EM = 10.9747;
// By width, the widest line fills the content column.
const SHOUT_BY_WIDTH = `calc(100cqi / ${STORY_SHOUT_WIDEST_EM})`;

// A state change: Material 3's short4 on the standard easing.
const STATE_CHANGE = `${duration.short4} ${easing.standard}`;

// The type floor, step −2, at the scale's leading rule.
const SMALLEST_TYPE = {
  fontSize: type['step--2'],
  lineHeight: `calc(1em + ${space['2xs']})`,
} as const;

const styles = stylex.create({
  // The mascot, from md, anchored to the column's right content edge.
  mascot: {
    right: { default: null, [MD]: column.rim },
  },
  // The photo strip, below md, bleeding across the gutters to the viewport's edges, its photos
  // padded back in to the column's, and snapping there from sm.
  strip: {
    marginInline: { default: column.bleed, [MD]: 0 },
    paddingInline: { default: grid.gutter, [MD]: 0 },
    scrollPaddingLeft: { default: null, [SM]: grid.gutter, [MD]: null },
  },
  // The content column, the container the shouts' size reads.
  column: {
    containerType: 'inline-size',
  },
  // The section's two shouts, one tier: the brand face in capitals at the caps tracking, at the
  // scale's leading rule, the widest line filling the column. From md the climax's one line fits
  // too.
  shout: {
    fontFamily: font['brand-family'],
    fontWeight: font['brand-weight'],
    textTransform: 'uppercase',
    letterSpacing: font['caps-tracking'],
    lineHeight: `calc(1em + ${space['2xs']})`,
    fontSize: {
      default: SHOUT_BY_WIDTH,
      [MD]: `min(${SHOUT_BY_WIDTH}, calc(100cqi / ${STORY_SHOUT_MD_WIDEST_EM}))`,
    },
  },
  // The section on the surface, its text on-surface; every line, value and label inherits it.
  section: {
    backgroundColor: color.surface,
    color: color['on-surface'],
  },
  // A stat's tick, decorative.
  tick: {
    backgroundColor: color['outline-variant'],
  },
  // The supporting text: stat labels and photo captions.
  secondary: {
    color: color['on-surface-variant'],
  },
  // A photo's pyramid level, at the type floor, its sm size unchanged.
  level: {
    fontSize: { default: SMALLEST_TYPE.fontSize, [SM]: 'var(--text-xs)' },
    lineHeight: { default: SMALLEST_TYPE.lineHeight, [SM]: 'var(--text-xs--line-height)' },
  },
  // A stat's source link, as the cookie banner's policy link: on-surface-variant under a hairline
  // underline in primary-container, the label primary-container while hovered or pressed.
  source: {
    ...SMALLEST_TYPE,
    color: {
      default: color['on-surface-variant'],
      ':active': color['primary-container'],
      ':hover': { default: null, [HOVER]: color['primary-container'] },
    },
    textDecorationLine: 'underline',
    textDecorationColor: color['primary-container'],
    textDecorationThickness: cta['outline-width'],
    transition: `color ${STATE_CHANGE}`,
  },
});

export const view = (model: Model, h: ApplicationViewBuilder): Html =>
  h.section(
    // No `overflow-hidden`: it would clip the mascot (she’s anchored to the
    // top edge and floats). Horizontal overflow is already contained globally
    // by `overflow-x: clip` on <body>, so nothing here needs to clip.
    // Slightly deeper bottom padding than top: the youth strip needs room to
    // exhale before the ink-black competitions section slams in.
    [
      h.Id('on-the-rise'),
      ...getStyleXAttributesWith(h, 'relative pt-16 pb-20 md:pt-24 md:pb-32', styles.section),
    ],
    [
      // The armored mascot, md+ only — the original "alive emblem"
      // treatment: a decorative accent anchored to the section’s TOP band
      // (by the headline, not the tall section’s center — centering dragged
      // her legs over the photo strip), sliding in from the right on section
      // entry and idle-floating. Phones show no mascot at all (user call) —
      // their cover below is purely typographic.
      //
      // Two elements so the two animations don’t fight over `transform`: the
      // wrapper carries the position + the reveal, the inner image runs the
      // slow idle float.
      h.div(
        [
          // She’s anchored to the COLUMN’s right rim, not the viewport’s —
          // on wide screens a viewport anchor left a dead band between the
          // copy’s measure and her.
          // 26% — trimmed a touch from the original 28% so all three
          // mascot doodles land on one ~510px cap height at 1280
          // (the scout grew to meet her; sizes unified, user call).
          ...getStyleXAttributesWith(
            h,
            clsx(
              'pointer-events-none absolute z-0 hidden select-none md:top-12 md:block md:w-[26%] md:max-w-[340px]',
              revealClass(model, 'story-mascot'),
            ),
            styles.mascot,
          ),
          h.DataAttribute('reveal', 'right'),
          h.DataAttribute('reveal-key', 'story-mascot'),
          h.Style({ '--reveal-delay': '0.1s' }),
        ],
        [
          h.img([
            h.Src(knightImage),
            h.Width('1100'),
            h.Height('1694'),
            h.Alt('Illustrated footballer in pink armor and cape, resting one boot on a ball'),
            h.Loading('lazy'),
            h.Class('idle-float block w-full'),
          ]),
        ],
      ),
      h.div(
        [...getStyleXAttributesWith(h, 'relative z-10', container.column, styles.column)],
        [
          // The intro block (kicker → UEFA button) is the section’s phone
          // cover: min-height fills the first viewport (100svh minus the
          // 3.5rem header, the section’s 4rem pt-16, and 1.5rem of air), so
          // the copy reads as one screen and the stat counters stay below
          // the fold. The knight gets her own band between the lede and the
          // button (a faded under-the-copy watermark read as noise — with
          // her own stage she can run full color like the desktop emblem),
          // and the button rides the cover’s bottom edge. From `md` up it’s
          // a plain block again.
          h.div(
            [h.Class('flex min-h-[calc(100svh-9rem)] flex-col md:block md:min-h-0')],
            [
              kicker(model, '01', 'On the rise', 'ink', '/#on-the-rise', h),
              // Slightly looser rhythm below md (mt-12/mt-10 vs the md
              // mt-16/mt-12 pattern’s phone halves): the cover has vertical
              // room to give, and the extra air shrinks the dead band under
              // the button.
              h.h2(
                [h.Class('mt-12 md:mt-16')],
                [
                  maskedLine(model, 'story-headline-1', 'Officially', [styles.shout], 0, h),
                  maskedLine(model, 'story-headline-2', 'unstoppable.', [styles.shout], 0.12, h),
                ],
              ),
              // One display sentence instead of paragraphs — the count-up row
              // below carries the detail, the source link carries the receipts.
              // The sentence and its source button reveal as a single unit (the
              // reveal sits on this wrapper, not the children) so the button lands
              // at the same moment as the line it belongs to.
              h.div(
                // flex-1 (phone): the unit stretches to the cover’s bottom —
                // the knight’s band absorbs the leftover space and the button
                // lands on the fold line.
                [
                  h.Class(
                    clsx(
                      'mt-10 flex flex-1 flex-col md:mt-12 md:block',
                      revealClass(model, 'story-lede'),
                    ),
                  ),
                  h.DataAttribute('reveal', 'up'),
                  h.DataAttribute('reveal-key', 'story-lede'),
                ],
                [
                  h.p(
                    // Body face, not `display`: Anton carries headlines, but
                    // a four-line factual sentence in it is real cognitive
                    // load (user call). Same lede idiom as the other body
                    // paragraphs; max-w-2xl keeps the measure readable now
                    // that the glyphs are body-sized.
                    [h.Class('max-w-[34rem] text-lg leading-relaxed md:max-w-[38rem] md:text-xl')],
                    [
                      // "For women and girls" is UEFA’s own Unstoppable-strategy
                      // vocabulary — it also dodges doubling "women’s" in one line.
                      'UEFA to make women’s football Europe’s most played and funded sport for women and girls by 2030.',
                    ],
                  ),
                  // The knight’s phone stage: an in-flow band between the lede
                  // and the button, at her natural height — the cover’s first
                  // screen shows her head and torso and scrolling walks down
                  // her to the button and the stats (the user liked the flow
                  // of that transition). w-4/5 + mx-auto: a notch smaller than
                  // full width and centered, sharing one axis with the
                  // centered button below.
                  h.div(
                    [h.Class('mt-4 md:hidden')],
                    [
                      h.img([
                        h.Src(knightImage),
                        h.Width('1100'),
                        h.Height('1694'),
                        h.Alt(
                          'Illustrated footballer in pink armor and cape, resting one boot on a ball',
                        ),
                        h.Loading('lazy'),
                        // translate-x nudges her OPTICAL axis (head–belt–
                        // legs) onto the center line — the cape hangs off her
                        // right, so a box-centered image reads shifted left.
                        h.Class('mx-auto block h-auto w-4/5 translate-x-[6%]'),
                      ]),
                    ],
                  ),
                  // self-center: centered on the knight’s axis on phones
                  // (only the phone layout is flex; md’s block layout
                  // ignores align-self).
                  h.div(
                    [h.Class('mt-6 self-center')],
                    [
                      ctaLink(
                        h,
                        {
                          href: 'https://uefa.com/development/womens-football/',
                          size: 'small',
                          variant: 'outlined',
                          attributes: [h.Target('_blank'), h.Rel('noopener noreferrer')],
                        },
                        ['UEFA Women’s Football Strategy', externalArrowIcon],
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          // Each stat carries its own short tick instead of one heavy
          // full-width rule — lighter, and the ticks column-align the grid.
          // A plain list, not a <dl>: value-as-term read the pairs backwards
          // (the honors board’s lesson) — spans carry the same formation.
          h.ul(
            [
              // Content-sized columns spread with space-between, NOT three
              // equal tracks: the values differ a lot in width ("€1B" vs
              // "657,291"), and equal tracks left the visual gutters
              // between them wildly uneven.
              h.Class(
                'mt-14 grid gap-10 md:mt-20 md:grid-cols-[auto_auto_auto] md:justify-between',
              ),
            ],
            unstoppableProof.map((stat, index) =>
              h.li(
                [
                  // sm only: centered on the knight/button axis — the single
                  // column reads intentional instead of leaving the right
                  // half empty. Phones stay left (approved), md grids again.
                  h.Class(
                    clsx('sm:text-center md:text-left', revealClass(model, `story-stat-${index}`)),
                  ),
                  h.DataAttribute('reveal', 'up'),
                  h.DataAttribute('reveal-key', `story-stat-${index}`),
                  h.Style({ '--reveal-delay': `${index * 0.15}s` }),
                ],
                [
                  h.div([
                    ...getStyleXAttributesWith(h, 'mb-4 h-1 w-12 sm:mx-auto md:mx-0', styles.tick),
                  ]),
                  // Aria-hidden + sr-only twin: mid-animation the visible
                  // text is a rolling intermediate, not the stat.
                  h.span(
                    [
                      h.Class('display block text-fluid-7xl-8xl'),
                      h.AriaHidden(true),
                      // Values a count-up can’t serve get the slot-machine
                      // scramble instead (motion.ts) — same tempo, so the
                      // three stats still land together.
                      ...(stat.countup === false
                        ? [h.DataAttribute('scramble', '')]
                        : [h.DataAttribute('countup', '')]),
                    ],
                    [stat.value],
                  ),
                  h.span([h.Class('sr-only')], [stat.value]),
                  h.span(
                    [
                      // The width cap is md-only (max-w-64, not 52: the
                      // longest label, "World-record women’s football
                      // crowd", must break at TWO lines there). On phones
                      // the full measure lets the shorter labels sit on ONE
                      // line — the cap broke "…through 2030" for no reason.
                      ...getStyleXAttributesWith(
                        h,
                        'mt-3 block text-xs leading-relaxed tracking-[0.2em] uppercase md:max-w-64 md:text-sm',
                        styles.secondary,
                      ),
                    ],
                    [
                      stat.label,
                      ...(stat.source === undefined
                        ? []
                        : [
                            h.a(
                              [
                                h.Href(stat.source),
                                h.Target('_blank'),
                                h.Rel('noopener noreferrer'),
                                ...getStyleXAttributesWith(
                                  h,
                                  'mt-2 block w-fit tracking-[0.2em] uppercase sm:mx-auto md:mx-0',
                                  focusRing.ring,
                                  styles.source,
                                ),
                              ],
                              ['uefa.com', displayArrowExternal],
                            ),
                          ]),
                    ],
                  ),
                ],
              ),
            ),
          ),
          // The climax stands alone: evidence above, one ambition line, then a display
          // subline (same device as the UEFA sentence) handing straight into
          // the faces that could deliver it.
          h.div(
            [h.Class('mt-16 md:mt-24')],
            [
              maskedLine(
                model,
                'story-climax',
                // Phones stack it in three lines with "Czechia" alone on
                // the middle one — the hero’s own lockup (DISCOVER / HER GAME
                // / IN CZECHIA) replayed; the two-line balance-wrap read as
                // an accident. One line again from md.
                [
                  'Let’s put ',
                  h.br([h.Class('md:hidden')]),
                  'Czechia',
                  h.br([h.Class('md:hidden')]),
                  ' on top.',
                ],
                // The same tier as OFFICIALLY UNSTOPPABLE — the section’s two
                // shouts carry equal weight.
                [styles.shout],
                0,
                h,
              ),
            ],
          ),
          // Body face under the climax line — the same lede idiom as the
          // UEFA sentence (Anton is for headlines; sentences in it are
          // cognitive load, the user’s call there applies here too). Claim
          // first, then the imperative: "it" needs its antecedent before it
          // lands.
          h.p(
            [
              h.Class(
                clsx(
                  'mt-6 max-w-2xl text-lg leading-relaxed md:mt-8 md:text-xl',
                  revealClass(model, 'story-imperative'),
                ),
              ),
              h.DataAttribute('reveal', 'up'),
              h.DataAttribute('reveal-key', 'story-imperative'),
              h.Style({ '--reveal-delay': '0.2s' }),
            ],
            // The imperative gets its own line on phones — two beats, not
            // one sentence that happens to wrap. From sm the measure fits
            // both beats on one line and the forced break read as an
            // accident, so the break is phone-only.
            [
              'This generation is make-or-break.',
              h.br([h.Class('sm:hidden')]),
              ' Don’t sleep on it.',
            ],
          ),
          // Phones: a swipeable scroll-snap strip — one big photo with the
          // next peeking in from the right edge (the peek IS the affordance),
          // bleeding to the viewport edges past the container padding. From
          // `sm` the strip goes two-up (a 72% photo at that width is a wall):
          // two full photos, the third peeking, snapping to the start so the
          // resting frame is a clean pair instead of a centered photo with
          // two half-cut neighbors. From `md` up it’s the three-column grid
          // with the offset middle.
          // overflow-y-hidden is load-bearing: overflow-x auto alone computes
          // overflow-y to auto too, and the reveal transform (translateY)
          // makes the content overflow vertically — without it the strip is
          // vertically pannable on touch.
          h.div(
            [
              ...getStyleXAttributesWith(
                h,
                'no-scrollbar mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden md:mt-10 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible',
                styles.strip,
              ),
              // All three photos cascade in together the first time the
              // strip scrolls into view, and STAY revealed — swiping must
              // never replay the animation (motion.ts keys the reveals off
              // this container instead of the individual items).
              h.DataAttribute('reveal-group', 'once'),
            ],
            youthPhotos.map((photo, index) =>
              h.figure(
                [
                  h.Class(
                    clsx(
                      `w-[72%] shrink-0 snap-center sm:w-[44%] sm:snap-start md:w-auto ${index === 1 ? 'md:mt-14' : ''}`,
                      revealClass(model, `story-youth-${index}`),
                    ),
                  ),
                  h.DataAttribute('reveal', 'up'),
                  h.DataAttribute('reveal-key', `story-youth-${index}`),
                  h.Style({ '--reveal-delay': `${index * 0.12}s` }),
                ],
                [
                  // The zoom clip lives on this inner div now — the figure
                  // itself must not clip, or the caption below would too.
                  // The reveal rides its own middle layer: on the img itself
                  // it hijacked the hover’s transition (reveal delay + a
                  // front-loaded curve = a delayed bump instead of a glide).
                  h.div(
                    [h.Class('overflow-hidden')],
                    [
                      h.div(
                        [
                          h.Class(revealClass(model, `story-youth-photo-${index}`)),
                          h.DataAttribute('reveal', 'zoom'),
                          h.DataAttribute('reveal-key', `story-youth-photo-${index}`),
                          h.Style({ '--reveal-delay': `${index * 0.12 + 0.1}s` }),
                        ],
                        [
                          h.img([
                            h.Src(photo.image),
                            h.Alt(photo.alt),
                            h.Loading('lazy'),
                            h.Class('aspect-square w-full object-cover'),
                          ]),
                        ],
                      ),
                    ],
                  ),
                  h.figcaption(
                    [h.Class('mt-3 text-xs leading-relaxed sm:text-sm')],
                    [
                      // The pyramid level is the label you scan, on-surface;
                      // the sentence is the detail, on-surface-variant.
                      h.span(
                        [
                          ...getStyleXAttributesWith(
                            h,
                            'mb-1 block tracking-[0.2em] uppercase select-none',
                            styles.level,
                          ),
                        ],
                        [photo.level],
                      ),
                      h.span(
                        [...getStyleXAttributesWith(h, 'block', styles.secondary)],
                        [photo.caption],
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
