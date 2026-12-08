import type { Meter } from './types';

// 입력 프레임 수와 rAF 수를 1초마다 보여 준다.
// Apple의 WebKit에서는 rAF가 60/s에 묶여 있어도 입력 프레임은 120/s까지 오르는 차이를 볼 수 있다.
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
    framesLabel.textContent = `입력 프레임 ${frames}/s`;
    rafLabel.textContent = `rAF ${rafs}/s`;
    frames = 0;
    rafs = 0;
  }, 1000);
  view.className = 'meter';
  driverLabel.className = 'meter-driver';
  framesLabel.textContent = '입력 프레임 0/s';
  rafLabel.textContent = 'rAF 0/s';
  view.append(driverLabel, framesLabel, rafLabel);
  root.append(view);
  raf = requestAnimationFrame(loop);
  return {
    frame() {
      frames += 1;
    },
    driver(kind) {
      driverLabel.textContent = `${kind} 드라이버`;
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      view.remove();
    },
  };
}

export { createMeter };
