import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './segmented.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { SegmentedData } from './segmented.draw';
import type { Frame } from 'fullrate';

const LABELS = [
  t('segmented:labels.daily'),
  t('segmented:labels.weekly'),
  t('segmented:labels.monthly'),
  t('segmented:labels.yearly'),
];
// 손을 뗀 자리에 속도를 조금 더해, 빠르게 밀면 한 칸 더 가게 한다.
const THROW_S = 0.06;
const showcase: Showcase = {
  group: 'adjust',
  order: 6,
  title: t('segmented:title'),
  summary: t('segmented:summary'),
  file: 'segmented',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const readout = document.createElement('p');
    const bar = document.createElement('div');
    const options = LABELS.map((label) => {
      const option = document.createElement('span');
      option.setAttribute('role', 'radio');
      option.textContent = label;
      return option;
    });
    const data: SegmentedData & FpsData = {
      labels: LABELS,
      selected: 0,
      fps: t('fps'),
    };
    readout.className = 'segmented-readout';
    readout.setAttribute('aria-hidden', 'true');
    bar.className = 'segmented';
    bar.tabIndex = 0;
    bar.setAttribute('role', 'radiogroup');
    bar.setAttribute('aria-label', t('segmented:period'));
    bar.append(...options);
    stage.append(canvas, readout, bar);
    const select = (index: number) => {
      data.selected = Math.max(0, Math.min(LABELS.length - 1, index));
      options.forEach((option, i) =>
        option.setAttribute('aria-checked', String(i === data.selected)),
      );
      readout.textContent = t('segmented:readout', {
        period: LABELS[data.selected],
      });
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind !== 'released') {
          continue;
        }
        const segment = event.rect.width / LABELS.length;
        const local = event.point.x - event.rect.x;
        const thrown = event.tap ? local : local + event.velocity.x * THROW_S;
        select(Math.floor(thrown / segment));
      }
    };
    const onKey = (event: KeyboardEvent) => {
      const moves: Record<string, number> = {
        ArrowLeft: data.selected - 1,
        ArrowRight: data.selected + 1,
        Home: 0,
        End: LABELS.length - 1,
      };
      if (event.key in moves) {
        event.preventDefault();
        select(moves[event.key] ?? 0);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { segments: { axis: 'x', elements: [bar], onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./segmented.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/segmented.worker.ts', import.meta.url),
            {
              type: 'module',
            },
          ),
      },
    });
    meter.driver(fullrate.driver);
    bar.addEventListener('keydown', onKey);
    select(0);
    return () => {
      bar.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
