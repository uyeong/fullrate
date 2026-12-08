import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import './range-slider.css';
import {
  clamp,
  INSET,
  MAX,
  MIN,
  nearer,
  valueAt,
  valueOfOffset,
} from './range-slider.rules';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { RangeData } from './range-slider.draw';
import type { Thumb } from './range-slider.rules';

const STEP = 1;
const PAGE = 10;
const LABELS: Record<Thumb, string> = {
  low: t('range-slider:labels.low'),
  high: t('range-slider:labels.high'),
};

function mount(...[stage, meter, driver]: Parameters<Showcase['mount']>) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const readout = document.createElement('p');
  readout.className = 'rs-readout';
  const slider = document.createElement('div');
  slider.className = 'rs-slider';
  // 손잡이는 트랙의 형제로 둔다. 트랙 안에 두면 scroll 드라이버의 스크롤 영역이 그 위를 덮는다.
  const track = document.createElement('div');
  track.className = 'rs-track';
  const thumbs = {} as Record<Thumb, HTMLDivElement>;
  for (const thumb of ['low', 'high'] as const) {
    const element = document.createElement('div');
    element.className = 'rs-thumb';
    element.tabIndex = 0;
    element.setAttribute('role', 'slider');
    element.setAttribute('aria-label', LABELS[thumb]);
    element.setAttribute('aria-orientation', 'horizontal');
    thumbs[thumb] = element;
  }
  slider.append(track, thumbs.low, thumbs.high);
  stage.append(canvas, readout, slider);
  const values: Record<Thumb, number> = { low: 20, high: 80 };
  let active: Thumb | null = null;
  let start: Record<Thumb, number> = { ...values };
  let focused: Thumb | null = null;
  let follow = false;
  let undecided = false;
  // aria와 글자는 반올림한 값으로 바뀔 때만 고친다. 끄는 동안 프레임마다 DOM을 건드리지 않는다.
  const render = () => {
    const low = Math.round(values.low);
    const high = Math.round(values.high);
    readout.textContent = `${low} – ${high}`;
    const aria: Record<Thumb, [number, number, number]> = {
      low: [low, MIN, high],
      high: [high, low, MAX],
    };
    for (const thumb of ['low', 'high'] as const) {
      const [now, min, max] = aria[thumb];
      const element = thumbs[thumb];
      if (element.getAttribute('aria-valuenow') !== String(now)) {
        element.setAttribute('aria-valuenow', String(now));
        element.style.left = `calc(${INSET}px + (100% - ${INSET * 2}px) * ${now / 100})`;
      }
      element.setAttribute('aria-valuemin', String(min));
      element.setAttribute('aria-valuemax', String(max));
    }
  };
  const set = (thumb: Thumb, value: number) => {
    values[thumb] =
      thumb === 'low'
        ? clamp(value, MIN, values.high)
        : clamp(value, values.low, MAX);
  };
  const data = (): RangeData & FpsData => ({
    low: values.low,
    high: values.high,
    active,
    follow,
    focused,
    fps: t('fps'),
  });
  const fullrate = new Fullrate({
    driver,
    groups: {
      range: {
        axis: 'x',
        elements: [track],
        onFrame: ({ events }) => {
          meter.frame();
          if (events.length === 0) {
            return;
          }
          for (const event of events) {
            if (event.kind === 'pressed') {
              active = nearer(
                event.point.x,
                values.low,
                values.high,
                event.rect,
              );
              start = { ...values };
              follow = true;
              undecided = values.low === values.high;
            } else if (event.kind === 'moved' && active) {
              // 겹친 손잡이는 누른 자리로는 고를 수 없다. 처음 움직인 방향의 손잡이를 끈다.
              if (undecided && event.offset.x !== 0) {
                active = event.offset.x > 0 ? 'high' : 'low';
                undecided = false;
              }
              set(
                active,
                start[active] + valueOfOffset(event.offset.x, event.rect),
              );
            } else if (event.kind === 'released' && active) {
              if (event.tap) {
                follow = false;
                set(active, valueAt(event.point.x, event.rect));
              }
              active = null;
            } else if (event.kind === 'cancelled') {
              follow = false;
              values.low = start.low;
              values.high = start.high;
              active = null;
            }
          }
          render();
          fullrate.post(data());
        },
      },
    },
    view: {
      canvas,
      load: async () => withFps((await import('./range-slider.draw')).view),
      worker: () =>
        new Worker(
          new URL('../workers/range-slider.worker.ts', import.meta.url),
          {
            type: 'module',
          },
        ),
      data: data(),
    },
  });
  meter.driver(fullrate.driver);
  const keys: Record<string, (value: number) => number> = {
    ArrowLeft: (value) => value - STEP,
    ArrowDown: (value) => value - STEP,
    ArrowRight: (value) => value + STEP,
    ArrowUp: (value) => value + STEP,
    PageDown: (value) => value - PAGE,
    PageUp: (value) => value + PAGE,
    Home: () => MIN,
    End: () => MAX,
  };
  const cleanups: (() => void)[] = [];
  for (const thumb of ['low', 'high'] as const) {
    const element = thumbs[thumb];
    const onKey = (event: KeyboardEvent) => {
      const next = keys[event.key];
      if (!next) {
        return;
      }
      event.preventDefault();
      // 끌던 값이 소수일 수 있으므로, 방향키는 정수 눈금에 맞춘 뒤 한 칸 옮긴다.
      set(thumb, next(Math.round(values[thumb])));
      follow = false;
      render();
      fullrate.post(data());
    };
    const onFocus = () => {
      focused = element.matches(':focus-visible') ? thumb : null;
      fullrate.post(data());
    };
    const onBlur = () => {
      focused = null;
      fullrate.post(data());
    };
    element.addEventListener('keydown', onKey);
    element.addEventListener('focus', onFocus);
    element.addEventListener('blur', onBlur);
    cleanups.push(() => {
      element.removeEventListener('keydown', onKey);
      element.removeEventListener('focus', onFocus);
      element.removeEventListener('blur', onBlur);
    });
  }
  render();
  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
    fullrate.destroy();
    canvas.remove();
    readout.remove();
    slider.remove();
  };
}

const showcase: Showcase = {
  group: 'adjust',
  order: 8,
  title: t('range-slider:title'),
  summary: t('range-slider:summary'),
  file: 'range-slider',
  mount,
};

export { showcase };
