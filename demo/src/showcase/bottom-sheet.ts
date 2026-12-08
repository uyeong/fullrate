import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './bottom-sheet.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { BottomSheetData } from './bottom-sheet.draw';

const PEEK = 96;
// 그린 횟수 배지가 이 틈에 보인다.
const GAP = 48;
// 끝까지 펼친 뒤 더 당기면 바운스가 내용을 밀어 올린다. 시트를 무대 아래로 이만큼 더 늘려 두어 시트 아래가 비지 않게 한다.
// 스크롤 영역도 같은 만큼 길게 만들어, 스크롤할 수 있는 거리는 그대로 둔다.
const OVERSCROLL = 240;
const STOPS = [
  t('bottom-sheet:stops.cityHall'),
  t('bottom-sheet:stops.market'),
  t('bottom-sheet:stops.library'),
  t('bottom-sheet:stops.park'),
  t('bottom-sheet:stops.museum'),
  t('bottom-sheet:stops.station'),
];
const showcase: Showcase = {
  group: 'drag',
  order: 2,
  title: t('bottom-sheet:title'),
  summary: t('bottom-sheet:summary'),
  file: 'bottom-sheet',
  stage: 'bottom-sheet-stage',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const scroller = document.createElement('div');
    const spacer = document.createElement('div');
    const dock = document.createElement('div');
    const sheet = document.createElement('section');
    const handle = document.createElement('button');
    const title = document.createElement('h2');
    const list = document.createElement('ol');
    const data: BottomSheetData & FpsData = {
      heading: t('bottom-sheet:scene.heading'),
      cards: [
        t('bottom-sheet:scene.cards.schedule'),
        t('bottom-sheet:scene.cards.nearby'),
        t('bottom-sheet:scene.cards.recent'),
        t('bottom-sheet:scene.cards.saved'),
      ],
      caption: t('bottom-sheet:scene.caption'),
      fps: t('fps'),
    };
    const markers = [PEEK, 0, 0].map(() => {
      const marker = document.createElement('i');
      marker.className = 'bottom-sheet-marker';
      return marker;
    });
    scroller.className = 'bottom-sheet-scroller';
    spacer.className = 'bottom-sheet-spacer';
    dock.className = 'bottom-sheet-dock';
    sheet.className = 'bottom-sheet';
    handle.className = 'bottom-sheet-handle';
    handle.type = 'button';
    handle.setAttribute('aria-label', t('bottom-sheet:handle'));
    title.textContent = t('bottom-sheet:heading');
    list.append(
      ...STOPS.map((stop) => {
        const item = document.createElement('li');
        item.textContent = stop;
        return item;
      }),
    );
    sheet.append(...markers, handle, title, list);
    dock.append(sheet);
    scroller.append(spacer, dock);
    stage.style.setProperty('--overscroll', `${OVERSCROLL}px`);
    stage.append(canvas, scroller);
    // 멈춤점 마커는 시트 윗변에서 보이는 높이만큼 떨어진 곳에 두고, scroll-margin-top을 무대 높이로 준다.
    // 그러면 마커가 무대 바닥에 맞춰져 시트가 그 높이만큼 보인다.
    const layout = () => {
      const height = stage.clientHeight;
      const sheetHeight = height - GAP;
      const stops = [PEEK, Math.round(height / 2), sheetHeight];
      spacer.style.height = `${sheetHeight - PEEK}px`;
      dock.style.height = `${height + OVERSCROLL}px`;
      sheet.style.height = `${sheetHeight + OVERSCROLL}px`;
      markers.forEach((marker, i) => {
        marker.style.top = `${stops[i]}px`;
        marker.style.scrollMarginTop = `${height}px`;
      });
    };
    const toggle = () => {
      const max = scroller.scrollHeight - scroller.clientHeight;
      const open = scroller.scrollTop > max / 2;
      scroller.scrollTo({ top: open ? 0 : max, behavior: 'smooth' });
    };
    const fullrate = new Fullrate({
      driver,
      scrolls: { sheet: { element: scroller, onFrame: () => meter.frame() } },
      view: {
        canvas,
        data,
        load: async () =>
          withFps((await import('./bottom-sheet.draw')).view, {
            corner: 'top-right',
          }),
        worker: () =>
          new Worker(
            new URL('../workers/bottom-sheet.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    const observer = new ResizeObserver(layout);
    meter.driver(fullrate.driver);
    handle.addEventListener('click', toggle);
    observer.observe(stage);
    layout();
    return () => {
      observer.disconnect();
      handle.removeEventListener('click', toggle);
      fullrate.destroy();
      stage.style.removeProperty('--overscroll');
    };
  },
};

export { showcase };
