import { Fullrate } from 'fullrate';

import { createMeter } from '../meter';

import type { Page } from '../types';
import type { FullrateConfig } from 'fullrate';

type Mode = NonNullable<FullrateConfig['driver']>;

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'auto', label: '자동' },
  { mode: 'scroll', label: '120Hz 기법' },
  { mode: 'pointer', label: '표준 방식' },
];
const STORAGE_KEY = 'fullrate-demo-driver';

// 고른 모드는 다시 열어도 남긴다. 저장된 값이 없거나 알 수 없으면 자동이다.
function savedMode(): Mode {
  const saved = localStorage.getItem(STORAGE_KEY);
  return MODES.some(({ mode }) => mode === saved) ? (saved as Mode) : 'auto';
}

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

// 같은 손가락을 두 방식으로 따라간다. 회색 고리는 보통 웹 페이지처럼 이벤트와 rAF로 DOM을 옮기고,
// 주황 점은 fullrate로 읽어 그리기 모듈이 그린다.
function race(stage: HTMLElement, driver: Mode, onFrame: () => void) {
  const canvas = element('canvas');
  const ring = element('div', 'base-dot');
  const hint = element(
    'div',
    'race-hint',
    '여기를 끌면 두 점이 손가락을 따라간다',
  );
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
      load: async () => (await import('./home.draw')).view,
      worker: () =>
        new Worker(new URL('../workers/home.worker.ts', import.meta.url), {
          type: 'module',
        }),
    },
  });
  return {
    driver: fullrate.driver,
    destroy() {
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

const home: Page = {
  title: '홈',
  mount(root) {
    const hero = element(
      'section',
      'hero',
      `<h1>손끝을<br><em>120Hz</em>로</h1>
      <p class="lead">iOS Safari는 JavaScript로 움직이는 화면을 1초에 60번만 그린다. fullrate는 120Hz 화면에서 손가락 위치를 1초에 최대 120번 읽고, 같은 빠르기로 그린다. 다른 브라우저에서는 표준 방식을 그대로 쓴다.</p>`,
    );
    const stage = element(
      'div',
      'stage race',
      `<div class="race-label"><span><i style="border:2px solid var(--base)"></i>기본 방식(rAF)</span><span><i style="background:var(--accent)"></i>fullrate</span></div>`,
    );
    const note = element(
      'p',
      'lead',
      '회색 고리는 rAF와 DOM으로, 주황 점은 fullrate로 그린다. Apple의 WebKit은 rAF를 60FPS로 묶으므로, 120Hz 화면의 iPhone에서는 두 점의 빠르기 차이가 드러난다. 표준 방식을 고르면 fullrate도 120Hz 기법을 쓰지 않으므로, 두 방식을 바꿔 가며 손맛을 비교할 수 있다.',
    );
    const modes = element('div', 'modes');
    const buttons = MODES.map(({ mode, label }) => {
      const button = element('button', '', label);
      button.type = 'button';
      button.dataset.mode = mode;
      return button;
    });
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', '드라이버');
    modes.append(...buttons);
    const cards = element(
      'section',
      'cards',
      `<article class="card"><h3>120Hz로 읽는다</h3><p>Apple의 WebKit에서는 투명한 스크롤 영역을 겹쳐 두고, 스크롤 위치를 vsync에 맞춰 읽는다.</p></article>
      <article class="card"><h3>120FPS로 그린다</h3><p>그리기 모듈을 워커의 OffscreenCanvas에서 돌린다. 이 프레임은 메인 스레드의 렌더링을 기다리지 않는다.</p></article>
      <article class="card"><h3>인터페이스는 하나</h3><p>만들 때 환경을 보고 구현을 고른다. 다른 브라우저에서는 포인터 이벤트와 rAF를 그대로 쓴다.</p></article>`,
    );
    const actions = element(
      'div',
      'actions',
      `<a class="button primary" href="#/usage">사용법 보기</a><a class="button" href="#/showcase/tab-bar">쇼케이스 보기</a>`,
    );
    root.append(hero, modes, stage, note, cards, actions);
    const meter = createMeter(hero);
    let demo = race(stage, savedMode(), () => meter.frame());
    // 모드를 바꾸면 그 드라이버로 Fullrate를 새로 만든다. driver는 실행 중에 바꿀 수 없기 때문이다.
    const start = (mode: Mode) => {
      demo.destroy();
      demo = race(stage, mode, () => meter.frame());
      localStorage.setItem(STORAGE_KEY, mode);
      show(mode);
    };
    const show = (mode: Mode) => {
      meter.driver(demo.driver);
      for (const button of buttons) {
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.mode === mode),
        );
      }
    };
    const onPick = (event: MouseEvent) => {
      const mode = (event.target as HTMLElement).closest('button')?.dataset
        .mode;
      if (mode) {
        start(mode as Mode);
      }
    };
    modes.addEventListener('click', onPick);
    show(savedMode());
    return () => {
      modes.removeEventListener('click', onPick);
      demo.destroy();
      meter.destroy();
    };
  },
};

export { home };
