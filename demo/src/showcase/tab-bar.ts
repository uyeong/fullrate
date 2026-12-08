import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './tab-bar.css';

import type { Showcase } from '../types';
import type { TabBarData } from './tab-bar.draw';
import type { Frame } from 'fullrate';

const LABELS = ['홈', '검색', '알림', '내 정보'];
// 버튼마다 요소를 넣은 그룹 하나로 탭 바를 만든다. 탭하면 그 탭을 고르고,
// 끌면 알약이 손가락을 따라가다가 손을 뗀 자리에서 가까운 탭에 멈춘다.
// 버튼은 입력과 보조 기술을 맡고, 보이는 것은 모두 그리기 모듈이 그린다. 탭의 위치는 layout으로 받는다.
const showcase: Showcase = {
  group: '끌기 UI',
  order: 1,
  title: '탭 바',
  summary:
    '버튼마다 요소를 넣은 그룹 하나로 탭 바를 만든다. 탭하면 그 탭을 고르고, 끌면 선택 표시가 손가락을 따라가다가 손을 뗀 자리에서 가장 가까운 탭에 멈춘다.',
  file: 'tab-bar',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const bar = document.createElement('div');
    const buttons = LABELS.map((label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      return button;
    });
    const data: TabBarData = { labels: LABELS, selected: 0 };
    // 손을 뗀 자리를 탭 칸으로 바꿀 때 쓴다. 누를 때 받은 요소의 폭이다.
    let tabWidth = 1;
    bar.className = 'tab-bar';
    bar.append(...buttons);
    stage.append(canvas, bar);
    const select = (index: number) => {
      data.selected = Math.max(0, Math.min(LABELS.length - 1, index));
      buttons.forEach((button, i) =>
        button.toggleAttribute('aria-current', i === data.selected),
      );
      fullrate.post(data);
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          tabWidth = event.rect.width;
        }
        if (event.kind !== 'released') {
          continue;
        }
        if (event.tap) {
          select(Number(event.id));
          continue;
        }
        // 손을 뗀 자리에 속도를 조금 더해, 빠르게 밀면 한 칸 더 가게 한다.
        const thrown = event.offset.x + event.velocity.x * 0.08;
        select(data.selected + Math.round(thrown / tabWidth));
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { tabs: { axis: 'x', elements: buttons, onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./tab-bar.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/tab-bar.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    meter.driver(fullrate.driver);
    select(0);
    return () => fullrate.destroy();
  },
};

export { showcase };
