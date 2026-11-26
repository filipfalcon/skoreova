import { Option, Effect } from 'effect';
import { RadioGroup } from '@foldkit/ui';
import { Scene } from 'foldkit';
import { fromString } from 'foldkit/url';
import { describe, test } from 'vite-plus/test';

import { ApplicationBlock } from './block';
import { layer } from './layer';

import {
  clubProfileModel,
  clubsModel,
  competitionFirstRoundModel,
  feedHeadlessModel,
  feedLabelledModel,
  feedRefusedModel,
  herGameModel,
  signedInModel,
  welcomeModel,
  widgetCatalogModel,
} from './model.fixtures';
import { CompetitionRadioGroupBlock } from './radio-groups';
import { RevealJumpChip, WritePins } from './command';
import { ObserveHeaderHeight, ObserveSectionRail, ObserveTrendingScroll } from './mount';
import { subscriptions } from './subscription';
import { Message } from './message';
import { clubArchive, clubs, scorersFor, standingsFor } from './data';
import { AppRoute, urlToAppRoute } from './route';
import { STANDINGS_WINDOW_RADIUS, zoneFor } from './standings';

// A parsed Url from a path, the way the runtime hands one to ChangedUrl.
const url = (path: string) => Option.getOrThrow(fromString(`https://skoreova.example${path}`));

// The club every profile scene opens on.
const sparta = clubs.find((club) => club.slug === 'sparta-praha')!;

// Every scene renders the shell, whose header keeps `--header-height` current
// through a Mount; Scene requires it acknowledged.
const acknowledgeShell = [
  Scene.Mount.resolve(ObserveHeaderHeight, Message.CompletedObserveHeaderHeight()),
];

// Every '/' scene renders the trending track, whose scroll observer is a
// Mount; Scene requires each rendered Mount acknowledged. Index 0 mirrors the
// boot Model — the observer's real measuring needs a browser and never runs
// here.
const acknowledgeMounts = [
  ...acknowledgeShell,
  Scene.Mount.resolve(ObserveTrendingScroll, Message.ScrolledTrending({ index: 0 })),
];

// Every club profile scene renders the jump row, whose section rail is measured by a Mount; Scene requires it acknowledged.
const acknowledgeProfile = [
  ...acknowledgeShell,
  Scene.Mount.resolve(ObserveSectionRail, Message.CompletedObserveSectionRail()),
];

