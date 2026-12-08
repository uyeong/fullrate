import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './toggle.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { ToggleData } from './toggle.draw';
import type { Frame } from 'fullrate';

const ROWS = [
  {
    title: t('toggle:rows.lowPower.title'),
    description: t('toggle:rows.lowPower.description'),
    checked: false,
  },
  {
    title: t('toggle:rows.doNotDisturb.title'),
    description: t('toggle:rows.doNotDisturb.description'),
    checked: true,
  },
  {
    title: t('toggle:rows.autoBrightness.title'),
    description: t('toggle:rows.autoBrightness.description'),
    checked: false,
  },
];
// 손을 뗀 위치에 속도를 이만큼(초) 더해, 짧게 튕겨도 그 방향으로 넘어가게 한다.
const THROW_S = 0.1;
const showcase: Showcase = {
  group: 'adjust',
  order: 7,
  title: t('toggle:title'),
  summary: t('toggle:summary'),
  file: 'toggle',
  stage: 'toggle-stage',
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
    const data: ToggleData & FpsData = {
      checked: ROWS.map((row) => row.checked),
      fps: t('fps'),
    };
    list.className = 'toggle-list';
    hint.className = 'toggle-hint';
    hint.textContent = t('toggle:hint');
    stage.append(list, hint, canvas);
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
        const travel = Math.max(1, event.rect.width - event.rect.height);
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
        load: async () => withFps((await import('./toggle.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/toggle.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    buttons.forEach((button, i) => {
      button.setAttribute('aria-checked', String(data.checked[i]));
      button.addEventListener('click', onClick);
    });
    meter.driver(fullrate.driver);
    fullrate.post(data);
    return () => {
      buttons.forEach((button) => button.removeEventListener('click', onClick));
      fullrate.destroy();
    };
  },
};

export { showcase };
