import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defineView } from './index';
import { destroyCreated, Fullrate } from './testing/fullrate';
import {
  FakeChannel,
  fakeScrolling,
  fakeTouchScreen,
  restoreScrolling,
  restoreTouchScreen,
  scrollBy,
  touch,
} from './testing/webkit';

import type { DriverKind, Frame, FullrateEvent, Point } from './index';
import type { FakeTouch } from './testing/webkit';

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
// 사용처 명세는 두 드라이버로 모두 돌린다. 같은 손가락 움직임에 같은 약속을 지켜야 한다.
const DRIVERS: DriverKind[] = ['pointer', 'scroll'];
let current: DriverKind = 'pointer';
// scroll 드라이버로 돌릴 때, 요소마다 손가락이 마지막으로 있던 위치다. 스크롤할 거리를 여기서 구한다.
const fingers = new WeakMap<HTMLElement, Point>();
// 요소마다 누르고 있는 포인터다. scroll 드라이버의 터치 이벤트는 다른 요소를 누른 손가락까지 touches에 담는다.
const held = new Map<HTMLElement, FakeTouch>();

function heldElsewhere(el: HTMLElement) {
  return [...held].filter(([other]) => other !== el).map(([, t]) => t);
}

function idOf(el: HTMLElement) {
  return held.get(el)?.identifier ?? 1;
}

function element() {
  const el = document.createElement('div');
  document.body.append(el);
  return el;
}

function pointer(
  type: string,
  el: HTMLElement,
  x: number,
  y: number,
  pointerId = 1,
) {
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId,
      pointerType: 'touch',
      isPrimary: true,
      clientX: x,
      clientY: y,
    }),
  );
}

// scroll 드라이버는 요소 위에 오버레이를 겹친다. 오버레이가 없으면(요소를 뺐으면) 요소에 보낸다.
function surfaceOf(el: HTMLElement) {
  return el.querySelector<HTMLElement>('[data-fullrate-overlay]') ?? el;
}

function press(el: HTMLElement, x: number, y: number, pointerId = 1) {
  const surface = surfaceOf(el);
  const others = heldElsewhere(el);
  held.set(el, {
    identifier: pointerId,
    clientX: x,
    clientY: y,
    target: surface,
  });
  if (current === 'pointer') {
    pointer('pointerdown', el, x, y, pointerId);
    return;
  }
  fingers.set(el, { x, y });
  touch('touchstart', surface, x, y, pointerId, others);
}

// scroll 드라이버로 돌릴 때는 브라우저가 손가락을 따라 스크롤한 것처럼 스크롤 위치도 옮긴다.
function move(el: HTMLElement, x: number, y: number) {
  const id = idOf(el);
  if (current === 'pointer') {
    pointer('pointermove', el, x, y, id);
    return;
  }
  const last = fingers.get(el) ?? { x, y };
  const surface = surfaceOf(el);
  scrollBy(surface, x - last.x, y - last.y);
  fingers.set(el, { x, y });
  held.set(el, { identifier: id, clientX: x, clientY: y, target: surface });
  touch('touchmove', surface, x, y, id, heldElsewhere(el));
}

function release(el: HTMLElement, x: number, y: number) {
  const id = idOf(el);
  if (current === 'pointer') {
    held.delete(el);
    pointer('pointerup', el, x, y, id);
    return;
  }
  const last = fingers.get(el);
  if (last && (last.x !== x || last.y !== y)) {
    move(el, x, y);
  }
  held.delete(el);
  touch('touchend', surfaceOf(el), x, y, id, heldElsewhere(el));
}

function cancel(el: HTMLElement, x: number, y: number) {
  const id = idOf(el);
  held.delete(el);
  if (current === 'pointer') {
    pointer('pointercancel', el, x, y, id);
    return;
  }
  touch('touchcancel', surfaceOf(el), x, y, id, heldElsewhere(el));
}

// 브라우저가 탭 뒤에 보내는 click이다. scroll 드라이버에서는 요소를 덮은 오버레이가 받는다.
// 포인터로 일어난 click은 detail이 1 이상이다. 키보드로 일어난 click은 0이다.
function click(el: HTMLElement) {
  surfaceOf(el).dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
  );
}

// 두 번째 포인터다. scroll 드라이버는 터치 이벤트 하나에 닿아 있는 두 손가락을 모두 담는다.
function second(
  type: 'down' | 'move' | 'up',
  el: HTMLElement,
  first: Point,
  point: Point,
) {
  if (current === 'pointer') {
    const kind = { down: 'pointerdown', move: 'pointermove', up: 'pointerup' };
    pointer(kind[type], el, point.x, point.y, 2);
    return;
  }
  const kind = { down: 'touchstart', move: 'touchmove', up: 'touchend' };
  const event = new Event(kind[type], { bubbles: true, cancelable: true });
  const target = surfaceOf(el);
  const one = { identifier: 1, clientX: first.x, clientY: first.y, target };
  const two = { identifier: 2, clientX: point.x, clientY: point.y, target };
  const others = heldElsewhere(el);
  Object.defineProperty(event, 'touches', {
    value: type === 'up' ? [...others, one] : [...others, one, two],
  });
  Object.defineProperty(event, 'changedTouches', { value: [two] });
  surfaceOf(el).dispatchEvent(event);
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
}

function recorder() {
  const frames: Frame[] = [];
  const onFrame = (frame: Frame) => {
    frames.push(frame);
  };
  const events = (): FullrateEvent[] => frames.flatMap((frame) => frame.events);
  const all = <K extends FullrateEvent['kind']>(kind: K) =>
    events().filter(
      (event): event is Extract<FullrateEvent, { kind: K }> =>
        event.kind === kind,
    );
  const find = <K extends FullrateEvent['kind']>(kind: K) => all(kind).at(0);
  return { onFrame, frames, events, all, find };
}

function drag(el: HTMLElement, from: number, to: number, dx: number) {
  press(el, from, 50);
  for (let x = from + dx; x <= to; x += dx) {
    advance(FRAME_MS);
    move(el, x, 50);
  }
  advance(FRAME_MS);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
});

afterEach(() => {
  destroyCreated();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  held.clear();
  document.body.replaceChildren();
});

