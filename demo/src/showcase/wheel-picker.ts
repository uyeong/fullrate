import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import { COUNT, INITIAL, label } from './wheel-picker.rules';
import './wheel-picker.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { WheelPickerData } from './wheel-picker.draw';

const showcase: Showcase = {
  group: 'adjust',
  order: 3,
  title: t('wheel-picker:title'),
  summary: t('wheel-picker:summary'),
  file: 'wheel-picker',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const readout = document.createElement('p');
    const value = document.createElement('strong');
    const wheel = document.createElement('div');
    const data: WheelPickerData & FpsData = {
      steps: 0,
      at: 0,
      unit: t('wheel-picker:unit'),
      fps: t('fps'),
    };
    readout.className = 'wheel-picker-readout';
    readout.append(t('wheel-picker:selected'), value);
    wheel.className = 'wheel-picker';
    wheel.tabIndex = 0;
    wheel.setAttribute('role', 'slider');
    wheel.setAttribute('aria-label', t('wheel-picker:hour'));
    wheel.setAttribute('aria-valuemin', '0');
    wheel.setAttribute('aria-valuemax', String(COUNT - 1));
    stage.append(canvas, readout, wheel);
    const show = (index: number) => {
      value.textContent = t('wheel-picker:readout', { hour: label(index) });
      wheel.setAttribute('aria-valuenow', String(index));
    };
    // 키를 누른 시각을 함께 보내, 그리기 모듈이 그 시각의 위치에서 다음 항목으로 가게 한다.
    const onKey = (event: KeyboardEvent) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) {
        return;
      }
      event.preventDefault();
      data.steps += step;
      data.at = performance.now();
      fullrate.post(data);
    };
    const fullrate = new Fullrate({
      driver,
      groups: {
        wheel: { axis: 'y', elements: [wheel], onFrame: () => meter.frame() },
      },
      view: {
        canvas,
        load: async () => withFps((await import('./wheel-picker.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/wheel-picker.worker.ts', import.meta.url),
            { type: 'module' },
          ),
        onMessage: (index) => show(index as number),
        data,
      },
    });
    meter.driver(fullrate.driver);
    wheel.addEventListener('keydown', onKey);
    show(INITIAL);
    return () => {
      wheel.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
