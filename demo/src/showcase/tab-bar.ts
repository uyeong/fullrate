import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './tab-bar.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { TabBarData } from './tab-bar.draw';
import type { Frame } from 'fullrate';

const LABELS = [
  t('tab-bar:labels.home'),
  t('tab-bar:labels.search'),
  t('tab-bar:labels.alerts'),
  t('tab-bar:labels.profile'),
];
const showcase: Showcase = {
  group: 'drag',
  order: 1,
  title: t('tab-bar:title'),
  summary: t('tab-bar:summary'),
  file: 'tab-bar',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const bar = document.createElement('div');
    const buttons = LABELS.map((label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      return button;
    });
    const data: TabBarData & FpsData = {
      labels: LABELS,
      selected: 0,
      fps: t('fps'),
    };
    let tabWidth = 1;
    bar.className = 'tab-bar';
    bar.append(...buttons);
    stage.append(canvas, bar);
    const select = (index: number) => {
      data.selected = Math.max(0, Math.min(LABELS.length - 1, index));
      buttons.forEach((button, i) =>
        button.toggleAttribute('aria-current', i === data.selected),
      );
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          tabWidth = event.rect.width;
        }
        if (event.kind !== 'released') {
          continue;
        }
        if (event.tap) {
          select(Number(event.id));
          continue;
        }
        // 손을 뗀 자리에 속도를 조금 더해, 빠르게 밀면 한 칸 더 가게 한다.
        const thrown = event.offset.x + event.velocity.x * 0.08;
        select(data.selected + Math.round(thrown / tabWidth));
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { tabs: { axis: 'x', elements: buttons, onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./tab-bar.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/tab-bar.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    meter.driver(fullrate.driver);
    select(0);
    return () => fullrate.destroy();
  },
};

export { showcase };
