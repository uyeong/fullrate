import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { DURATION, ZONES, clock, zoneOf } from './scrubber.draw';
import './scrubber.css';

import type { Showcase } from '../types';
import type { ScrubberData } from './scrubber.draw';
import type { Frame, Rect } from 'fullrate';

const KEY_STEP = 1;
const showcase: Showcase = {
  group: '값 조절',
  order: 4,
  title: '스크러버',
  summary:
    '3분짜리 영상의 타임라인을 끌어 재생 위치를 옮긴다. 트랙을 누른 채 손가락을 위아래로 멀리 뺄수록 같은 거리를 움직여도 재생 위치가 덜 움직여서, 한 장면을 정확히 고를 수 있다.',
  file: 'scrubber',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const root = document.createElement('div');
    const track = document.createElement('div');
    const hint = document.createElement('p');
    const data: ScrubberData = {
      track: { x: 0, y: 0, width: 1, height: 1 },
      time: 42,
      zone: 0,
      finger: null,
    };
    // 누를 때 받은 트랙 영역(뷰포트 기준)이다. 세밀도와 이동 비율을 여기에 맞춰 계산한다.
    let pressedRect: Rect | null = null;
    let lastOffsetX = 0;
    root.className = 'scrubber';
    track.className = 'scrubber-track';
    track.tabIndex = 0;
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', '재생 위치');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(DURATION));
    hint.className = 'scrubber-hint';
    hint.textContent =
      '트랙을 누른 채 위아래로 멀어질수록 더 세밀하게 움직인다.';
    root.append(track, hint);
    stage.append(canvas, root);
    const update = () => {
      data.time = Math.max(0, Math.min(DURATION, data.time));
      track.setAttribute('aria-valuenow', String(Math.floor(data.time)));
      track.setAttribute('aria-valuetext', clock(data.time));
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
    const onFrame = ({ events, pointer }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          pressedRect = event.rect;
          lastOffsetX = 0;
          data.zone = 0;
          data.time =
            ((event.point.x - event.rect.x) / event.rect.width) * DURATION;
          continue;
        }
        if (!pressedRect) {
          continue;
        }
        const center = pressedRect.y + pressedRect.height / 2;
        const distance = Math.max(
          0,
          Math.abs(event.point.y - center) - pressedRect.height / 2,
        );
        const dx = event.offset.x - lastOffsetX;
        data.zone = zoneOf(distance);
        data.time +=
          (dx / pressedRect.width) * DURATION * ZONES[data.zone].factor;
        lastOffsetX = event.offset.x;
        if (event.kind !== 'moved') {
          pressedRect = null;
        }
      }
      const origin = stage.getBoundingClientRect();
      data.finger = pointer
        ? { x: pointer.point.x - origin.left, y: pointer.point.y - origin.top }
        : null;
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
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./scrubber.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/scrubber.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    const observer = new ResizeObserver(() => {
      measure();
      update();
    });
    meter.driver(fullrate.driver);
    track.addEventListener('keydown', onKey);
    observer.observe(stage);
    measure();
    update();
    return () => {
      observer.disconnect();
      track.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
