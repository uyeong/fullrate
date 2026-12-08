import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
import { nearestDetent, STEP } from './notch-dial.rules';
import './notch-dial.css';

import type { FpsData } from '../fps';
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
  group: 'adjust',
  order: 2,
  title: t('notch-dial:title'),
  summary: t('notch-dial:summary'),
  file: 'notch-dial',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const knob = document.createElement('div');
    const readout = document.createElement('div');
    const output = document.createElement('output');
    const unit = document.createTextNode(t('notch-dial:unit', { count: 0 }));
    const data: NotchDialData & FpsData = {
      angle: 0,
      held: false,
      spin: 0,
      fps: t('fps'),
    };
    let center: Point = { x: 0, y: 0 };
    let radius = 1;
    let last = 0;
    knob.className = 'notch-dial-knob';
    readout.className = 'notch-dial-readout';
    output.textContent = '0';
    readout.append(output, unit);
    stage.append(canvas, knob, readout);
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
          radius = width / 2;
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
          const r2 = Math.max(dx * dx + dy * dy, (radius / 4) ** 2);
          data.spin = (dx * vy - dy * vx) / r2;
          data.held = false;
          data.angle = nearestDetent(data.angle) * STEP;
        }
      }
      const detent = nearestDetent(data.angle);
      output.textContent = String(detent);
      unit.data = t('notch-dial:unit', { count: detent });
      if (events.length > 0) {
        fullrate.post(data);
      }
    };
    const fullrate = new Fullrate({
      driver,
      groups: { dial: { axis: 'both', elements: [knob], onFrame } },
      view: {
        canvas,
        load: async () => withFps((await import('./notch-dial.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/notch-dial.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    fullrate.post(data);
    return () => fullrate.destroy();
  },
};

export { showcase };
