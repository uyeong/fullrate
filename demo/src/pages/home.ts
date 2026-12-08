import createQr from 'qrcode-generator';

import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { createMeter } from '../meter';
import { createModeSwitch, savedMode } from '../modes';

import type { Mode } from '../modes';
import type { Page } from '../types';

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  html = '',
) {
  const el = document.createElement(tag);
  el.className = className;
  el.innerHTML = html;
  return el;
}

function phoneUrl() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const origin =
    local && __DEMO_LAN_ORIGIN__ ? __DEMO_LAN_ORIGIN__ : location.origin;
  return `${origin}/${location.hash}`;
}

// 표준 방식으로 도는 데스크톱에서는 두 점이 같이 움직여, 차이를 볼 수 있는 기기로 옮겨 가게 한다.
function phonePanel() {
  const panel = element('aside', 'race-qr');
  const code = createQr(0, 'M');
  const url = phoneUrl();
  code.addData(url);
  code.make();
  panel.innerHTML = `${code.createSvgTag({ cellSize: 3, margin: 0, scalable: true })}<p>iPhone 카메라로 찍으면 이 화면이 열린다</p>`;
  panel.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  panel.setAttribute('aria-label', `iPhone에서 열기: ${url}`);
  return panel;
}

const HINT = {
  scroll:
    '여기를 끌어 본다. 120Hz 화면에서는 초록 점이 회색 고리보다 먼저 손가락에 닿는다.',
  pointer:
    '이 브라우저는 표준 방식으로도 화면 주사율대로 그리므로 두 점이 같이 움직인다. 차이는 iPhone에서 보인다.',
};

function race(stage: HTMLElement, driver: Mode, onFrame: () => void) {
  const canvas = element('canvas');
  const ring = element('div', 'base-dot');
  const hint = element('div', 'race-hint');
  let target: { x: number; y: number } | null = null;
  let raf = 0;
  const follow = (x: number, y: number) => {
    const rect = stage.getBoundingClientRect();
    target = { x: x - rect.left, y: y - rect.top };
    hint.remove();
  };
  const onPointer = (event: PointerEvent) =>
    follow(event.clientX, event.clientY);
  const onTouch = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (touch) {
      follow(touch.clientX, touch.clientY);
    }
  };
  const loop = () => {
    if (target) {
      ring.style.opacity = '1';
      ring.style.transform = `translate(${target.x}px, ${target.y}px)`;
    }
    raf = requestAnimationFrame(loop);
  };
  stage.append(canvas, ring, hint);
  stage.addEventListener('pointermove', onPointer);
  stage.addEventListener('touchmove', onTouch, { passive: true });
  raf = requestAnimationFrame(loop);
  const fullrate = new Fullrate({
    driver,
    groups: { trail: { elements: [stage], onFrame } },
    view: {
      canvas,
      load: async () => withFps((await import('./home.draw')).view),
      worker: () =>
        new Worker(new URL('../workers/home.worker.ts', import.meta.url), {
          type: 'module',
        }),
    },
  });
  const panel =
    fullrate.driver === 'pointer' &&
    window.matchMedia('(pointer: fine)').matches
      ? phonePanel()
      : null;
  hint.textContent = HINT[fullrate.driver];
  canvas.setAttribute('aria-hidden', 'true');
  if (panel) {
    stage.append(panel);
  }
  return {
    driver: fullrate.driver,
    destroy() {
      panel?.remove();
      cancelAnimationFrame(raf);
      stage.removeEventListener('pointermove', onPointer);
      stage.removeEventListener('touchmove', onTouch);
      fullrate.destroy();
      canvas.remove();
      ring.remove();
      hint.remove();
    },
  };
}

const FEATURES = [
  [
    '입력',
    '입력을 화면 주사율로 받는다',
    '끄는 손가락의 위치와 속도를 화면이 바뀔 때마다 받는다. 탭인지 끌기인지도 fullrate가 구분해 준다.',
  ],
  [
    '그리기',
    '그리기도 화면 주사율로 보인다',
    '캔버스에 그리면 120Hz 화면의 iPhone에서도 1초에 120번까지 화면이 바뀐다.',
  ],
  [
    '호환',
    '브라우저마다 따로 쓰지 않는다',
    '브라우저마다 코드를 나누지 않아도 된다. 어떤 방식으로 돌지는 fullrate가 환경을 보고 고른다.',
  ],
];

function features() {
  const section = element('section', 'features');
  for (const [key, title, body] of FEATURES) {
    section.append(
      element(
        'article',
        'feature',
        `<kbd>${key}</kbd><h2>${title}</h2><p>${body}</p>`,
      ),
    );
  }
  return section;
}

const home: Page = {
  title: '홈',
  mount(root) {
    const hero = element(
      'section',
      'hero',
      `<h1>손끝을 <em>120Hz</em>로</h1>
      <p class="lead">iOS Safari는 JavaScript로 움직이는 화면을 1초에 60번만 그린다. fullrate는 120Hz 화면에서도 손가락을 따라가는 UI를 화면 주사율 그대로 그릴 수 있도록 도와준다. 다른 브라우저에서는 표준 방식을 따라 호환성을 지킨다.</p>
      <div class="actions"><a class="button primary" href="#/usage">시작하기 <span aria-hidden="true">→</span></a><a class="button" href="#/showcase/tab-bar">쇼케이스 보기</a></div>`,
    );
    const stage = element(
      'div',
      'stage race',
      `<div class="race-label"><span><i class="legend-ring"></i>기본 방식(rAF와 DOM)</span><span><i class="legend-dot"></i>fullrate</span></div>`,
    );
    const demoWindow = element(
      'div',
      'window',
      '<div class="window-bar"><span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="window-title">손가락 따라가기</span><span></span></div>',
    );
    const note = element(
      'p',
      'note',
      '같은 손가락을 두 방식으로 따라간다. Apple의 WebKit은 rAF를 60FPS로 묶으므로, 120Hz 화면의 iPhone에서 두 점의 빠르기 차이가 드러난다. 동작 방식을 표준 방식으로 바꾸면 fullrate도 120Hz 기법을 쓰지 않는다.',
    );
    const landing = element('section', 'landing-demo');
    // 모드를 바꾸면 그 드라이버로 Fullrate를 새로 만든다. driver는 실행 중에 바꿀 수 없기 때문이다.
    const modes = createModeSwitch((mode: Mode) => {
      demo.destroy();
      demo = race(stage, mode, () => meter.frame());
      meter.driver(demo.driver);
    });
    const controls = element('div', 'controls');
    controls.append(modes.element);
    demoWindow.append(stage);
    landing.append(controls, demoWindow, note);
    root.append(hero, landing, features());
    const meter = createMeter(controls);
    let demo = race(stage, savedMode(), () => meter.frame());
    meter.driver(demo.driver);
    return () => {
      demo.destroy();
      modes.destroy();
      meter.destroy();
    };
  },
};

export { home };
