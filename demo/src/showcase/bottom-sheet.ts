import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './bottom-sheet.css';

import type { Showcase } from '../types';

// 시트가 보이는 높이(px). 가장 작은 값이 맨 아래 멈춤점이다.
const PEEK = 96;
// 펼쳤을 때 시트 위에 남기는 틈. 그린 횟수 배지가 이 틈에 보인다.
const GAP = 48;
// 끝까지 펼친 뒤 더 당기면 바운스가 내용을 밀어 올린다. 시트를 무대 아래로 이만큼 더 늘려 두어 시트 아래가 비지 않게 한다.
// 스크롤 영역도 같은 만큼 길게 만들어, 스크롤할 수 있는 거리는 그대로 둔다.
const OVERSCROLL = 240;
const STOPS = [
  '정류장 1 시청 앞',
  '정류장 2 중앙 시장',
  '정류장 3 도서관',
  '정류장 4 강변 공원',
  '정류장 5 미술관',
  '정류장 6 기차역',
];
// 시트는 스와이프 Sheet 지침의 구조를 따른다. 무대를 덮은 스크롤 영역에 scroll snap을 걸고, 사용자는 이 영역을 스크롤한다.
// 그래서 끌기, 관성, 스냅, 바운스는 모두 브라우저가 처리하고 JavaScript는 터치를 다루지 않는다.
// fullrate는 이 스크롤 위치를 화면 주사율대로 읽고, 그리기 모듈이 시트를 따라가는 뒤 화면 효과를 그린다.
const showcase: Showcase = {
  group: '끌기 UI',
  order: 2,
  title: '바텀 시트',
  summary:
    '시트는 네이티브 scroll snap으로 움직이고, 시트를 따라 뒤 화면이 물러나는 효과는 fullrate가 시트 스크롤 위치를 읽어 그린다. 끌기, 관성, 스냅, 바운스는 브라우저가 처리한다. 손잡이를 누르면 접힘과 펼침을 오간다.',
  file: 'bottom-sheet',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const scroller = document.createElement('div');
    const spacer = document.createElement('div');
    const dock = document.createElement('div');
    const sheet = document.createElement('section');
    const handle = document.createElement('button');
    const title = document.createElement('h2');
    const list = document.createElement('ol');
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
    handle.setAttribute('aria-label', '시트 펼치기와 접기');
    title.textContent = '이번 정류장';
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
    stage.classList.add('bottom-sheet-stage');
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
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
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
      stage.classList.remove('bottom-sheet-stage');
      stage.style.removeProperty('--overscroll');
    };
  },
};

export { showcase };
