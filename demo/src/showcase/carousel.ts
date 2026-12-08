import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { GAP, SLIDES, slideOf } from './carousel.rules';
import './carousel.css';

import type { Showcase } from '../types';
import type { CarouselData } from './carousel.draw';
import type { Frame } from 'fullrate';

// 초당 CSS 픽셀. 이보다 빠르게 튕기면 끈 거리가 짧아도 한 장 넘긴다.
const FLICK_SPEED = 400;
const showcase: Showcase = {
  group: '끌기 UI',
  order: 4,
  title: '캐러셀',
  summary:
    '가로로 넘기는 캐러셀입니다. 끄는 동안 슬라이드가 손가락을 따라오고, 손을 떼면 속도를 보고 한 장까지만 넘깁니다. 처음과 마지막 장에서는 고무줄처럼 버팁니다. 아래 점을 누르면 그 장으로 갑니다.',
  file: 'carousel',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const track = document.createElement('div');
    const dots = document.createElement('div');
    const buttons = SLIDES.map(({ label }, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', `${i + 1}번째 슬라이드 ${label}`);
      button.addEventListener('click', () => select(i));
      return button;
    });
    const data: CarouselData = { page: 0, count: SLIDES.length };
    let spacing = 1;
    track.className = 'carousel';
    track.setAttribute('aria-label', '슬라이드');
    dots.className = 'carousel-dots';
    dots.append(...buttons);
    stage.append(canvas, track, dots);
    const select = (index: number) => {
      data.page = Math.max(0, Math.min(SLIDES.length - 1, index));
      buttons.forEach((button, i) =>
        button.toggleAttribute('aria-current', i === data.page),
      );
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          spacing = slideOf(event.rect).width + GAP;
        }
        if (event.kind !== 'released' || event.tap) {
          continue;
        }
        const { x: offset } = event.offset;
        const { x: speed } = event.velocity;
        const step =
          Math.abs(speed) > FLICK_SPEED &&
          Math.sign(speed) === Math.sign(offset)
            ? -Math.sign(speed)
            : Math.max(-1, Math.min(1, Math.round(-offset / spacing)));
        select(data.page + step);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { carousel: { axis: 'x', elements: [track], onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./carousel.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/carousel.worker.ts', import.meta.url),
            {
              type: 'module',
            },
          ),
      },
    });
    meter.driver(fullrate.driver);
    select(0);
    return () => fullrate.destroy();
  },
};

export { showcase };
