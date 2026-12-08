import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { COUNT, INITIAL, label } from './wheel-picker.rules';
import './wheel-picker.css';

import type { Showcase } from '../types';
import type { WheelPickerData } from './wheel-picker.draw';

// 휠을 세로로 끌어 시각을 고른다. 손을 떼면 속도로 멈출 자리를 내다보고 감속하다가 항목에 맞춰 선다.
// 끌기와 움직임은 그리기 모듈이 맡고, 메인 스레드는 그리기 모듈이 emit()한 항목으로 글자와 aria 값만 바꾼다.
const showcase: Showcase = {
  group: '값 조절',
  order: 3,
  title: '휠 피커',
  summary:
    '세로로 끌어 시각을 고르는 휠 피커다. 손을 떼면 그 순간의 속도로 멈출 자리를 계산하고, 감속하다가 항목 하나에 맞춰 선다. 움직이는 도중에 누르면 그 자리에서 멈추고, 항목을 탭하면 그 항목까지 돈다.',
  file: 'wheel-picker',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const readout = document.createElement('p');
    const value = document.createElement('strong');
    const wheel = document.createElement('div');
    const data: WheelPickerData = { steps: 0, at: 0 };
    readout.className = 'wheel-picker-readout';
    readout.append('선택한 시각', value);
    wheel.className = 'wheel-picker';
    wheel.tabIndex = 0;
    wheel.setAttribute('role', 'slider');
    wheel.setAttribute('aria-label', '시');
    wheel.setAttribute('aria-valuemin', '0');
    wheel.setAttribute('aria-valuemax', String(COUNT - 1));
    stage.append(canvas, readout, wheel);
    const show = (index: number) => {
      value.textContent = `${label(index)}시`;
      wheel.setAttribute('aria-valuenow', String(index));
    };
    // 키를 누른 시각을 함께 보내, 그리기 모듈이 그 시각의 위치에서 다음 항목으로 가게 한다.
    const onKey = (event: KeyboardEvent) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) {
        return;
      }
      event.preventDefault();
      data.steps += step;
      data.at = performance.now();
      fullrate.post(data);
    };
    const fullrate = new Fullrate({
      driver,
      groups: {
        wheel: { axis: 'y', elements: [wheel], onFrame: () => meter.frame() },
      },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./wheel-picker.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/wheel-picker.worker.ts', import.meta.url),
            { type: 'module' },
          ),
        onMessage: (index) => show(index as number),
      },
    });
    meter.driver(fullrate.driver);
    wheel.addEventListener('keydown', onKey);
    show(INITIAL);
    return () => {
      wheel.removeEventListener('keydown', onKey);
      fullrate.destroy();
    };
  },
};

export { showcase };
