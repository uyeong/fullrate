import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import { DURATION, FPS, ZONES, clock, zoneOf } from './scrubber.rules';
import './scrubber.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { ScrubberData } from './scrubber.draw';
import type { Frame } from 'fullrate';

const KEY_STEP = 1;
const CHAPTERS = [
  t('scrubber:chapters.dawn'),
  t('scrubber:chapters.morning'),
  t('scrubber:chapters.midday'),
  t('scrubber:chapters.sunset'),
  t('scrubber:chapters.night'),
  t('scrubber:chapters.starryNight'),
];
const showcase: Showcase = {
  group: 'adjust',
  order: 4,
  title: t('scrubber:title'),
  summary: t('scrubber:summary'),
  file: 'scrubber',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const root = document.createElement('div');
    const track = document.createElement('div');
    const hint = document.createElement('p');
    const data: ScrubberData & FpsData = {
      time: 42,
      zone: 0,
      chapters: CHAPTERS.map((name, index) =>
        t('scrubber:chapter', { number: index + 1, name }),
      ),
      zones: [
        t('scrubber:zones.normal'),
        t('scrubber:zones.fine'),
        t('scrubber:zones.finer'),
        t('scrubber:zones.finest'),
      ],
      frame: '',
      fps: t('fps'),
    };
    let lastOffsetX = 0;
    root.className = 'scrubber';
    track.className = 'scrubber-track';
    track.tabIndex = 0;
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', t('scrubber:position'));
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(DURATION));
    hint.className = 'scrubber-hint';
    hint.textContent = t('scrubber:hint');
    root.append(track, hint);
    stage.append(canvas, root);
    const update = () => {
      data.time = Math.max(0, Math.min(DURATION, data.time));
      track.setAttribute('aria-valuenow', String(Math.floor(data.time)));
      track.setAttribute('aria-valuetext', clock(data.time));
      data.frame = t('scrubber:frame', { value: Math.floor(data.time * FPS) });
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          lastOffsetX = 0;
          data.zone = 0;
          data.time =
            ((event.point.x - event.rect.x) / event.rect.width) * DURATION;
          continue;
        }
        const { rect } = event;
        const center = rect.y + rect.height / 2;
        const distance = Math.max(
          0,
          Math.abs(event.point.y - center) - rect.height / 2,
        );
        const dx = event.offset.x - lastOffsetX;
        data.zone = zoneOf(distance);
        data.time += (dx / rect.width) * DURATION * ZONES[data.zone].factor;
        lastOffsetX = event.offset.x;
      }
      update();
    };
    const onKey = (event: KeyboardEvent) => {
      const step = event.shiftKey ? KEY_STEP * 10 : KEY_STEP;
      const delta =
        event.key === 'ArrowRight'
          ? step
          : event.key === 'ArrowLeft'
            ? -step
            : 0;
      if (delta === 0) {
        return;
      }
      event.preventDefault();
      data.time += delta;
      update();
    };
    const fullrate = new Fullrate({
      driver,
      groups: { scrubber: { axis: 'both', elements: [track], onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./scrubber.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/scrubber.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    track.addEventListener('keydown', onKey);
    update();
    return () => {
      track.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
