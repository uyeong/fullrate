import { Fullrate } from 'fullrate';

import type { BackdropData } from './backdrop.draw';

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
