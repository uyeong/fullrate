import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import { palette } from '../palette';

import './drawing-canvas.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { DrawingData } from './drawing-canvas.draw';

const COLORS = [
  { label: t('drawing-canvas:colors.white'), value: palette.ink },
  { label: t('drawing-canvas:colors.green'), value: palette.accent },
  { label: t('drawing-canvas:colors.blue'), value: palette.blue },
  { label: t('drawing-canvas:colors.yellow'), value: palette.amber },
];
const showcase: Showcase = {
  group: 'draw',
  order: 1,
  title: t('drawing-canvas:title'),
  summary: t('drawing-canvas:summary'),
  file: 'drawing-canvas',
  mount(stage, meter, driver) {
    const pad = document.createElement('div');
    const canvas = document.createElement('canvas');
    const tools = document.createElement('div');
    const swatches = COLORS.map(({ label, value }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drawing-swatch';
      button.setAttribute(
        'aria-label',
        t('drawing-canvas:pen', { color: label }),
      );
      button.style.setProperty('--swatch', value);
      button.addEventListener('click', () => pick(value));
      return button;
    });
    const clear = document.createElement('button');
    const data: DrawingData & FpsData = {
      color: COLORS[0]?.value ?? palette.ink,
      clears: 0,
      fps: t('fps'),
    };
    const pick = (color: string) => {
      data.color = color;
      swatches.forEach((button, i) =>
        button.setAttribute('aria-pressed', String(COLORS[i]?.value === color)),
      );
      fullrate.post({ ...data });
    };
    pad.className = 'drawing-pad';
    tools.className = 'drawing-tools';
    clear.type = 'button';
    clear.className = 'drawing-clear';
    clear.textContent = t('drawing-canvas:clear');
    clear.addEventListener('click', () => {
      data.clears += 1;
      fullrate.post({ ...data });
    });
    pad.append(canvas);
    tools.append(...swatches, clear);
    stage.append(pad, tools);
    const fullrate = new Fullrate({
      driver,
      groups: { pad: { elements: [pad], onFrame: () => meter.frame() } },
      view: {
        canvas,
        load: async () => withFps((await import('./drawing-canvas.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/drawing-canvas.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    pick(data.color);
    return () => fullrate.destroy();
  },
};

export { showcase };
