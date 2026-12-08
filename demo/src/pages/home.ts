import createQr from 'qrcode-generator';

import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';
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
  return `${origin}${location.pathname}${location.hash}`;
}

// 표준 방식으로 도는 데스크톱에서는 두 점이 같이 움직여, 차이를 볼 수 있는 기기로 옮겨 가게 한다.
function phonePanel() {
  const panel = element('aside', 'race-qr');
  const code = createQr(0, 'M');
  const url = phoneUrl();
  code.addData(url);
  code.make();
  panel.innerHTML = `${code.createSvgTag({ cellSize: 3, margin: 0, scalable: true })}<p>${t('home:qr.caption')}</p>`;
  panel.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  panel.setAttribute('aria-label', t('home:qr.label', { url }));
  return panel;
}

const HINT = {
  scroll: t('home:hint.scroll'),
  pointer: t('home:hint.pointer'),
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
      data: { fps: t('fps') },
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
    t('home:features.input.key'),
    t('home:features.input.title'),
    t('home:features.input.body'),
  ],
  [
    t('home:features.draw.key'),
    t('home:features.draw.title'),
    t('home:features.draw.body'),
  ],
  [
    t('home:features.compat.key'),
    t('home:features.compat.title'),
    t('home:features.compat.body'),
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
  title: t('home:title'),
  mount(root) {
    const hero = element(
      'section',
      'hero',
      `<h1>${t('home:headline')}</h1>
      <p class="lead">${t('home:lead')}</p>
      <div class="actions"><a class="button primary" href="#/usage">${t('home:actions.start')} <span aria-hidden="true">→</span></a><a class="button" href="#/showcase/tab-bar">${t('home:actions.showcase')}</a></div>`,
    );
    const stage = element(
      'div',
      'stage race',
      `<div class="race-label"><span><i class="legend-ring"></i>${t('home:legend.standard')}</span><span><i class="legend-dot"></i>fullrate</span></div>`,
    );
    const demoWindow = element(
      'div',
      'window',
      `<div class="window-bar"><span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="window-title">${t('home:windowTitle')}</span><span></span></div>`,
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
    landing.append(controls, demoWindow);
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
