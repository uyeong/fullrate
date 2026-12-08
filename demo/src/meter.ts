import { savedMode } from './modes';

import type { Meter } from './types';

// 칩에는 식별자(scroll, pointer) 대신 모드 버튼과 같은 이름을 쓴다. 자동이면 실제로 고른 결과를 함께 보여 준다.
const DRIVER_LABEL: Record<string, string> = {
  scroll: '120Hz 기법',
  pointer: '표준 방식',
};

// 입력 프레임 수와 rAF 수를 1초마다 보여 준다.
// Apple의 WebKit에서는 rAF가 60/s에 묶여 있어도 입력 프레임은 120/s까지 오르는 차이를 볼 수 있다.
// 받침이 있으면 '으로', 없거나 ㄹ 받침이면 '로'를 붙인다.
function particleOf(word: string) {
  const code = (word.at(-1) ?? '').charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) {
    return '로';
  }
  const final = code % 28;
  return final === 0 || final === 8 ? '로' : '으로';
}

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
    rafLabel.textContent = `화면 갱신 ${rafs}/s`;
    frames = 0;
    rafs = 0;
  }, 1000);
  view.className = 'meter';
  driverLabel.className = 'meter-driver';
  framesLabel.textContent = '입력 프레임 0/s';
  rafLabel.textContent = '화면 갱신 0/s';
  framesLabel.title = 'fullrate가 1초에 보낸 입력 프레임 수';
  rafLabel.title = '브라우저가 1초에 화면을 갱신한 횟수(requestAnimationFrame)';
  view.append(driverLabel, framesLabel, rafLabel);
  root.append(view);
  raf = requestAnimationFrame(loop);
  return {
    frame() {
      frames += 1;
    },
    driver(kind) {
      const label = DRIVER_LABEL[kind] ?? kind;
      driverLabel.textContent =
        savedMode() === 'auto'
          ? `자동: ${label}`
          : `${label}${particleOf(label)} 동작 중`;
      driverLabel.title = `${kind} 드라이버`;
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      view.remove();
    },
  };
}

export { createMeter };
