import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './segmented.css';

import type { Showcase } from '../types';
import type { SegmentedData } from './segmented.draw';
import type { Frame, Rect } from 'fullrate';

const LABELS = ['일간', '주간', '월간', '연간'];
// 손을 뗀 자리에 속도를 조금 더해, 빠르게 밀면 한 칸 더 가게 한다.
const THROW_S = 0.06;
const showcase: Showcase = {
  group: '값 조절',
  order: 6,
  title: '세그먼트',
  summary:
    '막대 전체를 요소 하나로 넣어 세그먼트 컨트롤을 만든다. 누른 자리로 칸을 고르고, 끄는 동안 유리 렌즈가 손가락을 따라 늘어나다가 손을 떼면 고른 칸으로 돌아간다.',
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
    const data: SegmentedData = {
      bar: { x: 0, y: 0, width: 0, height: 0 },
      labels: LABELS,
      selected: 0,
    };
    // released에는 rect가 없어, 누를 때 받은 막대 영역을 손을 뗄 때까지 둔다.
    let pressed: Rect | null = null;
    readout.className = 'segmented-readout';
    readout.setAttribute('aria-hidden', 'true');
    bar.className = 'segmented';
    bar.tabIndex = 0;
    bar.setAttribute('role', 'radiogroup');
    bar.setAttribute('aria-label', '기간');
    bar.append(...options);
    stage.append(canvas, readout, bar);
    const measure = () => {
      const origin = stage.getBoundingClientRect();
      const rect = bar.getBoundingClientRect();
      data.bar = {
        x: rect.left - origin.left,
        y: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      };
    };
    const select = (index: number) => {
      data.selected = Math.max(0, Math.min(LABELS.length - 1, index));
      options.forEach((option, i) =>
        option.setAttribute('aria-checked', String(i === data.selected)),
      );
      readout.textContent = `${LABELS[data.selected]} 보기`;
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          pressed = event.rect;
          continue;
        }
        if (event.kind !== 'released' || !pressed) {
          continue;
        }
        const segment = pressed.width / LABELS.length;
        const local = event.point.x - pressed.x;
        const thrown = event.tap ? local : local + event.velocity.x * THROW_S;
        pressed = null;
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
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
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
    const observer = new ResizeObserver(() => {
      measure();
      fullrate.post(data);
    });
    meter.driver(fullrate.driver);
    bar.addEventListener('keydown', onKey);
    observer.observe(stage);
    measure();
    select(0);
    return () => {
      observer.disconnect();
      bar.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
