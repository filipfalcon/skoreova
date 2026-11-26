import '@fontsource/anton/400.css';
import '@fontsource-variable/archivo/index.css';
import { Program, Runtime } from 'foldkit';

import { ApplicationBlock } from './block';
import { layer } from './layer';
import { crashView } from './crash';
import { routing } from './routing';

const program = Program.make({
  block: ApplicationBlock,
  layer,
  container: document.getElementById('root'),
  routing,
  crash: { view: crashView },
  devTools: { dispatch: true },
});

// HYDRATE, not run: the document arrives already rendered, so the client
// adopts that DOM instead of rebuilding it. The build id is what makes that
// safe — hydration compares it against the one the server stamped and refuses
// a page from another deployment rather than adopting markup whose shape it
// only appears to share. The Foldkit plugin compiles one id into both bundles
// of a build, so neither entry passes it.
Runtime.hydrate(program);
