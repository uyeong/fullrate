import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './image-viewer.css';

import type { Showcase } from '../types';
import type { ImageViewerData } from './image-viewer.draw';

const showcase: Showcase = {
  group: '끌기 UI',
  order: 5,
  title: '이미지 크게 보기',
  summary:
    '화면보다 큰 그림을 상하좌우로 끌어 둘러봅니다. 손을 떼면 그림이 관성으로 미끄러지고, 가장자리를 넘으면 고무줄처럼 되돌아옵니다. 두 손가락을 벌리거나 오므리면 그 자리를 중심으로 확대하거나 축소합니다. 두 번 탭하면 1배와 2배를 오갑니다. 트랙패드에서는 핀치로 확대합니다.',
  file: 'image-viewer',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = document.createElement('div');
    const hint = document.createElement('div');
    const data: ImageViewerData = { wheel: null };
    pad.className = 'image-viewer-pad';
    hint.className = 'image-viewer-hint';
    hint.textContent = '끌어서 둘러보고, 핀치나 두 번 탭으로 확대합니다';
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
