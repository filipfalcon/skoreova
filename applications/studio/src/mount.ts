import * as echarts from 'echarts/core';
import { Effect, Schema } from 'effect';

import { releaseChart, setChart } from './chartHost';
import { ApplicationBlock } from './block';
import { Message } from './message';

// Mounts an ECharts instance into the host element and tears it down when the
// element is removed (e.g. switching drawer tabs or closing the drawer).
export const MountChart = ApplicationBlock.makeMount('MountChart', {
  args: { hostId: Schema.String },
  messages: [Message.SucceededMountChart, Message.FailedMountChart],
  handler: function* () {
    return ({ element, hostId }) =>
      Effect.gen(function* () {
        if (!(element instanceof HTMLElement)) {
          return Message.FailedMountChart({ reason: 'Chart host is not an HTMLElement.' });
        }

        return yield* Effect.acquireRelease(
          Effect.try({
            try: () => {
              const chart = echarts.init(element, undefined, { renderer: 'canvas' });
              const resizeObserver = new ResizeObserver(() => chart.resize());
              resizeObserver.observe(element);
              setChart(hostId, chart);
              // The release carries the instance it created, so a remount
              // that already claimed this hostId can’t be torn down by the
              // mount it replaced (see releaseChart).
              return { chart, resizeObserver };
            },
            catch: (error) =>
              error instanceof Error ? error : new Error(`Failed to mount chart: ${error}`),
          }),
          ({ chart, resizeObserver }) =>
            Effect.sync(() => {
              resizeObserver.disconnect();
              releaseChart(hostId, chart);
            }),
        ).pipe(
          Effect.map(() => Message.SucceededMountChart({ hostId })),
          Effect.catch((error) =>
            Effect.succeed(Message.FailedMountChart({ reason: error.message })),
          ),
        );
      });
  },
});
