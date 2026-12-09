import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { destroyCreated, Fullrate } from '../../testing/fullrate';
import {
  FakeChannel,
  fakeScrolling,
  fakeTouchScreen,
  overlayOf,
  restoreScrolling,
  restoreTouchScreen,
  scrollBy,
  touch,
} from '../../testing/webkit';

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
function element() {
  const el = document.createElement('div');
  document.body.append(el);
  return el;
}

// jsdom에는 elementFromPoint가 없으므로, 그 자리에 이 버튼이 있다고 알려 준다.
function underOverlay(el: HTMLElement) {
  const button = document.createElement('button');
  el.prepend(button);
  document.elementFromPoint = () => button;
  return button;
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
  // 터치가 없는 기기에는 오버레이가 없으므로, 오버레이는 꺼낼 때 찾는다.
  return {
    fullrate,
    el,
    get overlay() {
      return overlayOf(el);
    },
    frames,
    events,
    last,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
  vi.stubGlobal('MessageChannel', FakeChannel);
  fakeScrolling();
  fakeTouchScreen();
});

afterEach(() => {
  destroyCreated();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  restoreScrolling();
  restoreTouchScreen();
  Reflect.deleteProperty(document, 'elementFromPoint');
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
  it('손을 뗄 때 스크롤이 손가락을 따라오지 못했어도 손가락 위치를 released로 알린다', () => {
    const { overlay, events } = setup();
    touch('touchstart', overlay, 100, 50);
    scrollBy(overlay, 30, 0);
    touch('touchmove', overlay, 130, 50);
    advance(FRAME_MS);
    scrollBy(overlay, 10, 0);
    touch('touchend', overlay, 200, 50);
    advance(FRAME_MS);
    expect(events().find((event) => event.kind === 'released')).toMatchObject({
      offset: { x: 100, y: 0 },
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

describe('scroll 드라이버: 핀치', () => {
  it('pinch를 켠 그룹은 두 손가락의 touchmove와 Safari의 gesturestart를 막는다', () => {
    const el = element();
    new Fullrate({
      driver: 'scroll',
      groups: { photo: { pinch: true, elements: [el] } },
    });
    const overlay = overlayOf(el);
    touch('touchstart', overlay, 10, 10, 1);
    const event = new Event('touchmove', { bubbles: true, cancelable: true });
    const one = { identifier: 1, clientX: 10, clientY: 10, target: overlay };
    const two = { identifier: 2, clientX: 90, clientY: 10, target: overlay };
    Object.defineProperty(event, 'touches', { value: [one, two] });
    Object.defineProperty(event, 'changedTouches', { value: [two] });
    overlay.dispatchEvent(event);
    const gesture = new Event('gesturestart', {
      bubbles: true,
      cancelable: true,
    });
    overlay.dispatchEvent(gesture);
    expect([event.defaultPrevented, gesture.defaultPrevented]).toEqual([
      true,
      true,
    ]);
  });
  it('서로 다른 그룹을 하나씩 누른 두 손가락의 Safari 확대 제스처도 막는다', () => {
    const stick = element();
    const button = element();
    new Fullrate({
      driver: 'scroll',
      groups: { stick: { elements: [stick] }, button: { elements: [button] } },
    });
    const held = overlayOf(stick);
    touch('touchstart', held, 10, 10, 1);
    touch('touchstart', overlayOf(button), 90, 10, 2, [
      { identifier: 1, clientX: 10, clientY: 10, target: held },
    ]);
    const gesture = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(true);
  });
  it('요소를 누르고 있지 않으면 페이지의 확대 제스처를 막지 않는다', () => {
    const el = element();
    new Fullrate({ driver: 'scroll', groups: { g: { elements: [el] } } });
    const overlay = overlayOf(el);
    touch('touchstart', overlay, 10, 10, 1);
    touch('touchend', overlay, 10, 10, 1);
    const gesture = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(false);
  });
  it('다른 요소를 누른 손가락이 있어도, 이 요소를 한 손가락으로 끌면 스크롤을 막지 않는다', () => {
    const jog = element();
    const fader = element();
    new Fullrate({
      driver: 'scroll',
      groups: { jog: { elements: [jog] }, fader: { elements: [fader] } },
    });
    const held = {
      identifier: 1,
      clientX: 10,
      clientY: 10,
      target: overlayOf(jog),
    };
    const overlay = overlayOf(fader);
    const event = new Event('touchmove', { bubbles: true, cancelable: true });
    const own = { identifier: 2, clientX: 90, clientY: 10, target: overlay };
    Object.defineProperty(event, 'touches', { value: [held, own] });
    Object.defineProperty(event, 'changedTouches', { value: [own] });
    overlay.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('scroll 드라이버: 페이지 스크롤', () => {
  // 오버레이가 스크롤하지 않는 축의 스크롤은 페이지로 넘긴다. 스크롤하는 축은 끝에 닿아도 페이지로 넘기지 않는다.
  it.each([
    ['x', 'contain', 'auto'],
    ['y', 'auto', 'contain'],
    ['both', 'contain', 'contain'],
    ['either', 'contain', 'contain'],
  ] as const)(
    'axis가 %s면 오버레이의 overscroll-behavior를 x축 %s, y축 %s로 둔다',
    (axis, x, y) => {
      const el = element();
      new Fullrate({
        driver: 'scroll',
        groups: { g: { axis, elements: [el] } },
      });
      const { style } = overlayOf(el);
      expect([style.overscrollBehaviorX, style.overscrollBehaviorY]).toEqual([
        x,
        y,
      ]);
    },
  );
  // pointer 드라이버에서는 브라우저가 스크롤을 가져가며 pointercancel을 보낸다. iOS의 터치 이벤트에는 그런 신호가 없다.
  it('끄는 도중에 페이지가 스크롤되면 브라우저가 입력을 가져간 것으로 보고 cancelled를 알린다', () => {
    const { overlay, last } = setup();
    touch('touchstart', overlay, 100, 300);
    touch('touchmove', overlay, 104, 200);
    document.dispatchEvent(new Event('scroll'));
    advance(FRAME_MS);
    expect(last()).toMatchObject({ kind: 'cancelled', id: 'tab' });
  });
  it('요소를 감싸지 않은 다른 스크롤 영역이 스크롤되면 누르기를 이어 간다', () => {
    const { overlay, events } = setup();
    const other = element();
    touch('touchstart', overlay, 100, 300);
    touch('touchmove', overlay, 104, 200);
    other.dispatchEvent(new Event('scroll'));
    advance(FRAME_MS);
    expect(events().map((event) => event.kind)).not.toContain('cancelled');
  });
  it('손가락이 움직이기 전의 페이지 스크롤(누르기 전 관성의 끝)은 누르기를 끊지 않는다', () => {
    const { overlay, events } = setup();
    touch('touchstart', overlay, 100, 300);
    document.dispatchEvent(new Event('scroll'));
    advance(FRAME_MS);
    expect(events().map((event) => event.kind)).not.toContain('cancelled');
  });
});

describe('scroll 드라이버: click과 접근성', () => {
  it('탭이면 오버레이 아래 요소에 click을 넘긴다', () => {
    const { el, overlay } = setup();
    const button = underOverlay(el);
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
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
  it('요소가 쌓임 맥락을 만들게 해, 오버레이가 요소 밖의 형제 요소를 덮지 않게 하고 빼면 되돌린다', () => {
    const el = element();
    el.style.isolation = 'auto';
    const fullrate = new Fullrate({
      driver: 'scroll',
      groups: { tabs: { elements: [el] } },
    });
    expect(el.style.isolation).toBe('isolate');
    fullrate.group('tabs').remove(el);
    expect(el.style.isolation).toBe('auto');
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

describe('scroll 드라이버: 마우스와 펜', () => {
  const mouse = (type: string, target: HTMLElement, x: number, y: number) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
      }),
    );
  it('터치가 없는 기기(macOS Safari)에서는 오버레이 없이 요소에서 마우스 입력을 받는다', () => {
    restoreTouchScreen();
    const { el, events } = setup();
    expect(el.querySelector('[data-fullrate-overlay]')).toBeNull();
    mouse('pointerdown', el, 100, 50);
    advance(FRAME_MS);
    mouse('pointermove', el, 130, 50);
    advance(FRAME_MS);
    mouse('pointerup', el, 130, 50);
    advance(FRAME_MS);
    expect(events().map((event) => event.kind)).toEqual([
      'pressed',
      'moved',
      'released',
    ]);
    expect(events().at(-1)?.offset).toEqual({ x: 30, y: 0 });
  });
  it('터치가 없는 기기에서 마우스로 끈 뒤의 click은 요소에 가지 않는다', () => {
    restoreTouchScreen();
    const { el } = setup();
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    mouse('pointerdown', el, 100, 50);
    advance(FRAME_MS);
    mouse('pointermove', el, 160, 50);
    mouse('pointerup', el, 160, 50);
    el.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
    );
    expect(onClick).not.toHaveBeenCalled();
  });
  it('터치 화면 기기에서도 오버레이에 온 마우스와 펜 입력을 받는다', () => {
    const { overlay, events } = setup();
    mouse('pointerdown', overlay, 100, 50);
    advance(FRAME_MS);
    mouse('pointermove', overlay, 130, 50);
    advance(FRAME_MS);
    expect(events().at(-1)).toMatchObject({
      kind: 'moved',
      offset: { x: 30, y: 0 },
    });
  });
  it('터치의 포인터 이벤트는 터치 이벤트로 받으므로 따로 받지 않는다', () => {
    const { overlay, events } = setup();
    overlay.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 100,
        clientY: 50,
      }),
    );
    advance(FRAME_MS);
    expect(events()).toEqual([]);
  });
  it('터치 화면 기기에서 마우스로 탭하면 오버레이 아래 요소에 click을 넘긴다', () => {
    const { el, overlay } = setup();
    const button = underOverlay(el);
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    mouse('pointerdown', overlay, 100, 50);
    mouse('pointerup', overlay, 100, 50);
    overlay.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('누르는 도중에 그룹의 axis를 바꿔도, 마우스 탭의 click은 오버레이 아래 요소로 간다', () => {
    const { fullrate, el, overlay } = setup();
    const button = underOverlay(el);
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    mouse('pointerdown', overlay, 100, 50);
    fullrate.group('tabs').configure({ axis: 'both' });
    mouse('pointerup', overlay, 100, 50);
    // 브라우저는 누른 요소가 click 전에 문서에서 빠지면 click을 보내지 않는다.
    if (overlay.isConnected) {
      overlay.click();
    }
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('마우스로 눌러 오버레이에 포커스가 가면, 포커스를 받을 수 있는 요소로 옮긴다', () => {
    const { el, overlay } = setup();
    el.tabIndex = 0;
    overlay.focus();
    expect(document.activeElement).toBe(el);
  });
  it('포커스를 받을 수 없는 요소면 오버레이에서 포커스를 거둔다', () => {
    const { overlay } = setup();
    overlay.focus();
    expect(document.activeElement).toBe(document.body);
  });
});
