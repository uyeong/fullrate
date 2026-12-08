import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import { thresholdOf } from './card-swipe.rules';

import './card-swipe.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { CardSwipeData } from './card-swipe.draw';
import type { Frame } from 'fullrate';

// 초당 CSS 픽셀. 이보다 빠르게 밀면 거리가 모자라도 넘긴다.
const FLING_SPEED = 700;
const showcase: Showcase = {
  group: 'drag',
  order: 3,
  title: t('card-swipe:title'),
  summary: t('card-swipe:summary'),
  file: 'card-swipe',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const hit = document.createElement('div');
    const caption = document.createElement('p');
    const data: CardSwipeData & FpsData = {
      index: 0,
      last: { direction: 1, speed: 0 },
      text: {
        names: [
          t('card-swipe:cards.sunset'),
          t('card-swipe:cards.moss'),
          t('card-swipe:cards.ocean'),
          t('card-swipe:cards.plum'),
          t('card-swipe:cards.sand'),
          t('card-swipe:cards.dawn'),
          t('card-swipe:cards.tangerine'),
          t('card-swipe:cards.fog'),
        ],
        keep: t('card-swipe:stamp.keep'),
        skip: t('card-swipe:stamp.skip'),
        lock: {
          x: t('card-swipe:lock.x'),
          y: t('card-swipe:lock.y'),
          pending: t('card-swipe:lock.pending'),
        },
      },
      fps: t('fps'),
    };
    let threshold = 1;
    const counts = { keep: 0, skip: 0 };
    hit.className = 'card-swipe-hit';
    caption.className = 'card-swipe-caption';
    stage.append(canvas, hit, caption);
    const render = () => {
      caption.textContent = t('card-swipe:caption', {
        kept: counts.keep,
        skipped: counts.skip,
      });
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
        data,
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
