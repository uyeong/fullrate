import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './image-viewer.css';

import type { Showcase } from '../types';

const showcase: Showcase = {
  group: '끌기 UI',
  order: 5,
  title: '이미지 전체 보기',
  summary:
    '무대보다 큰 그림을 한 손가락으로 두 축 모두 끈다. 손을 떼면 관성으로 미끄러지다가 범위를 넘은 만큼 고무줄처럼 돌아온다. 두 번 탭하면 누른 자리를 중심으로 1배와 2배를 오간다.',
  file: 'image-viewer',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = document.createElement('div');
    const hint = document.createElement('div');
    pad.className = 'image-viewer-pad';
    hint.className = 'image-viewer-hint';
    hint.textContent = '끌어서 둘러보고, 두 번 탭해 확대한다';
    stage.append(canvas, pad, hint);
    const fullrate = new Fullrate({
      driver,
      groups: {
        photo: { axis: 'both', elements: [pad], onFrame: () => meter.frame() },
      },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./image-viewer.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/image-viewer.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    meter.driver(fullrate.driver);
    // 그리기 모듈은 입력이나 post()가 있어야 처음 그린다. 넘길 값은 없지만 첫 화면을 그리려고 부른다.
    fullrate.post(null);
    return () => fullrate.destroy();
  },
};

export { showcase };
