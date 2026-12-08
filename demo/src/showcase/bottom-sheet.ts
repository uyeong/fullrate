import { Fullrate } from 'fullrate';

import { dragTop, nearest, springAt } from './bottom-sheet.draw';
import './bottom-sheet.css';

import type { Showcase } from '../types';
import type { BottomSheetData } from './bottom-sheet.draw';
import type { Frame } from 'fullrate';

const STOPS = ['펼침', '절반', '접힘'];
const EXPANDED = 0;
const COLLAPSED = 2;
// 시트 윗변에서 이 높이 안을 누르면 손잡이를 누른 것으로 본다.
const HANDLE = 32;
// 손을 뗀 속도로 이만큼(초) 더 간 자리를 내다보고 가까운 멈춤점을 고른다.
const PROJECT_S = 0.16;
const MAX_VELOCITY = 4000;
const showcase: Showcase = {
  group: '끌기 UI',
  order: 2,
  title: '바텀 시트',
  summary:
    '시트를 위아래로 끌면 손가락을 따라오고, 손을 떼면 속도로 내다본 자리에서 가장 가까운 멈춤점(접힘, 절반, 펼침)에 스프링으로 멈춘다. 끝을 넘어 끌면 고무줄처럼 버티고, 손잡이를 탭하면 접힘과 펼침을 오간다.',
  file: 'bottom-sheet',
  mount(stage, meter, driver) {
    const backdrop = document.createElement('div');
    const canvas = document.createElement('canvas');
    const sheet = document.createElement('div');
    const guides = STOPS.map((label) => {
      const guide = document.createElement('span');
      guide.className = 'bottom-sheet-guide';
      guide.textContent = label;
      return guide;
    });
    const data: BottomSheetData = {
      column: { x: 0, width: 0 },
      snaps: [0, 0, 0],
      motion: { from: 0, to: 0, velocity: 0, at: 0 },
      grab: null,
    };
    let stop = COLLAPSED;
    let onHandle = false;
    stage.classList.add('bottom-sheet-stage');
    backdrop.className = 'bottom-sheet-backdrop';
    backdrop.innerHTML =
      '<strong>역 앞 광장</strong><span>시트를 끌거나 손잡이를 탭한다</span>';
    sheet.className = 'bottom-sheet-hit';
    stage.append(backdrop, canvas, ...guides, sheet);
    const settle = (
      index: number,
      from: number,
      velocity: number,
      at: number,
    ) => {
      stop = index;
      const to = data.snaps[index] ?? 0;
      const limited = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, velocity));
      data.motion = { from, to, velocity: limited, at };
      data.grab = null;
      // 입력 영역은 손을 뗄 때 도착할 자리로 먼저 옮긴다. 그리기는 캔버스가 맡으므로 60FPS로 묶여도 상관없다.
      sheet.style.transform = `translateY(${to}px)`;
    };
    const measure = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const columnWidth = Math.min(420, width - 32);
      data.column = { x: (width - columnWidth) / 2, width: columnWidth };
      data.snaps = [28, Math.round(height * 0.5), height - 96];
      sheet.style.left = `${data.column.x}px`;
      sheet.style.width = `${columnWidth}px`;
      sheet.style.height = `${height - (data.snaps[0] ?? 0)}px`;
      guides.forEach((guide, i) => {
        guide.style.top = `${data.snaps[i] ?? 0}px`;
        guide.style.left = `${data.column.x + columnWidth + 12}px`;
      });
      const to = data.snaps[stop] ?? 0;
      settle(stop, to, 0, performance.now());
    };
    const onFrame = ({ now, events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          const top = springAt(data.motion, now).top;
          const origin = canvas.getBoundingClientRect().top;
          data.grab = top;
          onHandle = event.point.y - origin - top < HANDLE;
          continue;
        }
        if (event.kind === 'moved' || data.grab === null) {
          continue;
        }
        const top = dragTop(data.snaps, data.grab, event.offset.y);
        if (event.kind === 'released' && event.tap) {
          const next = !onHandle
            ? stop
            : stop === EXPANDED
              ? COLLAPSED
              : EXPANDED;
          settle(next, top, 0, now);
          continue;
        }
        const projected = top + event.velocity.y * PROJECT_S;
        settle(nearest(data.snaps, projected), top, event.velocity.y, now);
      }
      fullrate.post(data);
    };
    const fullrate = new Fullrate({
      driver,
      groups: { sheet: { axis: 'y', elements: [sheet], onFrame } },
      view: {
        canvas,
        load: async () => (await import('./bottom-sheet.draw')).view,
        worker: () =>
          new Worker(
            new URL('../workers/bottom-sheet.worker.ts', import.meta.url),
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
    fullrate.post(data);
    return () => {
      observer.disconnect();
      fullrate.destroy();
      stage.classList.remove('bottom-sheet-stage');
    };
  },
};

export { showcase };
