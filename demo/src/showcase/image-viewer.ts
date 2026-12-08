import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './image-viewer.css';

import type { FpsData } from '../fps';
import type { Showcase } from '../types';
import type { ImageViewerData } from './image-viewer.draw';

const showcase: Showcase = {
  group: 'drag',
  order: 5,
  title: t('image-viewer:title'),
  summary: t('image-viewer:summary'),
  file: 'image-viewer',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = document.createElement('div');
    const hint = document.createElement('div');
    const data: ImageViewerData & FpsData = { wheel: null, fps: t('fps') };
    pad.className = 'image-viewer-pad';
    hint.className = 'image-viewer-hint';
    hint.textContent = t('image-viewer:hint');
    stage.append(canvas, pad, hint);
    const fullrate = new Fullrate({
      driver,
      groups: {
        photo: {
          axis: 'both',
          pinch: true,
          elements: [pad],
          onFrame: () => meter.frame(),
        },
      },
      view: {
        canvas,
        load: async () => withFps((await import('./image-viewer.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/image-viewer.worker.ts', import.meta.url),
            { type: 'module' },
          ),
        data,
      },
    });
    // 트랙패드의 핀치는 브라우저가 ctrl을 누른 wheel 이벤트로 보낸다. 막지 않으면 페이지가 확대된다.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) {
        return;
      }
      event.preventDefault();
      const rect = pad.getBoundingClientRect();
      data.wheel = {
        seq: (data.wheel?.seq ?? 0) + 1,
        center: { x: event.clientX - rect.left, y: event.clientY - rect.top },
        factor: Math.exp(-event.deltaY / 100),
      };
      fullrate.post(data);
    };
    pad.addEventListener('wheel', onWheel, { passive: false });
    meter.driver(fullrate.driver);
    return () => {
      pad.removeEventListener('wheel', onWheel);
      fullrate.destroy();
    };
  },
};

export { showcase };
