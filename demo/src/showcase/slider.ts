import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { clamp, dragValue, pressBase } from './slider.draw';
import './slider.css';

import type { Showcase } from '../types';
import type { SliderData } from './slider.draw';
import type { Frame } from 'fullrate';

const KEYS: Record<string, (value: number) => number> = {
  ArrowLeft: (value) => value - 1,
  ArrowDown: (value) => value - 1,
  ArrowRight: (value) => value + 1,
  ArrowUp: (value) => value + 1,
  PageDown: (value) => value - 10,
  PageUp: (value) => value + 10,
  Home: () => 0,
  End: () => 100,
};
const showcase: Showcase = {
  group: '값 조절',
  order: 1,
  title: '슬라이더',
  summary:
    '0부터 100까지 값을 고르는 가로 슬라이더다. 트랙을 누르면 그 자리로 값이 옮겨 가고, 손잡이를 끌면 손가락을 따라간다. 끝을 넘어 끌면 고무줄처럼 늘어났다가 손을 떼면 제자리로 돌아온다. 방향키로도 값을 바꿀 수 있다.',
  file: 'slider',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const panel = document.createElement('div');
    const output = document.createElement('output');
    const rail = document.createElement('div');
    const track = document.createElement('div');
    const scale = document.createElement('div');
    const hint = document.createElement('p');
    const data: SliderData = {
      track: { x: 0, y: 0, width: 0, height: 0 },
      value: 40,
    };
    let base = data.value;
    let before = data.value;
    let width = 1;
    panel.className = 'slider';
    output.className = 'slider-value';
    rail.className = 'slider-rail';
    track.className = 'slider-track';
    track.tabIndex = 0;
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', '값');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    scale.className = 'slider-scale';
    scale.innerHTML = '<span>0</span><span>50</span><span>100</span>';
    hint.className = 'slider-hint';
    hint.textContent =
      '트랙을 누르면 값이 그 자리로 가고, 손잡이를 끌면 손가락을 따라간다. 방향키로도 바꿀 수 있다.';
    rail.append(track, scale);
    panel.append(output, rail, hint);
    stage.append(canvas, panel);
    const show = (value: number) => {
      const shown = String(Math.round(value));
      output.textContent = shown;
      track.setAttribute('aria-valuenow', shown);
    };
    const commit = (value: number) => {
      data.value = clamp(value);
      show(data.value);
      fullrate.post(data);
    };
    const measure = () => {
      const origin = stage.getBoundingClientRect();
      const rect = track.getBoundingClientRect();
      data.track = {
        x: rect.left - origin.left,
        y: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      };
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          before = data.value;
          base = pressBase(data.value, event.rect, event.point);
          width = event.rect.width;
          show(base);
          track.focus({ preventScroll: true });
        } else if (event.kind === 'moved') {
          show(clamp(dragValue(base, event.offset.x, width)));
        } else if (event.kind === 'released') {
          commit(dragValue(base, event.offset.x, width));
        } else {
          commit(before);
        }
      }
    };
    const onKey = (event: KeyboardEvent) => {
      const next = KEYS[event.key];
      if (!next) {
        return;
      }
      event.preventDefault();
      commit(next(Math.round(data.value)));
    };
    const fullrate = new Fullrate({
      driver,
      groups: { slider: { axis: 'x', elements: [track], onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./slider.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/slider.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    const observer = new ResizeObserver(() => {
      measure();
      fullrate.post(data);
    });
    meter.driver(fullrate.driver);
    track.addEventListener('keydown', onKey);
    observer.observe(stage);
    measure();
    commit(data.value);
    return () => {
      observer.disconnect();
      track.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
