// 테스트에서 Apple의 WebKit을 흉내 내는 가짜들이다. 빌드와 커버리지에서 뺀다.
// jsdom에는 스크롤과 터치가 없으므로, 테스트가 브라우저 대신 스크롤 위치를 옮기고 터치 이벤트를 보낸다.
const scrolls = new WeakMap<Element, { left: number; top: number }>();
const NAMES = ['scrollLeft', 'scrollTop', 'scrollWidth', 'scrollHeight'];
const descriptors = NAMES.map(
  (name) =>
    [name, Object.getOwnPropertyDescriptor(Element.prototype, name)] as const,
);

// 스크롤 위치를 저장만 하는 가짜로 바꾼다. 스크롤 영역은 아주 크다고 보고, 끝단은 위치가 0일 때만 생긴다.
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

function restoreScrolling() {
  for (const [name, descriptor] of descriptors) {
    if (descriptor) {
      Object.defineProperty(Element.prototype, name, descriptor);
    }
  }
}

// jsdom의 navigator.maxTouchPoints는 0이다. 터치 화면 기기(iPhone, iPad)로 보이게 바꾼다.
function fakeTouchScreen(points = 5) {
  Object.defineProperty(navigator, 'maxTouchPoints', {
    configurable: true,
    value: points,
  });
}

function restoreTouchScreen() {
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
}

// MessageChannel은 가짜 타이머가 바꾸지 못한다. 같은 일을 setTimeout(0)으로 하는 가짜로 바꾼다.
class FakeChannel {
  readonly port1 = { onmessage: null as (() => void) | null, close() {} };
  readonly port2 = {
    postMessage: () => setTimeout(() => this.port1.onmessage?.(), 0),
  };
}

function overlayOf(el: HTMLElement) {
  const overlay = el.querySelector<HTMLElement>('[data-fullrate-overlay]');
  if (!overlay) {
    throw new Error('No overlay.');
  }
  return overlay;
}

interface FakeTouch {
  identifier: number;
  clientX: number;
  clientY: number;
  target: EventTarget;
}

// 터치 이벤트의 touches는 화면에 닿아 있는 모든 손가락이다. held에 다른 요소를 누르고 있는 손가락을 넘긴다.
function touch(
  type: string,
  target: HTMLElement,
  x: number,
  y: number,
  identifier = 0,
  held: FakeTouch[] = [],
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier, clientX: x, clientY: y, target };
  const ended = type === 'touchend' || type === 'touchcancel';
  Object.defineProperty(event, 'touches', {
    value: ended ? held : [...held, point],
  });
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

export type { FakeTouch };
export {
  FakeChannel,
  fakeScrolling,
  fakeTouchScreen,
  overlayOf,
  restoreScrolling,
  restoreTouchScreen,
  scrollBy,
  touch,
};
