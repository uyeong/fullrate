import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './toggle.css';

import type { Showcase } from '../types';
import type { ToggleData } from './toggle.draw';
import type { Frame } from 'fullrate';

const ROWS = [
  {
    title: '저전력 모드',
    description: '화면 밝기와 백그라운드 작업을 줄여 배터리를 아낀다.',
    checked: false,
  },
  {
    title: '방해 금지',
    description: '알림 소리와 진동을 잠시 멈춘다.',
    checked: true,
  },
  {
    title: '자동 밝기',
    description: '주변 빛에 맞춰 화면 밝기를 바꾼다.',
    checked: false,
  },
];
// 손을 뗀 위치에 속도를 이만큼(초) 더해, 짧게 튕겨도 그 방향으로 넘어가게 한다.
const THROW_S = 0.1;
// 스위치마다 요소를 넣은 그룹 하나로 설정 목록을 만든다. 상태는 click으로만 바꾸므로
// 탭과 키보드(Space, Enter)가 같은 길을 지나고, 끌기만 손을 뗄 때 직접 정한다.
const showcase: Showcase = {
  group: '값 조절',
  order: 7,
  title: '토글 스위치',
  summary:
    '스위치마다 요소를 넣은 그룹 하나로 설정 목록을 만든다. 탭하면 상태가 바뀌고, 손잡이를 끌면 손가락을 따라가다가 손을 뗀 자리에서 가까운 쪽이나 튕긴 쪽으로 넘어간다. 탭과 키보드는 같은 click으로 상태를 바꾼다.',
  file: 'toggle',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const list = document.createElement('ul');
    const hint = document.createElement('p');
    const buttons = ROWS.map((row, i) => {
      const item = document.createElement('li');
      const text = document.createElement('div');
      const title = document.createElement('span');
      const description = document.createElement('span');
      const button = document.createElement('button');
      title.id = `toggle-title-${i}`;
      title.className = 'toggle-title';
      title.textContent = row.title;
      description.id = `toggle-description-${i}`;
      description.className = 'toggle-description';
      description.textContent = row.description;
      button.type = 'button';
      button.setAttribute('role', 'switch');
      button.setAttribute('aria-labelledby', title.id);
      button.setAttribute('aria-describedby', description.id);
      text.append(title, description);
      item.append(text, button);
      list.append(item);
      return button;
    });
    const data: ToggleData = {
      switches: [],
      checked: ROWS.map((row) => row.checked),
    };
    list.className = 'toggle-list';
    hint.className = 'toggle-hint';
    hint.textContent =
      '탭하거나 손잡이를 끌어 바꾼다. 키보드에서는 Tab으로 옮겨 Space로 바꾼다.';
    stage.classList.add('toggle-stage');
    stage.append(list, hint, canvas);
    const measure = () => {
      const origin = stage.getBoundingClientRect();
      data.switches = buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          x: rect.left - origin.left,
          y: rect.top - origin.top,
          width: rect.width,
          height: rect.height,
        };
      });
    };
    const set = (index: number, checked: boolean) => {
      data.checked[index] = checked;
      buttons[index].setAttribute('aria-checked', String(checked));
      fullrate.post(data);
    };
    const onClick = (event: MouseEvent) => {
      const index = buttons.indexOf(event.currentTarget as HTMLButtonElement);
      set(index, !data.checked[index]);
    };
    // 탭은 뒤따르는 click이 바꾸므로 여기서는 끌기만 다룬다.
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind !== 'released' || event.tap) {
          continue;
        }
        const index = Number(event.id);
        const rect = data.switches[index];
        const travel = Math.max(1, rect.width - rect.height);
        const start = data.checked[index] ? 1 : 0;
        const thrown =
          start + (event.offset.x + event.velocity.x * THROW_S) / travel;
        set(index, thrown >= 0.5);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { toggles: { axis: 'x', elements: buttons, onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./toggle.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/toggle.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    const observer = new ResizeObserver(() => {
      measure();
      fullrate.post(data);
    });
    buttons.forEach((button, i) => {
      button.setAttribute('aria-checked', String(data.checked[i]));
      button.addEventListener('click', onClick);
    });
    meter.driver(fullrate.driver);
    observer.observe(stage);
    measure();
    fullrate.post(data);
    return () => {
      observer.disconnect();
      buttons.forEach((button) => button.removeEventListener('click', onClick));
      fullrate.destroy();
      stage.classList.remove('toggle-stage');
    };
  },
};

export { showcase };
