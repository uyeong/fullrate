import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './color-picker.css';

import type { Showcase } from '../types';
import type { Area, ColorPickerData } from './color-picker.draw';
import type { Frame, Point, Rect } from 'fullrate';

const EMPTY: Rect = { x: 0, y: 0, width: 0, height: 0 };

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function toRgb(h: number, s: number, v: number) {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [channel(5), channel(3), channel(1)];
}

function toHex(rgb: number[]) {
  return `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function element(className: string) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

// 사각형과 색상 띠를 그룹 두 개로 나눈다. 그룹마다 손가락을 하나씩 받으므로,
// 두 손가락으로 사각형과 띠를 함께 끌 수 있고, 그리기 모듈은 그룹 이름으로 두 영역을 가린다.
const showcase: Showcase = {
  group: '값 조절',
  order: 5,
  title: '색 선택기',
  summary:
    '채도와 명도를 고르는 사각형과 색상 띠를 그룹 두 개로 나눠 색 선택기를 만든다. 누른 자리에서 바로 색을 고르고, 끄는 동안에는 손가락 위에 돋보기가 떠서 고른 자리를 크게 보여 준다. 두 그룹이 손가락을 따로 받으므로, 두 손가락으로 사각형과 띠를 함께 끌 수도 있다.',
  file: 'color-picker',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const panel = element('color-picker');
    const square = element('color-picker-square');
    const hue = element('color-picker-hue');
    const readout = element('color-picker-readout');
    const swatch = element('color-picker-swatch');
    const hexLabel = document.createElement('output');
    const rgbLabel = document.createElement('span');
    const data: ColorPickerData = {
      square: EMPTY,
      hue: EMPTY,
      swatch: EMPTY,
      h: 157,
      s: 0.88,
      v: 0.76,
      hex: '',
      active: { square: false, hue: false },
    };
    // pressed가 알려 준 요소의 뷰포트 위치다. 누르는 동안 point에서 빼 요소 안 좌표를 얻는다.
    const pressedRects: Record<Area, Rect> = { square: EMPTY, hue: EMPTY };
    const picks: Record<Area, (local: Point, rect: Rect) => void> = {
      square(local, rect) {
        data.s = clamp01(local.x / rect.width);
        data.v = 1 - clamp01(local.y / rect.height);
      },
      hue(local, rect) {
        data.h = 360 * clamp01(local.x / rect.width);
      },
    };
    hexLabel.className = 'color-picker-hex';
    rgbLabel.className = 'color-picker-rgb';
    square.setAttribute('aria-label', '채도와 명도');
    hue.setAttribute('aria-label', '색상');
    readout.append(swatch, hexLabel, rgbLabel);
    panel.append(square, hue, readout);
    stage.append(canvas, panel);
    const measure = () => {
      const origin = canvas.getBoundingClientRect();
      const relative = (node: HTMLElement): Rect => {
        const rect = node.getBoundingClientRect();
        return {
          x: rect.left - origin.left,
          y: rect.top - origin.top,
          width: rect.width,
          height: rect.height,
        };
      };
      data.square = relative(square);
      data.hue = relative(hue);
      data.swatch = relative(swatch);
    };
    const render = () => {
      const rgb = toRgb(data.h, data.s, data.v);
      data.hex = toHex(rgb);
      hexLabel.textContent = data.hex;
      rgbLabel.textContent = `rgb(${rgb.join(', ')})`;
      fullrate.post(data);
    };
    const follow =
      (area: Area) =>
      ({ events, pointer }: Frame) => {
        const pick = picks[area];
        const active = pointer !== null;
        meter.frame();
        for (const event of events) {
          if (event.kind === 'pressed') {
            pressedRects[area] = event.rect;
          }
          if (event.kind !== 'cancelled') {
            const rect = pressedRects[area];
            pick(
              { x: event.point.x - rect.x, y: event.point.y - rect.y },
              rect,
            );
          }
        }
        if (events.length === 0 && data.active[area] === active) {
          return;
        }
        data.active[area] = active;
        render();
      };
    const fullrate = new Fullrate({
      driver,
      groups: {
        square: { axis: 'both', elements: [square], onFrame: follow('square') },
        hue: { axis: 'x', elements: [hue], onFrame: follow('hue') },
      },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./color-picker.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/color-picker.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    const observer = new ResizeObserver(() => {
      measure();
      fullrate.post(data);
    });
    meter.driver(fullrate.driver);
    observer.observe(stage);
    measure();
    render();
    return () => {
      observer.disconnect();
      fullrate.destroy();
    };
  },
};

export { showcase };