describe('Fullrate 만들기', () => {
  it('GestureEvent가 없는 환경에서는 pointer 드라이버를 고른다', () => {
    expect(new Fullrate().driver).toBe('pointer');
  });
  it('GestureEvent가 있는 환경(Apple의 WebKit)에서는 scroll 드라이버를 고른다', () => {
    vi.stubGlobal('GestureEvent', class {});
    expect(new Fullrate().driver).toBe('scroll');
  });
  it('드라이버를 정해 주면 환경과 상관없이 그대로 쓴다', () => {
    expect(new Fullrate({ driver: 'scroll' }).driver).toBe('scroll');
    vi.stubGlobal('GestureEvent', class {});
    expect(new Fullrate({ driver: 'pointer' }).driver).toBe('pointer');
  });
  it.each([
    ['displayHz가 0', { displayHz: 0 }],
    ['samplesPerFrame이 음수', { samplesPerFrame: -1 }],
    ['idleMs가 NaN', { idleMs: Number.NaN }],
    ['history.capacity가 0', { history: { capacity: 0 } }],
    ['leadMs가 음수', { leadMs: -1 }],
    ['tapSlop이 음수', { tapSlop: -1 }],
    ['알 수 없는 driver', { driver: 'canvas' as never }],
    ['samplesPerFrame이 정수가 아님', { samplesPerFrame: 1.5 }],
    ['history.capacity가 정수가 아님', { history: { capacity: 2.5 } }],
  ])('%s이면 만들 때 거부한다', (_, config) => {
    expect(() => new Fullrate(config)).toThrow(RangeError);
  });
  it('boost가 boolean이 아니면 TypeError로 거부한다', () => {
    expect(() => new Fullrate({ boost: 'no' as never })).toThrow(TypeError);
  });
  it('알 수 없는 설정 키는 오류 없이 무시하되, 오타를 찾을 수 있게 콘솔 경고로 알린다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fullrate = new Fullrate({
      idleMS: 300,
      history: { capasity: 10 },
      groups: {
        tabs: { axes: 'x', elements: [{ element: element(), ID: 1 }] },
      },
      scrolls: { list: { element: element(), onframe: () => {} } },
    } as never);
    fullrate.configure({ tapslop: 4 } as never);
    const warned = warn.mock.calls.map(([message]) => String(message));
    for (const key of [
      'idleMS',
      'capasity',
      'axes',
      'ID',
      'onframe',
      'tapslop',
    ]) {
      expect(warned.some((message) => message.includes(`'${key}'`))).toBe(true);
    }
    warn.mockClear();
    new Fullrate({
      tapSlop: 5,
      groups: { tabs: { axis: 'x', pinch: false, elements: [element()] } },
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
  it('값이 undefined인 설정은 지정하지 않은 것으로 보고 기본값을 쓴다', () => {
    const el = element();
    const { onFrame, find } = recorder();
    new Fullrate({
      tapSlop: undefined,
      groups: { tabs: { elements: [el], onFrame } },
    });
    press(el, 100, 50);
    advance(FRAME_MS);
    move(el, 109, 50);
    release(el, 109, 50);
    advance(FRAME_MS);
    expect(find('released')?.tap).toBe(true);
  });
  it('leadMs와 tapSlop은 0을 받는다', () => {
    expect(() => new Fullrate({ leadMs: 0, tapSlop: 0 })).not.toThrow();
  });
});

describe.each(DRIVERS)('%s 드라이버', (driver) => {
  beforeEach(() => {
    current = driver;
    if (driver === 'scroll') {
      vi.stubGlobal('GestureEvent', class {});
      vi.stubGlobal('MessageChannel', FakeChannel);
      fakeScrolling();
      fakeTouchScreen();
    }
  });
  afterEach(() => {
    restoreScrolling();
    restoreTouchScreen();
  });

  describe('탭 바: 버튼마다 요소를 넣은 그룹', () => {
    it('누른 버튼의 id와 위치, 거리 0을 알린다', () => {
      const home = element();
      const dms = element();
      const { onFrame, frames, find } = recorder();
      new Fullrate({
        groups: {
          tabs: {
            axis: 'x',
            elements: [
              { element: home, id: 'home' },
              { element: dms, id: 'dms' },
            ],
            onFrame,
          },
        },
      });
      press(dms, 100, 50);
      advance(FRAME_MS);
      expect(find('pressed')).toMatchObject({
        id: 'dms',
        point: { x: 100, y: 50 },
        offset: { x: 0, y: 0 },
        at: expect.any(Number),
      });
      expect(frames.at(-1)?.pointer).toMatchObject({
        id: 'dms',
        offset: { x: 0, y: 0 },
      });
    });
    it('모든 이벤트와 pointer에 누를 때 잰 요소의 위치와 크기(rect)를 준다', () => {
      const dms = element();
      const rect = vi.spyOn(dms, 'getBoundingClientRect');
      rect.mockReturnValue(new DOMRect(10, 20, 200, 40));
      const { onFrame, frames, events } = recorder();
      new Fullrate({ groups: { tabs: { elements: [dms], onFrame } } });
      press(dms, 100, 50);
      rect.mockReturnValue(new DOMRect(0, 0, 0, 0));
      advance(FRAME_MS);
      move(dms, 130, 50);
      advance(FRAME_MS);
      const pointer = frames.at(-1)?.pointer;
      release(dms, 130, 50);
      advance(FRAME_MS);
      // 누른 뒤 요소가 바뀌어도 누른 시점의 값을 준다.
      const pressedRect = { x: 10, y: 20, width: 200, height: 40 };
      expect(events().map((event) => [event.kind, event.rect])).toEqual([
        ['pressed', pressedRect],
        ['moved', pressedRect],
        ['released', pressedRect],
      ]);
      expect(pointer?.rect).toEqual(pressedRect);
    });
    it('moved는 직전 이벤트 뒤로 움직인 거리(delta)를 주고, delta를 모두 더하면 offset이다', () => {
      const dms = element();
      const { onFrame, all } = recorder();
      new Fullrate({
        groups: { tabs: { axis: 'x', elements: [dms], onFrame } },
      });
      drag(dms, 100, 160, 15);
      advance(FRAME_MS);
      const moved = all('moved');
      expect(moved.map((event) => event.delta)).toEqual(
        moved.map(() => ({ x: 15, y: 0 })),
      );
      const sum = moved.reduce((total, event) => total + event.delta.x, 0);
      expect(sum).toBe(moved.at(-1)?.offset.x);
    });
    it('누른 뒤로 끈 거리와 지금 속도를 알린다', () => {
      const dms = element();
      const { onFrame, frames, events } = recorder();
      new Fullrate({
        groups: {
          tabs: { axis: 'x', elements: [{ element: dms, id: 'dms' }], onFrame },
        },
      });
      drag(dms, 100, 130, 10);
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        id: 'dms',
        point: { x: 130, y: 50 },
        offset: { x: 30, y: 0 },
      });
      expect(frames.at(-1)?.pointer?.offset).toEqual({ x: 30, y: 0 });
      expect(frames.at(-1)?.pointer?.velocity.x).toBeGreaterThan(500);
    });
    it('끈 뒤 손을 떼면 거리와 속도를 알리고, 탭이 아니라고 알린다', () => {
      const dms = element();
      const { onFrame, frames, find } = recorder();
      new Fullrate({
        groups: {
          tabs: { axis: 'x', elements: [{ element: dms, id: 'dms' }], onFrame },
        },
      });
      drag(dms, 100, 130, 10);
      release(dms, 130, 50);
      advance(FRAME_MS);
      const released = find('released');
      expect(released).toMatchObject({
        id: 'dms',
        point: { x: 130, y: 50 },
        offset: { x: 30, y: 0 },
        lock: null,
        tap: false,
      });
      // 48ms 동안 30px을 움직였으므로 초당 약 625px이다.
      expect(released?.velocity.x).toBeGreaterThan(500);
      expect(released?.velocity.x).toBeLessThan(800);
      expect(frames.at(-1)?.pointer).toBeNull();
    });
    it.each([
      ['기본 tapSlop(10px)', 9, true, {}],
      ['기본 tapSlop(10px)', 10, true, {}],
      ['기본 tapSlop(10px)', 11, false, {}],
      ['tapSlop: 30', 20, true, { tapSlop: 30 }],
    ])('%s에서 %ipx 움직이고 떼면 tap은 %s다', (_, distance, tap, config) => {
      const dms = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        ...config,
        groups: { tabs: { elements: [dms], onFrame } },
      });
      press(dms, 100, 50);
      advance(FRAME_MS);
      move(dms, 100 + distance, 50);
      advance(FRAME_MS);
      release(dms, 100 + distance, 50);
      advance(FRAME_MS);
      expect(find('released')?.tap).toBe(tap);
    });
    it('탭이면 요소에 click이 발생하고, 키보드 click과 구별되게 detail이 1 이상이다', () => {
      const dms = element();
      new Fullrate({ groups: { tabs: { elements: [dms] } } });
      const onClick = vi.fn();
      dms.addEventListener('click', onClick);
      press(dms, 100, 50);
      advance(FRAME_MS);
      release(dms, 100, 50);
      click(dms);
      expect(onClick).toHaveBeenCalledTimes(1);
      expect(onClick.mock.calls[0]?.[0]).toMatchObject({ detail: 1 });
    });
    it('손을 뗀 위치가 마지막으로 움직인 위치와 다르면 moved를 먼저 알리고, released의 offset은 그 moved와 같다', () => {
      const dms = element();
      const { onFrame, events } = recorder();
      new Fullrate({
        groups: { tabs: { axis: 'x', elements: [dms], onFrame } },
      });
      drag(dms, 100, 130, 10);
      release(dms, 145, 50);
      advance(FRAME_MS);
      const last = events().slice(-2);
      expect(last.map((event) => event.kind)).toEqual(['moved', 'released']);
      expect(last[1]?.offset).toEqual(last[0]?.offset);
      expect(last[1]?.offset).toEqual({ x: 45, y: 0 });
    });
    it('끌고 난 뒤에는 요소에 click이 발생하지 않는다', () => {
      const dms = element();
      new Fullrate({ groups: { tabs: { elements: [dms] } } });
      const onClick = vi.fn();
      dms.addEventListener('click', onClick);
      drag(dms, 100, 160, 20);
      release(dms, 160, 50);
      click(dms);
      expect(onClick).not.toHaveBeenCalled();
    });
    it('끌고 난 직후에도 요소와 상관없는 다른 버튼의 click은 막지 않는다', () => {
      const stick = element();
      const toolbar = element();
      new Fullrate({ groups: { stick: { elements: [stick] } } });
      const onClick = vi.fn();
      toolbar.addEventListener('click', onClick);
      drag(stick, 100, 160, 20);
      release(stick, 160, 50);
      click(toolbar);
      expect(onClick).toHaveBeenCalledTimes(1);
    });
    it('한 그룹은 손가락 하나만 받고, 누르는 동안 다른 손가락은 무시한다', () => {
      const home = element();
      const dms = element();
      const { onFrame, frames, all } = recorder();
      new Fullrate({
        groups: {
          tabs: {
            elements: [
              { element: home, id: 'home' },
              { element: dms, id: 'dms' },
            ],
            onFrame,
          },
        },
      });
      press(home, 10, 50, 1);
      press(dms, 100, 50, 2);
      advance(FRAME_MS);
      expect(all('pressed').map((event) => event.id)).toEqual(['home']);
      expect(frames.at(-1)?.pointer?.id).toBe('home');
    });
    it('id를 주지 않으면 그룹에 넣은 순서를 id로 쓴다', () => {
      const first = element();
      const second = element();
      const { onFrame, all } = recorder();
      new Fullrate({
        groups: { tabs: { elements: [first, second], onFrame } },
      });
      press(second, 0, 0);
      advance(FRAME_MS);
      release(second, 0, 0);
      advance(FRAME_MS);
      press(first, 0, 0);
      advance(FRAME_MS);
      expect(all('pressed').map((event) => event.id)).toEqual([1, 0]);
    });
  });

  describe('바텀 시트: 세로로 끄는 그룹', () => {
    it('세로 축만 받으면 가로 거리는 0이고, 위치는 그대로 알린다', () => {
      const el = element();
      const { onFrame, events } = recorder();
      new Fullrate({
        groups: { sheet: { axis: 'y', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 120, 160);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        point: { x: 120, y: 160 },
        offset: { x: 0, y: 60 },
      });
    });
    it('요소 크기를 넘어 끌어도 거리를 자르지 않는다', () => {
      const el = element();
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 300, 200),
      );
      const { onFrame, events } = recorder();
      new Fullrate({
        groups: { sheet: { axis: 'y', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 100, 5100);
      advance(FRAME_MS);
      move(el, 100, -900);
      advance(FRAME_MS);
      expect(events().at(-2)).toMatchObject({
        kind: 'moved',
        offset: { x: 0, y: 5000 },
      });
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: 0, y: -1000 },
      });
    });
  });

  describe('이미지 전체 보기: 두 축을 함께 받는 그룹', () => {
    it('축을 주지 않으면 가로와 세로를 모두 받는다', () => {
      const el = element();
      const { onFrame, events } = recorder();
      new Fullrate({ groups: { viewer: { elements: [el], onFrame } } });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 60, 140);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: -40, y: 40 },
      });
    });
    it('요소마다 그룹과 다른 축을 줄 수 있다', () => {
      const tab = element();
      const search = element();
      const { onFrame, events } = recorder();
      new Fullrate({
        groups: {
          tabs: {
            axis: 'x',
            elements: [tab, { element: search, axis: 'both' }],
            onFrame,
          },
        },
      });
      press(search, 100, 100);
      advance(FRAME_MS);
      move(search, 130, 140);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({ offset: { x: 30, y: 40 } });
    });
  });

  describe('카드 스와이프: 더 많이 움직인 축으로 잠그는 그룹', () => {
    it('슬롭을 넘기 전에는 거리를 0으로 알리고 축을 잠그지 않는다', () => {
      const el = element();
      const { onFrame, frames, events } = recorder();
      new Fullrate({
        tapSlop: 10,
        groups: { cards: { axis: 'either', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 106, 103);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: 0, y: 0 },
      });
      expect(frames.at(-1)?.pointer?.lock).toBeNull();
    });
    it('가로로 먼저 움직이면 가로로 잠그고, 세로 거리는 0으로 둔다', () => {
      const el = element();
      const { onFrame, frames, events, find } = recorder();
      new Fullrate({
        tapSlop: 10,
        groups: { cards: { axis: 'either', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 130, 105);
      advance(FRAME_MS);
      expect(frames.at(-1)?.pointer?.lock).toBe('x');
      move(el, 140, 200);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: 40, y: 0 },
      });
      release(el, 140, 200);
      advance(FRAME_MS);
      expect(find('released')).toMatchObject({
        lock: 'x',
        offset: { x: 40, y: 0 },
      });
    });
    it('세로로 먼저 움직이면 세로로 잠근다', () => {
      const el = element();
      const { onFrame, frames, events } = recorder();
      new Fullrate({
        tapSlop: 10,
        groups: { cards: { axis: 'either', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 104, 130);
      advance(FRAME_MS);
      expect(frames.at(-1)?.pointer?.lock).toBe('y');
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: 0, y: 30 },
      });
    });
  });

  describe('핀치: 두 포인터의 가운데와 배율', () => {
    it('pinch를 켠 그룹은 두 번째 포인터가 닿으면 가운데와 배율을 주고, 떼면 null로 돌린다', () => {
      const photo = element();
      const { onFrame, frames } = recorder();
      new Fullrate({
        groups: { photo: { pinch: true, elements: [photo], onFrame } },
      });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toEqual({
        id: 1,
        origin: { x: 150, y: 100 },
        center: { x: 150, y: 100 },
        scale: 1,
      });
      second('move', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toEqual({
        id: 1,
        origin: { x: 150, y: 100 },
        center: { x: 200, y: 100 },
        scale: 2,
      });
      second('up', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toBeNull();
      second('down', photo, { x: 100, y: 100 }, { x: 140, y: 100 });
      advance(FRAME_MS);
      // 다시 핀치하면 id가 바뀐다. 그리기 모듈은 이 값으로 새 핀치의 시작을 안다.
      expect(frames.at(-1)?.pinch).toMatchObject({ id: 2, scale: 1 });
    });
    it('configure로 pinch를 켜면 그 뒤로 핀치를 받는다', () => {
      const photo = element();
      const { onFrame, frames } = recorder();
      const fullrate = new Fullrate({
        groups: { photo: { elements: [photo], onFrame } },
      });
      fullrate.group('photo').configure({ pinch: true });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toMatchObject({ id: 1, scale: 1 });
    });
    it.skipIf(driver === 'pointer')(
      'pinch를 켜지 않은 그룹도 두 손가락 제스처로 화면이 확대되지 않게 막는다',
      () => {
        const photo = element();
        new Fullrate({ groups: { photo: { elements: [photo] } } });
        press(photo, 100, 100);
        advance(FRAME_MS);
        const move = new Event('touchmove', {
          bubbles: true,
          cancelable: true,
        });
        const target = surfaceOf(photo);
        Object.defineProperty(move, 'touches', {
          value: [
            { identifier: 1, clientX: 100, clientY: 100, target },
            { identifier: 2, clientX: 200, clientY: 100, target },
          ],
        });
        Object.defineProperty(move, 'changedTouches', { value: [] });
        surfaceOf(photo).dispatchEvent(move);
        const gesture = new Event('gesturestart', {
          bubbles: true,
          cancelable: true,
        });
        photo.dispatchEvent(gesture);
        expect([move.defaultPrevented, gesture.defaultPrevented]).toEqual([
          true,
          true,
        ]);
      },
    );
    it('첫 포인터를 움직이지 않아도, 핀치가 섞인 누르기는 손을 뗄 때 탭으로 보지 않는다', () => {
      const photo = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        groups: { photo: { pinch: true, elements: [photo], onFrame } },
      });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      second('move', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      second('up', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      release(photo, 100, 100);
      advance(FRAME_MS);
      expect(find('released')?.tap).toBe(false);
    });
    it('pinch를 켜지 않은 그룹도 두 번째 포인터가 닿은 누르기는 탭으로 보지 않는다', () => {
      const photo = element();
      const { onFrame, find } = recorder();
      new Fullrate({ groups: { photo: { elements: [photo], onFrame } } });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      second('move', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      second('up', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      release(photo, 100, 100);
      advance(FRAME_MS);
      expect(find('released')?.tap).toBe(false);
    });
    it('두 번째 포인터가 같은 그룹의 다른 요소에 닿아도, 첫 누르기는 탭으로 보지 않는다', () => {
      const home = element();
      const search = element();
      const { onFrame, find } = recorder();
      new Fullrate({ groups: { tabs: { elements: [home, search], onFrame } } });
      press(home, 100, 50);
      advance(FRAME_MS);
      second('down', search, { x: 100, y: 50 }, { x: 300, y: 50 });
      advance(FRAME_MS);
      second('up', search, { x: 100, y: 50 }, { x: 300, y: 50 });
      advance(FRAME_MS);
      release(home, 100, 50);
      advance(FRAME_MS);
      expect(find('released')?.tap).toBe(false);
    });
    it('두 번째 포인터를 떼도 첫 포인터는 누른 채로 남아, 이어 끌면 moved를 알린다', () => {
      const photo = element();
      const { onFrame, events } = recorder();
      new Fullrate({
        groups: { photo: { pinch: true, elements: [photo], onFrame } },
      });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      second('up', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      move(photo, 100, 140);
      advance(FRAME_MS);
      expect(events().map((event) => event.kind)).not.toContain('released');
      expect(events().at(-1)).toMatchObject({
        kind: 'moved',
        offset: { x: 0, y: 40 },
      });
    });
    it('누르는 도중에 그룹의 pinch를 바꾸면 다음 누르기부터 적용한다', () => {
      const photo = element();
      const { onFrame, frames } = recorder();
      const fullrate = new Fullrate({
        groups: { photo: { pinch: true, elements: [photo], onFrame } },
      });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      fullrate.group('photo').configure({ pinch: false });
      second('move', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toMatchObject({ scale: 2 });
      second('up', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      release(photo, 100, 100);
      advance(FRAME_MS);
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toBeNull();
    });
    it('pinch를 켜지 않은 그룹은 두 번째 포인터를 무시하고 pinch가 늘 null이다', () => {
      const photo = element();
      const { onFrame, frames } = recorder();
      new Fullrate({ groups: { photo: { elements: [photo], onFrame } } });
      press(photo, 100, 100);
      advance(FRAME_MS);
      second('down', photo, { x: 100, y: 100 }, { x: 200, y: 100 });
      advance(FRAME_MS);
      second('move', photo, { x: 100, y: 100 }, { x: 300, y: 100 });
      advance(FRAME_MS);
      expect(frames.length).toBeGreaterThan(1);
      expect(frames.every((frame) => frame.pinch === null)).toBe(true);
    });
    it('다른 그룹을 누르고 있는 포인터는 두 번째 포인터로 세지 않아, 이 그룹의 탭은 탭이다', () => {
      const jog = element();
      const pad = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        groups: {
          jog: { elements: [jog] },
          pads: { elements: [pad], onFrame },
        },
      });
      press(jog, 100, 100, 1);
      advance(FRAME_MS);
      press(pad, 300, 100, 2);
      advance(FRAME_MS);
      release(pad, 300, 100);
      advance(FRAME_MS);
      expect(find('released')).toMatchObject({ tap: true });
    });
    it('두 번째 포인터가 누른 요소를 그룹에서 빼면 핀치가 끝난다', () => {
      const a = element();
      const b = element();
      const { onFrame, frames } = recorder();
      const fullrate = new Fullrate({
        groups: { photo: { pinch: true, elements: [a, b], onFrame } },
      });
      press(a, 100, 100, 1);
      advance(FRAME_MS);
      press(b, 300, 100, 2);
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).not.toBeNull();
      fullrate.group('photo').remove(b);
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).toBeNull();
    });
    it('핀치하는 도중에 그룹의 axis를 바꿔도 핀치가 이어진다', () => {
      const a = element();
      const b = element();
      const { onFrame, frames } = recorder();
      const fullrate = new Fullrate({
        groups: { photo: { pinch: true, elements: [a, b], onFrame } },
      });
      press(a, 100, 100, 1);
      advance(FRAME_MS);
      press(b, 300, 100, 2);
      advance(FRAME_MS);
      fullrate.group('photo').configure({ axis: 'y' });
      move(a, 50, 100);
      advance(FRAME_MS);
      expect(frames.at(-1)?.pinch).not.toBeNull();
    });
    it('pinch를 켠 두 그룹을 하나씩 누르면 어느 그룹도 핀치가 아니다', () => {
      const left = element();
      const right = element();
      const { onFrame, frames } = recorder();
      new Fullrate({
        groups: {
          left: { pinch: true, elements: [left], onFrame },
          right: { pinch: true, elements: [right] },
        },
      });
      press(left, 100, 100, 1);
      advance(FRAME_MS);
      press(right, 300, 100, 2);
      advance(FRAME_MS);
      move(left, 50, 100);
      advance(FRAME_MS);
      expect(frames.length).toBeGreaterThan(1);
      expect(frames.every((frame) => frame.pinch === null)).toBe(true);
    });
  });

  describe('그리기: 샘플과 시각', () => {
    it('프레임 사이에 읽은 샘플마다 moved를 시간순으로 하나씩 알린다', () => {
      const el = element();
      const { onFrame, all } = recorder();
      new Fullrate({ groups: { canvas: { elements: [el], onFrame } } });
      press(el, 0, 0);
      advance(FRAME_MS);
      move(el, 10, 0);
      advance(4);
      move(el, 20, 0);
      advance(4);
      move(el, 30, 0);
      advance(FRAME_MS);
      const moved = all('moved');
      const ats = moved.map((event) => event.at);
      expect(moved.map((event) => event.offset.x)).toEqual([10, 20, 30]);
      expect(ats).toEqual([...ats].sort((a, b) => a - b));
      expect(new Set(ats).size).toBe(3);
    });
    it('멈췄다 떼면 속도가 0에 가깝다', () => {
      const el = element();
      const { onFrame, find } = recorder();
      new Fullrate({ groups: { wheel: { elements: [el], onFrame } } });
      drag(el, 100, 160, 20);
      advance(200);
      release(el, 160, 50);
      advance(FRAME_MS);
      expect(Math.abs(find('released')?.velocity.x ?? Number.NaN)).toBeLessThan(
        1,
      );
    });
    it('velocityWindowMs보다 짧게 멈췄다 떼면 속도가 남는다', () => {
      const el = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        history: { velocityWindowMs: 300 },
        groups: { wheel: { elements: [el], onFrame } },
      });
      drag(el, 100, 160, 20);
      advance(200);
      release(el, 160, 50);
      advance(FRAME_MS);
      expect(find('released')?.velocity.x).toBeGreaterThan(500);
    });
    it('속도는 최근 history.capacity개의 샘플로 잰다', () => {
      const el = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        history: { capacity: 2 },
        groups: { wheel: { elements: [el], onFrame } },
      });
      press(el, 0, 50);
      advance(FRAME_MS);
      move(el, 10, 50);
      advance(FRAME_MS);
      move(el, 50, 50);
      advance(FRAME_MS);
      release(el, 50, 50);
      advance(FRAME_MS);
      // 마지막 두 샘플은 약 16ms 사이에 40px을 움직였으므로 초당 약 2500px이다. 샘플을 모두 쓰면 초당 약 1563px이다.
      // scroll 드라이버는 vsync 격자에서 읽으므로 읽은 시각이 조금 다르다.
      expect(find('released')?.velocity.x).toBeGreaterThan(2200);
      expect(find('released')?.velocity.x).toBeLessThan(2800);
    });
    it('프레임의 이벤트는 모두 그 프레임 시각보다 먼저 일어났다', () => {
      const el = element();
      const { onFrame, frames } = recorder();
      new Fullrate({ groups: { canvas: { elements: [el], onFrame } } });
      drag(el, 0, 60, 20);
      release(el, 60, 50);
      advance(FRAME_MS);
      expect(frames.length).toBeGreaterThan(0);
      for (const frame of frames) {
        for (const event of frame.events) {
          expect(event.at).toBeLessThanOrEqual(frame.now);
        }
      }
    });
    it('같은 Fullrate의 그룹은 한 시계를 함께 쓴다', () => {
      const sheetEl = element();
      const tabEl = element();
      const sheet = recorder();
      const tabs = recorder();
      new Fullrate({
        groups: {
          sheet: { elements: [sheetEl], onFrame: sheet.onFrame },
          tabs: { elements: [tabEl], onFrame: tabs.onFrame },
        },
      });
      press(sheetEl, 0, 0, 1);
      press(tabEl, 0, 0, 2);
      advance(FRAME_MS * 3);
      expect(sheet.frames.length).toBeGreaterThan(0);
      expect(sheet.frames.map((frame) => frame.now)).toEqual(
        tabs.frames.map((frame) => frame.now),
      );
    });
  });

  describe('프레임 루프', () => {
    it('멈춘 채 뗀 누르기의 velocity를 고쳐도 다른 그룹의 velocity는 0이다', () => {
      const first = element();
      const second = element();
      const { onFrame, find } = recorder();
      new Fullrate({
        groups: {
          first: {
            elements: [first],
            onFrame: ({ events }) => {
              for (const event of events) {
                if (event.kind === 'released') {
                  event.velocity.x = 1000;
                }
              }
            },
          },
          second: { elements: [second], onFrame },
        },
      });
      press(first, 100, 100);
      release(first, 100, 100);
      advance(FRAME_MS);
      press(second, 100, 100);
      release(second, 100, 100);
      advance(FRAME_MS);
      expect(find('released')?.velocity).toEqual({ x: 0, y: 0 });
    });
    it('onFrame이 받은 이벤트를 고쳐도 그 뒤의 offset과 delta는 손가락 위치를 따른다', () => {
      const el = element();
      const moved: { offset: number; delta: number }[] = [];
      new Fullrate({
        groups: {
          g: {
            axis: 'x',
            elements: [el],
            onFrame: ({ events, pointer }) => {
              for (const event of events) {
                if (event.kind === 'moved') {
                  moved.push({ offset: event.offset.x, delta: event.delta.x });
                  event.offset.x += 1000;
                }
              }
              if (pointer) {
                pointer.offset.x += 1000;
              }
            },
          },
        },
      });
      drag(el, 100, 160, 20);
      expect(moved.at(-1)).toEqual({ offset: 60, delta: 20 });
    });
    it('아무것도 누르지 않으면 호출하지 않는다', () => {
      const onFrame = vi.fn();
      new Fullrate({ groups: { tabs: { elements: [element()], onFrame } } });
      advance(500);
      expect(onFrame).not.toHaveBeenCalled();
    });
    it.each([
      ['기본값', {}, 400],
      ['idleMs: 200', { idleMs: 200 }, 200],
    ])(
      '손을 떼면 idleMs 동안 빈 프레임을 더 보내고 멈춘다(%s)',
      (_, config, idleMs) => {
        const el = element();
        const { onFrame, frames } = recorder();
        new Fullrate({
          ...config,
          groups: { tabs: { elements: [el], onFrame } },
        });
        press(el, 0, 0);
        advance(FRAME_MS);
        release(el, 0, 0);
        advance(FRAME_MS);
        const released = frames.length;
        advance(idleMs - FRAME_MS * 2);
        expect(frames.length).toBeGreaterThan(released);
        expect(frames.at(-1)).toMatchObject({ events: [], pointer: null });
        advance(FRAME_MS * 4);
        const stopped = frames.length;
        advance(1000);
        expect(frames.length).toBe(stopped);
      },
    );
    it('그룹끼리는 서로의 입력을 받지 않는다', () => {
      const sheetEl = element();
      const onTabsFrame = vi.fn();
      new Fullrate({
        groups: {
          sheet: { elements: [sheetEl] },
          tabs: { elements: [element()], onFrame: onTabsFrame },
        },
      });
      press(sheetEl, 0, 0);
      advance(FRAME_MS * 3);
      expect(onTabsFrame).not.toHaveBeenCalled();
    });
  });

  describe('메서드: 나중에 추가하고 실행 중에 바꾸기', () => {
    it('선언하지 않은 그룹을 나중에 더하고, 같은 모양의 설정을 받는다', () => {
      const el = element();
      const { onFrame, events } = recorder();
      const fullrate = new Fullrate();
      fullrate.addGroup('sheet', { axis: 'y', elements: [el], onFrame });
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 120, 160);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({ offset: { x: 0, y: 60 } });
    });
    it('선언한 그룹을 이름으로 가져와 요소와 리스너를 더한다', () => {
      const home = element();
      const added = element();
      const { onFrame, find } = recorder();
      const fullrate = new Fullrate({ groups: { tabs: { elements: [home] } } });
      const tabs = fullrate.group('tabs');
      tabs.add({ element: added, id: 'new' });
      tabs.onFrame(onFrame);
      press(added, 0, 0);
      advance(FRAME_MS);
      expect(find('pressed')?.id).toBe('new');
    });
    it('add는 요소만 받을 수도 있고, 이때 id는 그룹에 넣은 순서다', () => {
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [element()] } },
      });
      expect(fullrate.group('tabs').add(element()).id).toBe(1);
    });
    it('onFrame이 돌려준 함수를 호출하면 그 리스너는 더 받지 않는다', () => {
      const el = element();
      const onFrame = vi.fn();
      const fullrate = new Fullrate({ groups: { tabs: { elements: [el] } } });
      const stop = fullrate.group('tabs').onFrame(onFrame);
      stop();
      press(el, 0, 0);
      advance(FRAME_MS * 3);
      expect(onFrame).not.toHaveBeenCalled();
    });
    it('그룹에서 뺀 요소는 입력을 받지 않는다', () => {
      const el = element();
      const onFrame = vi.fn();
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [el], onFrame } },
      });
      fullrate.group('tabs').remove(el);
      press(el, 0, 0);
      advance(FRAME_MS * 3);
      expect(onFrame).not.toHaveBeenCalled();
    });
    it('누르는 동안 요소를 빼면 cancelled를 알린다', () => {
      const el = element();
      const { onFrame, frames, find } = recorder();
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [{ element: el, id: 'card' }], onFrame } },
      });
      drag(el, 100, 130, 10);
      fullrate.group('tabs').remove(el);
      advance(FRAME_MS);
      expect(find('cancelled')).toMatchObject({
        id: 'card',
        offset: { x: 30, y: 0 },
      });
      expect(frames.at(-1)?.pointer).toBeNull();
    });
    it('그룹을 빼면 그 그룹의 요소가 모두 입력을 받지 않는다', () => {
      const el = element();
      const onFrame = vi.fn();
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [el], onFrame } },
      });
      fullrate.removeGroup('tabs');
      press(el, 0, 0);
      advance(FRAME_MS * 3);
      expect(onFrame).not.toHaveBeenCalled();
    });
    it('그룹의 축을 바꾸면 다음 누르기부터 적용한다', () => {
      const el = element();
      const { onFrame, events } = recorder();
      const fullrate = new Fullrate({
        groups: { tabs: { axis: 'x', elements: [el], onFrame } },
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      fullrate.group('tabs').configure({ axis: 'y' });
      move(el, 130, 140);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({ offset: { x: 30, y: 0 } });
      release(el, 130, 140);
      press(el, 100, 100);
      advance(FRAME_MS);
      move(el, 130, 140);
      advance(FRAME_MS);
      expect(events().at(-1)).toMatchObject({ offset: { x: 0, y: 40 } });
    });
    it('tapSlop을 바꾸면 다음 누르기부터 적용한다', () => {
      const el = element();
      const { onFrame, all } = recorder();
      const fullrate = new Fullrate({
        tapSlop: 10,
        groups: { tabs: { elements: [el], onFrame } },
      });
      press(el, 100, 50);
      advance(FRAME_MS);
      fullrate.configure({ tapSlop: 30 });
      move(el, 120, 50);
      release(el, 120, 50);
      advance(FRAME_MS);
      press(el, 100, 50);
      advance(FRAME_MS);
      move(el, 120, 50);
      release(el, 120, 50);
      advance(FRAME_MS);
      expect(all('released').map((event) => event.tap)).toEqual([false, true]);
    });
    it('실행 중에 바꿀 수 없는 driver를 바꾸려 하면 오류로 거부한다', () => {
      const fullrate = new Fullrate({ driver: 'pointer' });
      expect(() => fullrate.configure({ driver: 'scroll' } as never)).toThrow(
        TypeError,
      );
      expect(fullrate.driver).toBe('pointer');
    });
    it('configure에 값이 undefined인 driver나 설정이 섞여 있으면 그 값만 바꾸지 않는다', () => {
      const el = element();
      const { onFrame, all } = recorder();
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [el], onFrame } },
      });
      expect(() =>
        fullrate.configure({
          driver: undefined,
          idleMs: undefined,
          tapSlop: 30,
        }),
      ).not.toThrow();
      press(el, 100, 50);
      advance(FRAME_MS);
      move(el, 120, 50);
      release(el, 120, 50);
      advance(FRAME_MS);
      expect(all('released').map((event) => event.tap)).toEqual([true]);
    });
    it('그룹의 pinch가 boolean이 아니면 오류로 거부하고, 함께 넘긴 axis도 바꾸지 않는다', () => {
      const fullrate = new Fullrate({ groups: { tabs: {} } });
      expect(() =>
        fullrate.addGroup('photo', { pinch: 'yes' as never }),
      ).toThrow(TypeError);
      expect(() =>
        fullrate.group('tabs').configure({ axis: 'x', pinch: 1 as never }),
      ).toThrow(TypeError);
      const el = element();
      const { onFrame, all } = recorder();
      fullrate.group('tabs').add(el);
      fullrate.group('tabs').onFrame(onFrame);
      press(el, 100, 50);
      advance(FRAME_MS);
      move(el, 100, 90);
      advance(FRAME_MS);
      expect(all('moved').at(-1)?.offset).toEqual({ x: 0, y: 40 });
    });
    it('바꾸는 값도 만들 때와 같이 검증한다', () => {
      const fullrate = new Fullrate();
      expect(() => fullrate.configure({ tapSlop: -1 })).toThrow(RangeError);
    });
    it('그룹과 요소의 axis가 x, y, both, either가 아니면 오류로 거부하고, 이전 축을 그대로 둔다', () => {
      const el = element();
      const { onFrame, all } = recorder();
      const fullrate = new Fullrate({
        groups: { tabs: { axis: 'x', onFrame } },
      });
      expect(() => fullrate.addGroup('sheet', { axis: 'z' as never })).toThrow(
        RangeError,
      );
      expect(() =>
        fullrate.group('tabs').add({ element: el, axis: 'z' as never }),
      ).toThrow(RangeError);
      expect(() =>
        fullrate.group('tabs').configure({ axis: 'z' as never }),
      ).toThrow(RangeError);
      fullrate.group('tabs').add(el);
      press(el, 100, 50);
      advance(FRAME_MS);
      move(el, 130, 90);
      advance(FRAME_MS);
      expect(all('moved').at(-1)?.offset).toEqual({ x: 30, y: 0 });
    });
    it.skipIf(driver === 'pointer')(
      'displayHz를 바꾸면 scroll 드라이버가 onFrame을 호출하는 빠르기도 바뀐다',
      () => {
        const el = element();
        const { onFrame, frames } = recorder();
        const fullrate = new Fullrate({
          groups: { tabs: { elements: [el], onFrame } },
        });
        const count = () => {
          press(el, 100, 50);
          const before = frames.length;
          advance(1000);
          const counted = frames.length - before;
          release(el, 100, 50);
          advance(1000);
          return counted;
        };
        const atDefault = count();
        fullrate.configure({ displayHz: 30 });
        const at30 = count();
        expect(at30 / atDefault).toBeCloseTo(30 / 120, 1);
      },
    );
    it('만들거나 그룹을 더하다 오류가 나면, 그 전에 넣은 요소도 입력을 받지 않는다', () => {
      const first = element();
      const second = element();
      const { onFrame, frames } = recorder();
      expect(
        () =>
          new Fullrate({
            groups: {
              a: { elements: [first], onFrame },
              b: { axis: 'z' as never },
            },
          }),
      ).toThrow(RangeError);
      const fullrate = new Fullrate();
      expect(() =>
        fullrate.addGroup('c', {
          elements: [second, null as never],
          onFrame,
        }),
      ).toThrow(TypeError);
      press(first, 100, 50);
      press(second, 100, 50);
      advance(FRAME_MS);
      expect(frames).toHaveLength(0);
      expect([first.style.touchAction, second.style.touchAction]).toEqual([
        '',
        '',
      ]);
      expect(() => fullrate.addGroup('c')).not.toThrow();
    });
    it('같은 그룹에 이미 있는 id로 요소를 넣으면 오류로 거부한다', () => {
      const home = element();
      const search = element();
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [{ element: home, id: 'home' }] } },
      });
      expect(() =>
        fullrate.group('tabs').add({ element: search, id: 'home' }),
      ).toThrow(/'home'/);
      expect(() =>
        fullrate.addGroup('more', {
          elements: [
            { element: element(), id: 'x' },
            { element: element(), id: 'x' },
          ],
        }),
      ).toThrow(Error);
    });
    it('이미 있는 이름으로 그룹을 더하면 오류로 거부한다', () => {
      const fullrate = new Fullrate({ groups: { tabs: {} } });
      expect(() => fullrate.addGroup('tabs')).toThrow(Error);
    });
    it('요소 자리에 undefined나 선택자 문자열을 넘기거나 설정을 빠뜨려도, 받은 값을 담아 TypeError로 알린다', () => {
      const fullrate = new Fullrate({ groups: { tabs: {} } });
      const attempts: [() => unknown, RegExp][] = [
        [
          () => fullrate.addGroup('a', { elements: [undefined as never] }),
          /but got undefined/,
        ],
        [() => fullrate.group('tabs').add('#home' as never), /but got '#home'/],
        [() => fullrate.addScroll('list', undefined as never), /scroll area/],
      ];
      for (const [attempt, message] of attempts) {
        expect(attempt).toThrow(TypeError);
        expect(attempt).toThrow(message);
      }
    });
    it.each<
      [string, (fullrate: Fullrate) => unknown, ErrorConstructor, RegExp]
    >([
      [
        '요소 오류에 그룹 이름을 담는다',
        (fullrate) => fullrate.group('tabs').add(null as never),
        TypeError,
        /group 'tabs'/,
      ],
      [
        'HTML 요소가 아닌 요소는 태그로 보여 준다',
        (fullrate) =>
          fullrate
            .group('tabs')
            .add(
              document.createElementNS(
                'http://www.w3.org/2000/svg',
                'svg',
              ) as never,
            ),
        TypeError,
        /<svg>/,
      ],
      [
        '배열이 아닌 elements를 알린다',
        (fullrate) =>
          fullrate.addGroup('sheet', { elements: element() as never }),
        TypeError,
        /elements of group 'sheet' must be an array/,
      ],
      [
        '객체가 아닌 설정을 알린다',
        () => new Fullrate(null as never),
        TypeError,
        /config must be an object: null/,
      ],
      [
        '객체가 아닌 groups를 알린다',
        () => new Fullrate({ groups: null as never }),
        TypeError,
        /groups must be an object/,
      ],
      [
        '객체가 아닌 scrolls를 알린다',
        () => new Fullrate({ scrolls: null as never }),
        TypeError,
        /scrolls must be an object/,
      ],
      [
        '객체가 아닌 history를 알린다',
        () => new Fullrate({ history: null as never }),
        TypeError,
        /history must be an object/,
      ],
      [
        '객체가 아닌 그룹 설정을 알린다',
        (fullrate) => fullrate.addGroup('sheet', null as never),
        TypeError,
        /group 'sheet' must be an object/,
      ],
      [
        '객체가 아닌 스크롤 영역 설정을 알린다',
        (fullrate) => fullrate.addScroll('list', null as never),
        TypeError,
        /scroll area 'list' must be an object/,
      ],
      [
        'configure에 넘긴 객체가 아닌 값을 알린다',
        (fullrate) => fullrate.configure(null as never),
        TypeError,
        /settings must be an object/,
      ],
      [
        'configure에 넘긴 객체가 아닌 history를 알린다',
        (fullrate) => fullrate.configure({ history: null as never }),
        TypeError,
        /history must be an object/,
      ],
      [
        '그룹의 configure에 넘긴 객체가 아닌 값을 알린다',
        (fullrate) => fullrate.group('tabs').configure(null as never),
        TypeError,
        /settings of group 'tabs' must be an object/,
      ],
      [
        '그룹 설정의 함수가 아닌 onFrame을 알린다',
        (fullrate) => fullrate.addGroup('sheet', { onFrame: 3 as never }),
        TypeError,
        /onFrame of group 'sheet' must be a function/,
      ],
      [
        '그룹의 onFrame에 넘긴 함수가 아닌 값을 알린다',
        (fullrate) => fullrate.group('tabs').onFrame(3 as never),
        TypeError,
        /onFrame of group 'tabs' must be a function/,
      ],
      [
        '스크롤 영역 설정의 함수가 아닌 onFrame을 알린다',
        (fullrate) =>
          fullrate.addScroll('list', {
            element: element(),
            onFrame: 3 as never,
          }),
        TypeError,
        /onFrame of scroll area 'list' must be a function/,
      ],
      [
        '문자열이나 숫자가 아닌 id를 알린다',
        (fullrate) =>
          fullrate.group('tabs').add({ element: element(), id: {} as never }),
        TypeError,
        /id of group 'tabs' must be a string or a finite number/,
      ],
      [
        '숫자 id와 같은 문자열 id는 layout에서 같은 키이므로 겹친다고 알린다',
        (fullrate) =>
          fullrate.addGroup('more', {
            elements: [element(), { element: element(), id: '0' }],
          }),
        Error,
        /already has id '0'/,
      ],
      [
        'elements에 NodeList를 넘기면 Array.from을 알린다',
        (fullrate) =>
          fullrate.addGroup('sheet', {
            elements: document.querySelectorAll('div') as never,
          }),
        TypeError,
        /Array\.from/,
      ],
      [
        'add에 요소 목록을 넘기면 하나씩 넘기라고 알린다',
        (fullrate) =>
          fullrate.group('tabs').add(document.querySelectorAll('div') as never),
        TypeError,
        /one element at a time/,
      ],
      [
        '명시한 숫자 id가 순번 id와 겹치면 그 까닭을 알린다',
        (fullrate) =>
          fullrate.addGroup('more', {
            elements: [{ element: element(), id: 1 }, element(), element()],
          }),
        Error,
        /insertion order/,
      ],
      [
        '명시한 문자열 id가 순번 id와 겹쳐도 그 까닭을 알린다',
        (fullrate) =>
          fullrate.addGroup('more', {
            elements: [element(), element(), { element: element(), id: '1' }],
          }),
        Error,
        /insertion order/,
      ],
      [
        '유한한 수가 아닌 id를 알린다',
        (fullrate) =>
          fullrate.group('tabs').add({ element: element(), id: Number.NaN }),
        TypeError,
        /id of group 'tabs' must be a string or a finite number: NaN/,
      ],
      [
        '다른 그룹에 있는 요소를 넣으면 그 그룹 이름을 알린다',
        (fullrate) => {
          const el = element();
          fullrate.group('tabs').add(el);
          fullrate.addGroup('sheet', { elements: [el] });
        },
        Error,
        /already in group 'tabs'/,
      ],
      [
        '문자열이 아닌 그룹 이름을 알린다',
        (fullrate) => fullrate.addGroup(1 as never),
        TypeError,
        /group name must be a string: 1/,
      ],
      [
        '문자열이 아닌 스크롤 영역 이름을 알린다',
        (fullrate) => fullrate.addScroll(1 as never, { element: element() }),
        TypeError,
        /scroll area name must be a string: 1/,
      ],
      [
        '오류 메시지에 목록은 종류와 길이로 보여 준다',
        (fullrate) =>
          fullrate.addGroup('sheet', {
            elements: document.querySelectorAll('div') as never,
          }),
        TypeError,
        /must be an array: NodeList\(\d+\)\./,
      ],
      [
        '프로토타입이 없는 목록도 오류 메시지에 길이로 보여 준다',
        (fullrate) =>
          fullrate.addGroup('sheet', {
            elements: Object.assign(Object.create(null) as object, {
              length: 1,
              [Symbol.iterator]: [][Symbol.iterator],
            }) as never,
          }),
        TypeError,
        /must be an array: List\(1\)\./,
      ],
    ])('%s', (_, attempt, type, message) => {
      const run = () => attempt(new Fullrate({ groups: { tabs: {} } }));
      expect(run).toThrow(type);
      expect(run).toThrow(message);
    });
    it('이름이 겹치거나 없는 그룹과 스크롤 영역을 알릴 때 이름을 따옴표로 감싼다', () => {
      const fullrate = new Fullrate({
        groups: { tabs: {} },
        scrolls: { list: { element: element() } },
      });
      expect(() => fullrate.addGroup('tabs')).toThrow(/'tabs'/);
      expect(() => fullrate.group('sheet')).toThrow(/'sheet'/);
      expect(() => fullrate.addScroll('list', { element: element() })).toThrow(
        /'list'/,
      );
      expect(() => fullrate.scroll('menu')).toThrow(/'menu'/);
    });
    it('요소 자리에 null을 넘기면 무엇이 잘못됐는지 TypeError로 알린다', () => {
      const fullrate = new Fullrate({ groups: { tabs: {} } });
      const missing = document.querySelector<HTMLElement>('.missing');
      const attempts = [
        () => fullrate.addGroup('sheet', { elements: [missing as never] }),
        () => fullrate.group('tabs').add({ element: missing as never }),
        () => fullrate.addScroll('list', { element: missing as never }),
        () => fullrate.setView({ canvas: missing as never, load: vi.fn() }),
      ];
      for (const attempt of attempts) {
        expect(attempt).toThrow(TypeError);
        expect(attempt).toThrow(
          /Expected an? (canvas )?element .*but got null/,
        );
      }
    });
    it.each(['canvas', 'img', 'input', 'video'])(
      '자식을 그릴 수 없는 요소(%s)를 넣으면 오류로 알린다',
      (tag) => {
        const el = document.createElement(tag);
        document.body.append(el);
        const fullrate = new Fullrate();
        expect(() =>
          fullrate.addGroup('pad', { elements: [el as HTMLElement] }),
        ).toThrow(TypeError);
      },
    );
    it('이미 넣은 요소를 다시 넣거나, 넣지 않은 요소를 빼면 오류로 알린다', () => {
      const el = element();
      const fullrate = new Fullrate({ groups: { tabs: { elements: [el] } } });
      expect(() => fullrate.group('tabs').add(el)).toThrow(Error);
      expect(() => fullrate.group('tabs').remove(element())).toThrow(Error);
    });
    it('없는 이름의 그룹을 가져오거나 빼면 오류로 알린다', () => {
      const fullrate = new Fullrate();
      expect(() => fullrate.group('tabs')).toThrow(Error);
      expect(() => fullrate.removeGroup('tabs')).toThrow(Error);
    });
  });

  describe('정리', () => {
    it.each([
      ['그룹을 빼면', (fullrate: Fullrate) => fullrate.removeGroup('pads')],
      ['Fullrate를 없애면', (fullrate: Fullrate) => fullrate.destroy()],
    ])('누르는 도중에 %s 그 그룹의 onFrame에 cancelled를 알린다', (_, end) => {
      const pad = element();
      const { onFrame, events } = recorder();
      const fullrate = new Fullrate({
        groups: { pads: { elements: [pad], onFrame } },
      });
      press(pad, 100, 100);
      advance(FRAME_MS);
      end(fullrate);
      expect(events().map((event) => event.kind)).toEqual([
        'pressed',
        'cancelled',
      ]);
    });
    it('누르는 도중에 없애도 cancelled를 받은 앱이 post()할 수 있고, 정리를 끝까지 마친다', () => {
      const pad = element();
      const canvas = document.createElement('canvas');
      document.body.append(canvas);
      const view = defineView({ setup: () => null, frame: () => false });
      const fullrate = new Fullrate({
        groups: {
          pads: {
            elements: [pad],
            onFrame: ({ events }) => {
              if (events.some((event) => event.kind === 'cancelled')) {
                fullrate.post(null);
              }
            },
          },
        },
        view: { canvas, load: () => Promise.resolve(view) },
      });
      press(pad, 100, 100);
      advance(FRAME_MS);
      expect(() => fullrate.destroy()).not.toThrow();
      expect(() => fullrate.group('pads')).toThrow(/destroyed/);
    });
    it('onFrame 리스너가 오류를 던지면 콘솔에 알리고, 그 뒤의 입력과 다른 그룹의 프레임은 이어 간다', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken = element();
      const other = element();
      const { onFrame, all } = recorder();
      const cause = new Error('app bug');
      new Fullrate({
        groups: {
          broken: {
            elements: [broken],
            onFrame: () => {
              throw cause;
            },
          },
          other: { elements: [other], onFrame },
        },
      });
      press(broken, 100, 100, 1);
      advance(FRAME_MS);
      release(broken, 100, 100);
      press(other, 100, 100, 2);
      release(other, 100, 100);
      advance(FRAME_MS);
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/^fullrate: .*onFrame/),
        cause,
      );
      expect(all('released')).toHaveLength(1);
      error.mockRestore();
    });
    it('같은 그룹의 리스너는 저마다 따로 만든 프레임을 받아, 한 리스너가 고친 값이 다른 리스너에 보이지 않는다', () => {
      const el = element();
      const seen: number[] = [];
      const fullrate = new Fullrate({
        groups: {
          g: {
            elements: [el],
            onFrame: ({ events }) => {
              for (const event of events) {
                event.point.x = 9999;
              }
            },
          },
        },
      });
      fullrate.group('g').onFrame(({ events }) => {
        seen.push(...events.map((event) => event.point.x));
      });
      press(el, 100, 100);
      advance(FRAME_MS);
      expect(seen).toEqual([100]);
    });
    it('없앤 뒤에는 주입한 스타일도 문서에 남기지 않는다', () => {
      const el = element();
      const before = document.head.innerHTML;
      const fullrate = new Fullrate({ groups: { tabs: { elements: [el] } } });
      fullrate.destroy();
      expect(document.head.innerHTML).toBe(before);
    });
    it('그룹이나 스크롤 영역을 빼거나 Fullrate를 없앤 뒤에는, 미리 받아 둔 핸들도 오류로 알린다', () => {
      const fullrate = new Fullrate({
        groups: { tabs: {}, sheet: {} },
        scrolls: { list: { element: element() } },
      });
      const tabs = fullrate.group('tabs');
      const sheet = fullrate.group('sheet');
      const list = fullrate.scroll('list');
      fullrate.removeGroup('tabs');
      fullrate.destroy();
      const el = element();
      const calls = [
        () => tabs.add(el),
        () => sheet.add(el),
        () => sheet.configure({ axis: 'x' }),
        () => sheet.onFrame(() => {}),
        () => sheet.remove(el),
        () => list.onFrame(() => {}),
      ];
      for (const call of calls) {
        expect(call).toThrow(/removed|destroyed/);
      }
      expect(el.style.touchAction).toBe('');
    });
    it('없앤 뒤에 메서드를 호출하면 오류로 알리고, destroy는 다시 호출해도 된다', () => {
      const fullrate = new Fullrate({ groups: { tabs: {} } });
      fullrate.destroy();
      expect(() => fullrate.destroy()).not.toThrow();
      const calls = [
        () => fullrate.addGroup('sheet'),
        () => fullrate.group('tabs'),
        () => fullrate.addScroll('list', { element: element() }),
        () => fullrate.configure({ tapSlop: 20 }),
      ];
      for (const call of calls) {
        expect(call).toThrow(/destroyed/);
      }
    });
    it('입력이 취소되면 그때까지의 거리와 속도를 함께 알리고 pointer를 비운다', () => {
      const el = element();
      const { onFrame, frames, find } = recorder();
      new Fullrate({
        groups: { tabs: { elements: [{ element: el, id: 'card' }], onFrame } },
      });
      drag(el, 100, 130, 10);
      cancel(el, 130, 50);
      advance(FRAME_MS);
      const cancelled = find('cancelled');
      expect(cancelled).toMatchObject({
        id: 'card',
        point: { x: 130, y: 50 },
        offset: { x: 30, y: 0 },
        lock: null,
      });
      expect(cancelled?.velocity.x).toBeGreaterThan(500);
      expect(frames.at(-1)?.pointer).toBeNull();
    });
    it('Fullrate를 없애면 모든 그룹이 입력을 받지 않는다', () => {
      const sheetEl = element();
      const tabEl = element();
      const onFrame = vi.fn();
      const fullrate = new Fullrate({
        groups: {
          sheet: { elements: [sheetEl], onFrame },
          tabs: { elements: [tabEl], onFrame },
        },
      });
      fullrate.destroy();
      press(sheetEl, 0, 0);
      press(tabEl, 0, 0);
      advance(FRAME_MS * 3);
      expect(onFrame).not.toHaveBeenCalled();
    });
  });
});
