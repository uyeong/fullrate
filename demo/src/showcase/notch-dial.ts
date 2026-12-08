import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { nearestDetent, STEP } from './notch-dial.draw';
import './notch-dial.css';

import type { Showcase } from '../types';
import type { NotchDialData } from './notch-dial.draw';
import type { Frame, Point } from 'fullrate';

function angleAt(point: Point, center: Point) {
  return Math.atan2(point.x - center.x, center.y - point.y);
}

// atan2는 ±π에서 값이 뒤집힌다. 샘플 사이의 차이를 -π와 π 사이로 접어, 여러 바퀴를 돌아도 각도가 이어지게 한다.
function unwrap(delta: number) {
  return delta - Math.round(delta / (Math.PI * 2)) * Math.PI * 2;
}

const showcase: Showcase = {
  group: '값 조절',
  order: 2,
  title: '노치 다이얼',
  summary:
    '둥근 다이얼을 손가락으로 돌린다. 끄는 동안에는 다이얼이 손가락 각도를 그대로 따라가고, 손을 떼면 한 바퀴를 12칸으로 나눈 노치 가운데 가장 가까운 칸으로 돌아간다. 여러 바퀴를 돌면 그만큼 칸 수가 쌓인다.',
  file: 'notch-dial',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const knob = document.createElement('div');
    const readout = document.createElement('div');
    const output = document.createElement('output');
    const data: NotchDialData = {
      knob: { x: 0, y: 0, radius: 0 },
      angle: 0,
      held: false,
      spin: 0,
    };
    let center: Point = { x: 0, y: 0 };
    let last = 0;
    knob.className = 'notch-dial-knob';
    readout.className = 'notch-dial-readout';
    output.textContent = '0';
    readout.append(output, '칸');
    stage.append(canvas, knob, readout);
    const measure = () => {
      const origin = stage.getBoundingClientRect();
      const rect = knob.getBoundingClientRect();
      data.knob = {
        x: rect.left - origin.left + rect.width / 2,
        y: rect.top - origin.top + rect.height / 2,
        radius: rect.width / 2,
      };
    };
    const follow = (point: Point) => {
      const angle = angleAt(point, center);
      data.angle += unwrap(angle - last);
      last = angle;
    };
    const onFrame = ({ events }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          const { x, y, width, height } = event.rect;
          center = { x: x + width / 2, y: y + height / 2 };
          last = angleAt(event.point, center);
          data.held = true;
          continue;
        }
        follow(event.point);
        if (event.kind === 'released' || event.kind === 'cancelled') {
          const dx = event.point.x - center.x;
          const dy = event.point.y - center.y;
          const { x: vx, y: vy } = event.velocity;
          // 접선 방향 속도만 회전에 쓴다. 중심 가까이에서 떼면 각속도가 너무 커지므로 반지름의 1/4로 아래를 막는다.
          const r2 = Math.max(dx * dx + dy * dy, (data.knob.radius / 4) ** 2);
          data.spin = (dx * vy - dy * vx) / r2;
          data.held = false;
          data.angle = nearestDetent(data.angle) * STEP;
        }
      }
      output.textContent = String(nearestDetent(data.angle));
      if (events.length > 0) {
        fullrate.post(data);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { dial: { axis: 'both', elements: [knob], onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./notch-dial.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/notch-dial.worker.ts', import.meta.url),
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
    };
  },
};

export { showcase };