describe('view', async () => {
  test('the Her Game front page renders inside the platform shell', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(herGameModel),
        ...acknowledgeMounts,
        // The nav's own short label for the competitions section appears nowhere
        // else in the document, and the footer note is on every screen — between
        // them, stable proof the shell mounted around the screen.
        Scene.expect(Scene.text('Leagues')).toExist(),
        // The nav marks this page, and nothing else claims to be it.
        Scene.expect(Scene.role('link', { name: /^Her Game/, current: 'page' })).toExist(),
        Scene.expectAll(Scene.all.role('link', { current: 'page' })).toHaveCount(1),
        Scene.expect(
          Scene.text('Beta — all data is placeholder while the platform wires up.'),
        ).toExist(),
      ),
    );
  });

  test('all five navigation destinations have icons, including the root Her Game tab', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.expectAll(Scene.all.selector('header a svg path[d]:not([d=""])')).toHaveCount(5),
      ),
    );
  });

  test('the root is the landing until the visitor signs in', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(welcomeModel),
        ...acknowledgeMounts,
        // The tape, the trending board and the feed are the landing, and what
        // sits behind the sign-in must not leak onto it. The feed carries the
        // week's fixtures, so the pulse's own chip stays off this page.
        Scene.expect(Scene.text('Slavia Praha')).toExist(),
        Scene.expect(Scene.text('Trending')).toExist(),
        Scene.expect(Scene.text('Feed')).toExist(),
        Scene.expect(Scene.text('This week')).not.toExist(),
        Scene.expect(Scene.text('Goals')).not.toExist(),
        // A pin sends a tile to Her Game, which the reader has no way to reach
        // from here — so the landing's tiles carry no pin control.
        Scene.expect(
          Scene.role('button', { name: 'Pin Sierra Pennock to Her Game' }),
        ).not.toExist(),
      ),
    );
  });

  test('signing in turns the same route into Her Game', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(signedInModel),
        ...acknowledgeMounts,
        // The stat boards are the half of the page that an account buys.
        Scene.expect(Scene.text('Goals')).toExist(),
        // The same tiles, but pinnable now that there is somewhere to pin them.
        Scene.expect(
          Scene.role('button', { name: 'Pin Sierra Pennock to Her Game', pressed: false }),
        ).toExist(),
        Scene.click(Scene.role('button', { name: 'Pin Sierra Pennock to Her Game' })),
        Scene.Command.resolve(WritePins, Message.CompletedWritePins()),
        Scene.expect(
          Scene.role('button', { name: 'Pin Sierra Pennock to Her Game', pressed: true }),
        ).toExist(),
      ),
    );
  });

  // The catalog is the platform's answer to "what else could be here", so what
  // it must show is EVERY widget, always addable — a feed can carry the same
  // one as many times as the reader wants it.
  test('the catalog offers every widget, whatever the feed already carries', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(widgetCatalogModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('button', { name: 'Add Label to your feed' })).toExist(),
        Scene.expect(Scene.role('button', { name: 'Add Featured matches to your feed' })).toExist(),
      ),
    );
  });

  // The invitation is a disclosure over the catalog: pressing it opens the
  // list beneath, and while open the button names that list as what it controls.
  test('the widget invitation opens the catalog it controls', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(welcomeModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('button', { name: 'Add a widget', expanded: false })).toExist(),
        Scene.expect(Scene.selector('#widget-catalog-panel')).not.toExist(),
        Scene.click(Scene.role('button', { name: 'Add a widget' })),
        Scene.expect(Scene.role('button', { name: 'Add a widget', expanded: true })).toHaveAttr(
          'aria-controls',
          'widget-catalog-panel',
        ),
        Scene.expect(Scene.selector('ul#widget-catalog-panel')).toExist(),
      ),
    );
  });

  test('a pick that would overfill a signed-out feed is refused out loud', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(feedRefusedModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('alert')).toExist(),
        Scene.expect(
          Scene.text(
            'Three widgets and three headings is the most a feed carries without an account.',
          ),
        ).toExist(),
      ),
    );
  });

  // Every block arrives carrying a heading, so the default feed's own board is
  // headed too — which is what the reader sees before touching anything.
  test('the default feed heads its three boards without being asked', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(welcomeModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('heading', { name: 'Featured matches' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Top scorers' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Attendance' })).toExist(),
      ),
    );
  });

  test('two blocks of one kind read as two headings', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(feedLabelledModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('heading', { name: 'My clubs' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Featured matches' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Cup week' })).toExist(),
      ),
    );
  });

  // A heading REMOVED and a heading left BLANK look alike in a model that
  // cannot tell them apart. This is the scene that proves they are not: the
  // blank one still holds its line, the removed one draws nothing.
  test('a blank heading holds its line, a removed one does not', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(feedHeadlessModel),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('heading', { name: 'Untitled label' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Featured matches' })).not.toExist(),
      ),
    );
  });

  test('managing the feed gives every block its own field and controls', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...feedLabelledModel, isFeedEditing: true }),
        ...acknowledgeMounts,
        Scene.expect(Scene.role('heading', { name: 'My clubs' })).not.toExist(),
        Scene.expectAll(Scene.all.role('textbox')).toHaveCount(5),
        // Two blocks of one kind must not answer to one name. A control named
        // after the KIND would give both featured-matches blocks the same one,
        // which is the defect a feed of singletons could never have had.
        Scene.expect(Scene.role('textbox', { name: 'Featured matches' })).toHaveValue(
          'Featured matches',
        ),
        Scene.expect(Scene.role('textbox', { name: 'Cup week' })).toHaveValue('Cup week'),
        Scene.expect(Scene.role('button', { name: 'Unpin Cup week from the feed' })).toExist(),
        Scene.expect(Scene.role('button', { name: 'Remove the Cup week heading' })).toExist(),
        // A standalone heading IS its block, so it is offered no way to shed the
        // heading — only the block's own way out.
        Scene.expect(Scene.role('button', { name: 'Unpin My clubs from the feed' })).toExist(),
        Scene.expect(Scene.role('button', { name: 'Remove the My clubs heading' })).not.toExist(),
      ),
    );
  });

  test('a block with no heading is offered one back', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...feedHeadlessModel, isFeedEditing: true }),
        ...acknowledgeMounts,
        Scene.expect(
          Scene.role('button', { name: 'Give the Featured matches a heading' }),
        ).toExist(),
      ),
    );
  });

  // The round pager’s end-stops are the app’s one blocked control, and the
  // blocked half is what has broken elsewhere in this repo — a state announced
  // through an attribute the markup never carried, or styled through a selector
  // that never matched. On matchday 1 "Previous round" must be announced as
  // disabled while its live twin beside it is not. The blocked LOOK is the
  // StyleX style the view picks from the same flag; StyleX class names are
  // hashed, so the testable contract is the disabled state assistive tech is
  // given.
  test('a blocked round arrow announces itself, its live twin does not', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(competitionFirstRoundModel),
        ...acknowledgeShell,
        Scene.expect(Scene.role('button', { name: 'Previous round', disabled: true })).toExist(),
        Scene.expect(Scene.role('button', { name: 'Next round', disabled: false })).toExist(),
      ),
    );
  });

  // The club profile is the largest view in the app and the only screen no
  // other scene reaches — this render walks its every section (hero artwork,
  // honors, commentary, matches, standings, Europe, cup run, scorers,
  // history, follow) so a broken subtree fails here rather than on screen.
  test('the richest club profile renders end to end', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('heading', { name: 'Sparta Praha' })).toExist(),
        Scene.expect(Scene.role('button', { name: 'Follow Sparta' })).toExist(),
        Scene.expect(Scene.text('Top scorers')).toExist(),
        // The jump row and the fixtures list — the two blocks the profile grew
        // when its sections learned to fold.
        Scene.expect(Scene.role('navigation', { name: 'On this page' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Matches' })).toExist(),
        Scene.expect(Scene.role('link', { name: 'All fixtures' })).toExist(),
        // The next match as one link that reads it whole, the last result as
        // another from the club's side, and the form guide under it.
        Scene.expect(
          Scene.role('link', {
            name: 'Next match: Sparta vs Slovácko, Saturday 8 November, 14:00, First League round 13, at Letná',
          }),
        ).toExist(),
        Scene.expect(
          Scene.role('link', {
            name: 'Last result: lost 2–4 at Baník, First League round 12, 1 November',
          }),
        ).toExist(),
        Scene.expect(Scene.role('list', { name: /^Last five: .+, newest last$/ })).toExist(),
      ),
    );
  });

  // The identity line names the club as the page heading, with the way back as an icon link named in words.
  test('the identity line carries the page heading and a named way back', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('heading', { name: 'Sparta Praha' })).toExist(),
        Scene.expect(Scene.role('link', { name: 'All clubs' })).toExist(),
      ),
    );
    // A name over the one-line budget yields to the club's headline form.
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({
          ...clubProfileModel,
          route: AppRoute.Club({ slug: 'dynamo-ceske-budejovice' }),
        }),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('heading', { name: 'Dynamo' })).toExist(),
      ),
    );
  });

  // The achievements are a static list in prestige order, read out in full sentences — none of them a control, nothing announcing itself as live.
  test('the achievements row lists the most prestigious achievements as plain text', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.inside(
          Scene.role('list', { name: 'Achievements' }),
          Scene.expect(Scene.text('22 league titles')).toExist(),
          Scene.expect(Scene.text('9 domestic doubles')).toExist(),
          Scene.expect(Scene.text('11 cup wins')).toExist(),
          // Three stamps at most: the fourth honour, the Champions League seasons, is dropped whatever
          // its count.
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(3),
          Scene.expect(Scene.text(/Champions League/)).not.toExist(),
          Scene.expect(Scene.role('button')).not.toExist(),
          Scene.expect(Scene.selector('[aria-live]')).not.toExist(),
        ),
      ),
    );
    // A club with a single achievement shows it, and nothing stands in for the rest.
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...clubProfileModel, route: AppRoute.Club({ slug: 'teplice' }) }),
        ...acknowledgeProfile,
        Scene.inside(
          Scene.role('list', { name: 'Achievements' }),
          Scene.expect(Scene.text('1 promotion')).toExist(),
        ),
        // The league-and-season stamp that once stood in for missing honours stays gone, in any season.
        Scene.expect(Scene.text(/^Second League · \d{4}\/\d{2}$/)).not.toExist(),
      ),
    );
  });

  // The commentary is a quote with its attribution, shown whole: the
  // statement's every word is in the document, and no control folds it.
  test('the commentary is a whole blockquote signed by its caption', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        // The caption names the figure, so finding it by that name is the signature check.
        Scene.inside(
          Scene.role('figure', { name: /Commentary/ }),
          Scene.expect(Scene.role('blockquote')).toHaveText(
            'Our most successful club: reigning champions, Europa Cup semifinalists, then domestic double winners.',
          ),
          Scene.expectAll(Scene.all.role('button')).toHaveCount(0),
          Scene.expectAll(Scene.all.selector('[aria-expanded]')).toHaveCount(0),
        ),
        Scene.expect(Scene.role('button', { name: 'Read more' })).not.toExist(),
        Scene.expect(Scene.role('button', { name: 'Read less' })).not.toExist(),
      ),
    );
  });

  // The competitions share one section: the league table by default, the cup
  // run once its chip is picked, each with its own way out.
  test('the competitions section switches its body on the chip row', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.inside(
          Scene.role('region', { name: 'Competitions' }),
          Scene.expect(Scene.role('radio', { name: 'League' })).toExist(),
          Scene.expect(Scene.role('link', { name: 'Full table' })).toExist(),
          Scene.expect(Scene.text('Round of 16')).not.toExist(),
          Scene.click(Scene.role('radio', { name: 'Cup' })),
          // Picking an option moves focus to it, a Command the group issues through its Binding.
          Scene.Command.resolve(
            RadioGroup.test.FocusOption,
            CompetitionRadioGroupBlock.Message.CompletedFocusOption(),
          ),
          Scene.expect(Scene.text('Round of 16')).toExist(),
          Scene.expect(Scene.role('link', { name: 'Full draw' })).toExist(),
          Scene.expect(Scene.role('button', { name: /Show all/ })).not.toExist(),
        ),
      ),
    );
  });

  // The Follow block ends in the club's own links when the record has them, and at the button when it does not.
  test('the follow block carries the club links only where the record has them', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('link', { name: 'sparta.cz' })).toHaveAttr('target', '_blank'),
        Scene.expect(Scene.role('link', { name: 'Instagram — Sparta Praha' })).toHaveAttr(
          'rel',
          'noopener',
        ),
        Scene.expect(Scene.role('link', { name: 'YouTube — Sparta Praha' })).not.toExist(),
      ),
    );
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...clubProfileModel, route: AppRoute.Club({ slug: 'teplice' }) }),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('link', { name: /Instagram/ })).not.toExist(),
      ),
    );
  });

  // Follow is a toggle: one name in both states, with aria-pressed carrying
  // which state it is in.
  test('following a club presses the Follow button without renaming it', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.expect(Scene.role('button', { name: 'Follow Sparta', pressed: false })).toExist(),
        Scene.click(Scene.role('button', { name: 'Follow Sparta' })),
        Scene.expect(Scene.role('button', { name: 'Follow Sparta', pressed: true })).toExist(),
      ),
    );
  });

  // Scorers and history fold like the standings: a podium and the headline
  // counts first, the whole list on the heading control.
  test('top scorers and history open on their heading controls', async () => {
    const scorers = scorersFor(sparta, 'All').length;
    const seasons = clubArchive(sparta).length;
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.inside(
          Scene.role('region', { name: 'Top scorers' }),
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(3),
          // The control names the list it grows, and that list is the one drawn.
          Scene.expect(Scene.role('button', { name: `All ${scorers} scorers` })).toHaveAttr(
            'aria-controls',
            'top-scorers-list',
          ),
          Scene.expect(Scene.selector('ol#top-scorers-list')).toExist(),
          Scene.click(Scene.role('button', { name: `All ${scorers} scorers` })),
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(scorers),
          // Open, the control keeps its name and reports the state instead.
          Scene.expect(
            Scene.role('button', { name: `All ${scorers} scorers`, expanded: true }),
          ).toExist(),
        ),
        Scene.inside(
          Scene.role('region', { name: 'History' }),
          // Folded, the latest three seasons show under the counts.
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(3),
          Scene.expect(Scene.role('button', { name: `All ${seasons} seasons` })).toHaveAttr(
            'aria-controls',
            'history-list',
          ),
          Scene.expect(Scene.selector('ol#history-list')).toExist(),
          Scene.click(Scene.role('button', { name: `All ${seasons} seasons` })),
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(seasons),
          // Open, the control keeps its name and reports the state instead.
          Scene.expect(
            Scene.role('button', { name: `All ${seasons} seasons`, expanded: true }),
          ).toExist(),
        ),
      ),
    );
  });

  // The jump row follows the reader: the chip of the section in view is marked current, and only
  // that one. The scroll spy is a Subscription, so the scene feeds its Message directly.
  test('the jump row marks the section in view', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        // Nothing is marked before the reader scrolls into a section.
        Scene.expectAll(Scene.all.role('link', { current: true })).toHaveCount(0),
        Scene.Subscription.emit(
          subscriptions.clubScrollSpy,
          Message.ScrolledClubPage({ anchor: 'history' }),
        ),
        Scene.Command.resolve(RevealJumpChip, Message.CompletedRevealJumpChip()),
        Scene.expect(Scene.role('link', { name: 'History', current: true })).toExist(),
        Scene.expectAll(Scene.all.role('link', { current: true })).toHaveCount(1),
      ),
    );
  });

  // The standings show a window around the club and nothing opens in place: the whole table is one link away on the competition page.
  test('the club standings show a window and link out to the table', async () => {
    const size = standingsFor('First League').length;
    // The section's list items are the rows drawn plus the legend, which
    // describes the whole competition and so does not shrink with the window.
    const legend = new Set(
      Array.from({ length: size }, (_, index) => zoneFor('First League', index + 1, size)).flatMap(
        (zone) => (Option.isSome(zone) ? [zone.value.label] : []),
      ),
    ).size;
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubProfileModel),
        ...acknowledgeProfile,
        Scene.inside(
          Scene.role('region', { name: 'Competitions' }),
          Scene.expectAll(Scene.all.role('listitem')).toHaveCount(
            STANDINGS_WINDOW_RADIUS * 2 + 1 + legend,
          ),
          Scene.expect(Scene.role('button', { name: /Show all/ })).not.toExist(),
          Scene.expect(Scene.role('link', { name: 'Full table' })).toExist(),
        ),
      ),
    );
  });

  // The matches screen narrows to one club's season when the route names it, and offers the way back.
  test('the matches screen narrows to a club and offers all clubs back', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...welcomeModel, route: urlToAppRoute(url('/matches')) }),
        ...acknowledgeShell,
        Scene.expect(Scene.role('heading', { name: 'First League' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Second League' })).toExist(),
        Scene.expect(Scene.role('link', { name: 'All clubs' })).not.toExist(),
      ),
    );
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given({ ...welcomeModel, route: AppRoute.Matches({ club: 'sparta-praha' }) }),
        ...acknowledgeShell,
        Scene.expect(
          Scene.text('Sparta Praha, round by round — refreshed after every matchday.'),
        ).toExist(),
        Scene.expect(Scene.role('heading', { name: 'First League' })).toExist(),
        Scene.expect(Scene.role('heading', { name: 'Second League' })).not.toExist(),
        Scene.expect(Scene.role('link', { name: 'All clubs' })).toExist(),
      ),
    );
  });

  test('the clubs directory renders its search field', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubsModel),
        ...acknowledgeShell,
        Scene.expect(Scene.label('Search clubs')).toExist(),
      ),
    );
  });

  // The one INTERACTION scene: everything above renders a fixed model, which
  // proves the view but not the loop. Typing goes through UpdatedClubQuery and
  // back out as a re-rendered grid, so this covers input → update → view.
  test('typing in the search box filters the grid down to the match', async () => {
    await Effect.runPromise(
      Scene.scene(
        { block: ApplicationBlock, layer },
        Scene.given(clubsModel),
        ...acknowledgeShell,
        // Each card carries its crest, so the alt text is the grid’s identity.
        Scene.expect(Scene.altText('Sparta Praha crest')).toExist(),
        Scene.type(Scene.label('Search clubs'), 'slovacko'),
        // Diacritics-insensitive, so an ASCII query still finds Slovácko —
        // and every club it doesn’t name leaves the grid.
        Scene.expect(Scene.altText('Slovácko crest')).toExist(),
        Scene.expect(Scene.altText('Sparta Praha crest')).toBeAbsent(),
      ),
    );
  });
});
