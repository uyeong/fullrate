import { Fullrate } from 'fullrate';

import type { BackdropData } from './backdrop.draw';

// 사이트 배경이다. 입력 없이 그리기만 쓰므로 그룹이 없다. 120Hz 화면의 WebKit에서는 워커가 그리므로 배경도 120FPS로 흐른다.
function startBackdrop(canvas: HTMLCanvasElement | null) {
  if (!canvas) {
    return;
  }
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fullrate = new Fullrate({
    view: {
      canvas,
      load: async () => (await import('./backdrop.draw')).view,
      worker: () =>
        new Worker(new URL('./workers/backdrop.worker.ts', import.meta.url), {
          type: 'module',
        }),
    },
  });
  const sync = () => {
    const data: BackdropData = { still: motion.matches };
    fullrate.post(data);
  };
  sync();
  motion.addEventListener('change', sync);
}

export { startBackdrop };
