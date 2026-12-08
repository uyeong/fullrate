import { t } from './i18n';
import { savedMode } from './modes';

import type { Meter } from './types';

function createMeter(root: HTMLElement): Meter & { destroy(): void } {
  const view = document.createElement('div');
  const driverLabel = document.createElement('span');
  const framesLabel = document.createElement('span');
  const rafLabel = document.createElement('span');
  let frames = 0;
  let rafs = 0;
  let raf = 0;
  const loop = () => {
    rafs += 1;
    raf = requestAnimationFrame(loop);
  };
  const timer = setInterval(() => {
    framesLabel.textContent = t('meter.frames', { value: frames });
    rafLabel.textContent = t('meter.rafs', { value: rafs });
    frames = 0;
    rafs = 0;
  }, 1000);
  view.className = 'meter';
  driverLabel.className = 'meter-driver';
  framesLabel.textContent = t('meter.frames', { value: 0 });
  rafLabel.textContent = t('meter.rafs', { value: 0 });
  framesLabel.title = t('meter.framesTitle');
  rafLabel.title = t('meter.rafsTitle');
  view.append(driverLabel, framesLabel, rafLabel);
  root.append(view);
  raf = requestAnimationFrame(loop);
  return {
    frame() {
      frames += 1;
    },
    driver(kind) {
      driverLabel.textContent =
        savedMode() === 'auto'
          ? t('meter.auto', { driver: t(`modes.${kind}`) })
          : t(`meter.running.${kind}`);
      driverLabel.title = t('meter.driver', { kind });
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      view.remove();
    },
  };
}

export { createMeter };
