import { Program, Runtime } from 'foldkit';

import { ApplicationBlock } from './block';
import { layer } from './layer';
import { registerEcharts } from './echarts';
import { Message } from './message';
import { ApplicationLayer } from './services';

registerEcharts();

const program = Program.make({
  block: ApplicationBlock,
  layer,
  container: document.getElementById('root'),
  routing: {
    onUrlRequest: (request) => Message.ClickedLink({ request }),
    onUrlChange: (url) => Message.ChangedUrl({ url }),
  },
  devTools: { dispatch: true },
});

Runtime.run(program.provide(ApplicationLayer));
