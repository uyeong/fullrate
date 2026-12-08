import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Fullrate } from '../../index';

import type { Frame, FullrateConfig, FullrateEvent } from '../../index';

const FAKED = [
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'performance',
] as const;
const FRAME_MS = 16;
// 120Hz 화면 한 프레임(8.33ms)이 지나면 그 사이에 읽은 값이 프레임에 담긴다.
const DISPLAY_FRAME_MS = 10;
const scrolls = new WeakMap<Element, { left: number; top: number }>();
const descriptors = [
  'scrollLeft',
  'scrollTop',
  'scrollWidth',
  'scrollHeight',
].map(
  (name) =>
    [name, Object.getOwnPropertyDescriptor(Element.prototype, name)] as const,
);

// jsdom에는 스크롤이 없다. 스크롤 위치를 저장만 하는 가짜로 바꿔, 테스트가 브라우저 대신 스크롤을 움직인다.
// 스크롤 영역은 아주 크다고 보고, 끝단은 위치가 0일 때만 생긴다.
function fakeScrolling() {
  const position = (el: Element) => scrolls.get(el) ?? { left: 0, top: 0 };
  const define = (
    name: string,
    get: (el: Element) => number,
    set?: (el: Element, value: number) => void,
  ) =>
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      get() {
        return get(this);
      },
      set(value: number) {
        set?.(this, value);
      },
    });
  define(
    'scrollLeft',
    (el) => position(el).left,
    (el, left) => scrolls.set(el, { ...position(el), left }),
  );
  define(
    'scrollTop',
    (el) => position(el).top,
    (el, top) => scrolls.set(el, { ...position(el), top }),
  );
  define('scrollWidth', () => 1e9);
  define('scrollHeight', () => 1e9);
}

// MessageChannel은 가짜 타이머가 바꾸지 못한다. 같은 일을 setTimeout(0)으로 하는 가짜로 바꾼다.
class FakeChannel {
  readonly port1 = { onmessage: null as (() => void) | null, close() {} };
  readonly port2 = {
    postMessage: () => setTimeout(() => this.port1.onmessage?.(), 0),
  };
}

function element() {
  const el = document.createElement('div');
  document.body.append(el);
  return el;
}

function overlayOf(el: HTMLElement) {
  const overlay = el.querySelector<HTMLElement>('[data-fullrate-overlay]');
  if (!overlay) {
    throw new Error('오버레이가 없다.');
  }
  return overlay;
}

function touch(type: string, target: HTMLElement, x: number, y: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier: 0, clientX: x, clientY: y };
  const ended = type === 'touchend' || type === 'touchcancel';
  Object.defineProperty(event, 'touches', { value: ended ? [] : [point] });
  Object.defineProperty(event, 'changedTouches', { value: [point] });
  target.dispatchEvent(event);
}

// 브라우저가 스크롤한 것처럼, 손가락이 움직인 거리(CSS 픽셀)만큼 스크롤 위치를 옮긴다.
// 손가락이 오른쪽과 아래로 가면 스크롤 위치는 줄어든다.
function scrollBy(overlay: HTMLElement, dx: number, dy: number) {
  const dpr = window.devicePixelRatio || 1;
  overlay.scrollLeft -= dx * dpr;
  overlay.scrollTop -= dy * dpr;
  overlay.dispatchEvent(new Event('scroll'));
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
}

function setup(config: FullrateConfig = {}, axis: 'x' | 'y' | 'both' = 'x') {
  const el = element();
  const frames: Frame[] = [];
  const fullrate = new Fullrate({
    driver: 'scroll',
    ...config,
    groups: {
      tabs: {
        axis,
        elements: [{ element: el, id: 'tab' }],
        onFrame: (frame) => {
          frames.push(frame);
        },
      },
    },
  });
  const events = (): FullrateEvent[] => frames.flatMap((frame) => frame.events);
  const last = () => events().at(-1);
  return { fullrate, el, overlay: overlayOf(el), frames, events, last };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
  vi.stubGlobal('MessageChannel', FakeChannel);
  fakeScrolling();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) {
      Object.defineProperty(Element.prototype, name, descriptor);
    }
  }
  document.body.replaceChildren();
});

