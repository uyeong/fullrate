import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './image-viewer.css';

import type { Showcase } from '../types';

const showcase: Showcase = {
  group: '끌기 UI',
  order: 5,
  title: '이미지 전체 보기',
  summary:
    '화면보다 큰 그림을 한 손가락으로 상하좌우로 끌어 둘러봅니다. 손을 떼면 그림이 관성으로 미끄러지고, 가장자리를 넘으면 고무줄처럼 되돌아옵니다. 두 번 탭하면 누른 자리를 중심으로 1배와 2배를 오갑니다.',
  file: 'image-viewer',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = document.createElement('div');
    const hint = document.createElement('div');
    pad.className = 'image-viewer-pad';
    hint.className = 'image-viewer-hint';
    hint.textContent = '끌어서 둘러보고, 두 번 탭해 확대합니다';
    stage.append(canvas, pad, hint);
    const fullrate = new Fullrate({
      driver,
      groups: {
        photo: { axis: 'both', elements: [pad], onFrame: () => meter.frame() },
      },
      view: {
        canvas,
        load: async () => withFps((await import('./image-viewer.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/image-viewer.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    // 그리기 모듈은 입력이나 post()가 있어야 처음 그린다. 넘길 값은 없지만 첫 화면을 그리려고 호출한다.
    fullrate.post(null);
    return () => fullrate.destroy();
  },
};

export { showcase };
