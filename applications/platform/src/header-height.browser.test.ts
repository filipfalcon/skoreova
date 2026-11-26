import { Program, Runtime } from 'foldkit';
import { expect, test, vi } from 'vite-plus/test';

import { ApplicationBlock } from './block';
import { layer } from './layer';
import { routing } from './routing';

// The header's Mount keeps `--header-height` equal to the header's rendered
// height, which everything hung under the header reads.
test('the header publishes its rendered height', async () => {
  const runnerUrl = location.href;
  history.replaceState(null, '', '/');
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);

  try {
    Runtime.run(
      Program.make({
        block: ApplicationBlock,
        layer,
        container: root,
        routing,
      }),
    );
    const published = (): string =>
      document.documentElement.style.getPropertyValue('--header-height');
    await vi.waitUntil(() => published() !== '');

    const header = document.querySelector('header');
    expect(published()).toBe(`${header?.getBoundingClientRect().height}px`);
  } finally {
    history.replaceState(null, '', runnerUrl);
  }
});