describe('scroll 드라이버: 스크롤 위치로 손가락을 읽는다', () => {
  it('터치 이벤트 사이에도 스크롤 위치가 바뀌면 바로 읽어 알린다', () => {
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 50);
    advance(FRAME_MS);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 30, y: 0 } });
    // 다음 터치 이벤트가 오기 전에 브라우저가 10px 더 스크롤했다.
    scrollBy(overlay, 10, 0);
    advance(DISPLAY_FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 40, y: 0 } });
  });
  it('터치 슬롭만큼 늦게 시작한 스크롤을 손가락 거리로 보정한다', () => {
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 50);
    advance(FRAME_MS);
    // 손가락이 12px 움직였지만 브라우저는 아직 스크롤하지 않았다.
    touch('touchmove', overlay, 112, 50);
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 12, y: 0 } });
    // 손가락은 20px, 스크롤은 8px이다. 차이 12px을 보정값으로 잡는다.
    scrollBy(overlay, 8, 0);
    touch('touchmove', overlay, 120, 50);
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 20, y: 0 } });
    scrollBy(overlay, 10, 0);
    advance(DISPLAY_FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 30, y: 0 } });
  });
  it('스크롤 영역 끝에 닿으면 손가락 위치를 따른다', () => {
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    overlay.scrollLeft = 0;
    touch('touchmove', overlay, 900, 50);
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'moved', offset: { x: 800, y: 0 } });
  });
  it('기기 픽셀 단위로 읽어, offset이 소수일 수 있다', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 10, 0);
    touch('touchmove', overlay, 110, 50);
    advance(FRAME_MS);
    // 스크롤 위치가 1 줄면 손가락은 1/3 CSS 픽셀 움직인 것이다.
    overlay.scrollLeft -= 1;
    advance(DISPLAY_FRAME_MS);
    expect(last()?.offset.x).toBeCloseTo(10 + 1 / 3);
  });
  it('스크롤 위치가 그대로면 moved를 보내지 않는다', () => {
    const { overlay, events } = setup();
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    const moved = events().filter((event) => event.kind === 'moved').length;
    advance(200);
    expect(events().filter((event) => event.kind === 'moved')).toHaveLength(
      moved,
    );
  });
  it('손을 떼면 그 위치를 released로 알린다', () => {
    const { overlay, events } = setup();
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    touch('touchend', overlay, 130, 50);
    advance(FRAME_MS);
    expect(events().find((event) => event.kind === 'released')).toMatchObject({
      id: 'tab',
      offset: { x: 30, y: 0 },
      tap: false,
    });
  });
  it('브라우저가 터치를 가져가면 cancelled를 알린다', () => {
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 50);
    advance(FRAME_MS);
    touch('touchcancel', overlay, 100, 50);
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'cancelled', id: 'tab' });
  });
});

describe('scroll 드라이버: 프레임과 읽기 횟수', () => {
  it.each([120, 60])(
    'displayHz가 %i면 누르는 동안 1초에 그만큼 프레임을 보낸다',
    (displayHz) => {
      const { overlay, frames } = setup({ displayHz });
      touch('touchstart', overlay, 100, 50);
      advance(FRAME_MS);
      const before = frames.length;
      advance(1000);
      // 가짜 rAF는 16ms마다 돌아 실제 60Hz vsync(16.67ms)와 조금 어긋난다. 그래서 5% 오차를 둔다.
      expect(frames.length - before).toBeGreaterThanOrEqual(displayHz * 0.95);
      expect(frames.length - before).toBeLessThanOrEqual(displayHz * 1.05);
    },
  );
  it.each([1, 2, 4])(
    'samplesPerFrame이 %i면 한 프레임에 그만큼 읽는다',
    (samplesPerFrame) => {
      const { overlay, frames } = setup({ samplesPerFrame });
      touch('touchstart', overlay, 100, 50);
      scrollBy(overlay, 1, 0);
      touch('touchmove', overlay, 101, 50);
      advance(FRAME_MS * 2);
      const start = frames.length;
      // 1ms마다 스크롤이 1px씩 움직이면, 읽을 때마다 moved가 하나씩 생긴다.
      for (let ms = 0; ms < 100; ms += 1) {
        scrollBy(overlay, 1, 0);
        advance(1);
      }
      const counted = frames.slice(start + 1, -1);
      const reads = counted.map((frame) => frame.events.length);
      expect(reads.every((count) => count === samplesPerFrame)).toBe(true);
    },
  );
});

describe('scroll 드라이버: click과 접근성', () => {
  it('탭이면 오버레이 아래 요소에 click을 넘긴다', () => {
    const { el, overlay } = setup();
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    touch('touchstart', overlay, 100, 50);
    touch('touchend', overlay, 100, 50);
    overlay.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('끈 뒤의 click은 버린다', () => {
    const { el, overlay } = setup();
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    touch('touchend', overlay, 130, 50);
    overlay.click();
    expect(onClick).not.toHaveBeenCalled();
  });
  it('오버레이는 보조 기술과 키보드 탐색에서 숨긴다', () => {
    const { overlay } = setup();
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.tabIndex).toBe(-1);
  });
  it('그룹에서 요소를 빼면 오버레이를 없애고 요소의 position을 되돌린다', () => {
    const el = element();
    const fullrate = new Fullrate({
      driver: 'scroll',
      groups: { tabs: { elements: [el] } },
    });
    expect(el.style.position).toBe('relative');
    fullrate.group('tabs').remove(el);
    expect(el.querySelector('[data-fullrate-overlay]')).toBeNull();
    expect(el.style.position).toBe('');
  });
});

describe('scroll 드라이버: 화면 주사율 유지(boost)', () => {
  // 오버레이 말고 body에 붙은, 보조 기술에 숨긴 요소가 화면 주사율을 유지하는 스크롤러다.
  const pacers = () =>
    [...document.body.children].filter(
      (child) => child.getAttribute('aria-hidden') === 'true',
    );
  it('누르는 동안 숨긴 스크롤러를 둔다', () => {
    const { overlay } = setup();
    expect(pacers()).toHaveLength(0);
    touch('touchstart', overlay, 100, 50);
    advance(FRAME_MS);
    expect(pacers()).toHaveLength(1);
  });
  it('boost가 false면 숨긴 스크롤러를 만들지 않는다', () => {
    const { overlay } = setup({ boost: false });
    touch('touchstart', overlay, 100, 50);
    advance(FRAME_MS);
    expect(pacers()).toHaveLength(0);
  });
  it('Fullrate를 없애면 숨긴 스크롤러도 없앤다', () => {
    const el = element();
    const fullrate = new Fullrate({
      driver: 'scroll',
      groups: { tabs: { elements: [el] } },
    });
    touch('touchstart', overlayOf(el), 100, 50);
    advance(FRAME_MS);
    fullrate.destroy();
    expect(pacers()).toHaveLength(0);
  });
});
