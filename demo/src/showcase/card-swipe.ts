import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { thresholdOf } from './card-swipe.rules';

import './card-swipe.css';

import type { Showcase } from '../types';
import type { CardSwipeData } from './card-swipe.draw';
import type { Frame } from 'fullrate';

// 초당 CSS 픽셀. 이보다 빠르게 밀면 거리가 모자라도 넘긴다.
const FLING_SPEED = 700;
const showcase: Showcase = {
  group: '끌기 UI',
  order: 3,
  title: '카드 스와이프',
  summary:
    "가로로 밀어 넘기는 카드 더미입니다. 가로로 밀면 카드가 살짝 기울며 따라옵니다. 충분히 멀리 밀거나 빠르게 밀고 떼면 카드가 옆으로 날아가고 다음 카드가 나옵니다. `axis: 'either'`는 처음에 더 많이 움직인 축을 고정하므로, 세로로 먼저 끌면 카드가 조금만 들립니다.",
  file: 'card-swipe',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const hit = document.createElement('div');
    const caption = document.createElement('p');
    const data: CardSwipeData = {
      index: 0,
      last: { direction: 1, speed: 0 },
    };
    let threshold = 1;
    const counts = { keep: 0, skip: 0 };
    hit.className = 'card-swipe-hit';
    caption.className = 'card-swipe-caption';
    stage.append(canvas, hit, caption);
    const render = () => {
      caption.textContent = `담은 카드 ${counts.keep}장, 넘긴 카드 ${counts.skip}장`;
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          threshold = thresholdOf(event.rect);
        }
        if (event.kind !== 'released' || event.lock !== 'x') {
          continue;
        }
        const { offset, velocity } = event;
        const thrown =
          Math.abs(velocity.x) > FLING_SPEED &&
          Math.sign(velocity.x) !== -Math.sign(offset.x);
        if (!thrown && Math.abs(offset.x) < threshold) {
          continue;
        }
        const direction = (
          thrown ? Math.sign(velocity.x) : Math.sign(offset.x)
        ) as 1 | -1;
        data.index += 1;
        data.last = { direction, speed: Math.abs(velocity.x) };
        if (direction > 0) {
          counts.keep += 1;
        } else {
          counts.skip += 1;
        }
        render();
        fullrate.post(data);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { cards: { axis: 'either', elements: [hit], onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./card-swipe.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/card-swipe.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    render();
    fullrate.post(data);
    return () => fullrate.destroy();
  },
};

export { showcase };
