import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './drawing-canvas.css';

import type { Showcase } from '../types';
import type { DrawingData } from './drawing-canvas.draw';

const COLORS = [
  { label: '검정', value: '#16161a' },
  { label: '주황', value: '#ff5a1f' },
  { label: '파랑', value: '#2f6fed' },
  { label: '초록', value: '#1f9d6b' },
];
const showcase: Showcase = {
  group: '그리기',
  order: 1,
  title: '드로잉 캔버스',
  summary:
    '손가락으로 캔버스에 선을 그린다. 한 프레임에 온 샘플을 모두 이어 매끄러운 곡선을 만들고, 빠르게 그을수록 선이 가늘어진다. 그린 선은 다음 획에도 남고, 아래 막대에서 펜 색을 바꾸거나 모두 지운다.',
  file: 'drawing-canvas',
  mount(stage, meter, driver) {
    const pad = document.createElement('div');
    const canvas = document.createElement('canvas');
    const tools = document.createElement('div');
    const swatches = COLORS.map(({ label, value }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drawing-swatch';
      button.setAttribute('aria-label', `${label} 펜`);
      button.style.setProperty('--swatch', value);
      button.addEventListener('click', () => pick(value));
      return button;
    });
    const clear = document.createElement('button');
    const data: DrawingData = {
      color: COLORS[0]?.value ?? '#16161a',
      clears: 0,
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
    clear.textContent = '지우기';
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
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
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
