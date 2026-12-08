import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Fullrate } from './index';

import type { Frame, FullrateEvent } from './index';

// 프레임과 시간을 가짜로 돌려, 화면 없이도 매번 같은 결과가 나오게 한다.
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

function press(el: HTMLElement, x: number, y: number, pointerId = 1) {
  pointer('pointerdown', el, x, y, pointerId);
}

function move(el: HTMLElement, x: number, y: number) {
  pointer('pointermove', el, x, y);
}

function release(el: HTMLElement, x: number, y: number) {
  pointer('pointerup', el, x, y);
}

function click(el: HTMLElement) {
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true }),
  );
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
}

// onFrame이 받은 프레임을 모두 모은다.
function record(onFrame: (listener: (frame: Frame) => void) => () => void) {
  const frames: Frame[] = [];
  const stop = onFrame((frame) => frames.push(frame));
  const events = (): FullrateEvent[] => frames.flatMap((frame) => frame.events);
  const all = <K extends FullrateEvent['kind']>(kind: K) =>
    events().filter(
      (event): event is Extract<FullrateEvent, { kind: K }> =>
        event.kind === kind,
    );
  const find = <K extends FullrateEvent['kind']>(kind: K) => all(kind).at(0);
  return { frames, events, all, find, stop };
}

// y=50에서 오른쪽으로 일정한 속도로 끈다. 프레임마다 dx씩 움직인다.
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
  ])('%s이면 만들 때 거부한다', (_, config) => {
    expect(() => new Fullrate(config)).toThrow(RangeError);
  });
  it('leadMs와 tapSlop은 0을 받는다', () => {
    expect(() => new Fullrate({ leadMs: 0, tapSlop: 0 })).not.toThrow();
  });
});

describe('탭 바: 버튼마다 컨트롤러를 붙인 그룹', () => {
  it('누른 버튼의 id와 위치, 거리 0을 알린다', () => {
    const tabs = new Fullrate().group();
    const home = element();
    const dms = element();
    tabs.attach(home, { id: 'home', axis: 'x' });
    tabs.attach(dms, { id: 'dms', axis: 'x' });
    const { frames, find } = record((listener) => tabs.onFrame(listener));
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
  it('누를 때 요소의 위치와 크기를 한 번 알린다', () => {
    const tabs = new Fullrate().group();
    const dms = element();
    const rect = vi.spyOn(dms, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(10, 20, 200, 40));
    tabs.attach(dms);
    const { find } = record((listener) => tabs.onFrame(listener));
    press(dms, 100, 50);
    rect.mockReturnValue(new DOMRect(0, 0, 0, 0));
    advance(FRAME_MS);
    move(dms, 130, 50);
    advance(FRAME_MS);
    // 누른 뒤 요소가 바뀌어도 누른 시점의 값을 준다.
    expect(find('pressed')?.rect.toJSON()).toMatchObject({
      x: 10,
      y: 20,
      width: 200,
      height: 40,
    });
  });
  it('누른 뒤로 끈 거리를 알린다', () => {
    const tabs = new Fullrate().group();
    const dms = element();
    tabs.attach(dms, { id: 'dms', axis: 'x' });
    const { frames, events } = record((listener) => tabs.onFrame(listener));
    press(dms, 100, 50);
    advance(FRAME_MS);
    move(dms, 130, 50);
    advance(FRAME_MS);
    expect(events().at(-1)).toMatchObject({
      kind: 'moved',
      id: 'dms',
      point: { x: 130, y: 50 },
      offset: { x: 30, y: 0 },
    });
    expect(frames.at(-1)?.pointer?.offset).toEqual({ x: 30, y: 0 });
  });
  it('끈 뒤 손을 떼면 거리와 속도를 알리고, 탭이 아니라고 알린다', () => {
    const tabs = new Fullrate().group();
    const dms = element();
    tabs.attach(dms, { id: 'dms', axis: 'x' });
    const { frames, find } = record((listener) => tabs.onFrame(listener));
    drag(dms, 100, 130, 10);
    expect(frames.at(-1)?.pointer?.velocity.x).toBeGreaterThan(500);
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
    const tabs = new Fullrate(config).group();
    const dms = element();
    tabs.attach(dms);
    const { find } = record((listener) => tabs.onFrame(listener));
    press(dms, 100, 50);
    advance(FRAME_MS);
    move(dms, 100 + distance, 50);
    advance(FRAME_MS);
    release(dms, 100 + distance, 50);
    advance(FRAME_MS);
    expect(find('released')?.tap).toBe(tap);
  });
  it('탭이면 요소에 click이 간다', () => {
    const tabs = new Fullrate().group();
    const dms = element();
    tabs.attach(dms);
    const onClick = vi.fn();
    dms.addEventListener('click', onClick);
    press(dms, 100, 50);
    advance(FRAME_MS);
    release(dms, 100, 50);
    click(dms);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('끈 뒤에는 요소에 click이 가지 않는다', () => {
    const tabs = new Fullrate().group();
    const dms = element();
    tabs.attach(dms);
    const onClick = vi.fn();
    dms.addEventListener('click', onClick);
    drag(dms, 100, 160, 20);
    release(dms, 160, 50);
    click(dms);
    expect(onClick).not.toHaveBeenCalled();
  });
  it('한 그룹은 손가락 하나만 받고, 누르는 동안 다른 손가락은 무시한다', () => {
    const tabs = new Fullrate().group();
    const home = element();
    const dms = element();
    tabs.attach(home, { id: 'home' });
    tabs.attach(dms, { id: 'dms' });
    const { frames, all } = record((listener) => tabs.onFrame(listener));
    press(home, 10, 50, 1);
    press(dms, 100, 50, 2);
    advance(FRAME_MS);
    expect(all('pressed').map((event) => event.id)).toEqual(['home']);
    expect(frames.at(-1)?.pointer?.id).toBe('home');
  });
  it('id를 주지 않으면 붙인 순서를 id로 쓴다', () => {
    const tabs = new Fullrate().group();
    const first = element();
    const second = element();
    expect(tabs.attach(first).id).toBe(0);
    expect(tabs.attach(second).id).toBe(1);
  });
});

describe('바텀 시트: 세로로 끄는 컨트롤러', () => {
  it('세로 축만 받으면 가로 거리는 0이고, 위치는 그대로 알린다', () => {
    const sheet = new Fullrate().group();
    const el = element();
    sheet.attach(el, { axis: 'y' });
    const { events } = record((listener) => sheet.onFrame(listener));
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
    const sheet = new Fullrate().group();
    const el = element();
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 300, 200),
    );
    sheet.attach(el, { axis: 'y' });
    const { events } = record((listener) => sheet.onFrame(listener));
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

describe('이미지 전체 보기: 두 축을 함께 받는 컨트롤러', () => {
  it('축을 주지 않으면 가로와 세로를 모두 받는다', () => {
    const viewer = new Fullrate().group();
    const el = element();
    viewer.attach(el);
    const { events } = record((listener) => viewer.onFrame(listener));
    press(el, 100, 100);
    advance(FRAME_MS);
    move(el, 60, 140);
    advance(FRAME_MS);
    expect(events().at(-1)).toMatchObject({
      kind: 'moved',
      offset: { x: -40, y: 40 },
    });
  });
});

describe('카드 스와이프: 처음 움직인 방향으로 잠그는 컨트롤러', () => {
  it('슬롭을 넘기 전에는 거리를 0으로 알리고 축을 잠그지 않는다', () => {
    const cards = new Fullrate({ tapSlop: 10 }).group();
    const el = element();
    cards.attach(el, { axis: 'either' });
    const { frames, events } = record((listener) => cards.onFrame(listener));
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
    const cards = new Fullrate({ tapSlop: 10 }).group();
    const el = element();
    cards.attach(el, { axis: 'either' });
    const { frames, events, find } = record((listener) =>
      cards.onFrame(listener),
    );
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
    const cards = new Fullrate({ tapSlop: 10 }).group();
    const el = element();
    cards.attach(el, { axis: 'either' });
    const { frames, events } = record((listener) => cards.onFrame(listener));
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

describe('그리기: 샘플과 시각', () => {
  it('프레임 사이에 읽은 샘플마다 moved를 시간순으로 하나씩 알린다', () => {
    const canvas = new Fullrate().group();
    const el = element();
    canvas.attach(el);
    const { frames, all } = record((listener) => canvas.onFrame(listener));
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
    expect(frames.some((frame) => frame.events.length === 3)).toBe(true);
  });
  it('멈췄다 떼면 속도가 0에 가깝다', () => {
    const wheel = new Fullrate().group();
    const el = element();
    wheel.attach(el);
    const { find } = record((listener) => wheel.onFrame(listener));
    drag(el, 100, 160, 20);
    advance(200);
    release(el, 160, 50);
    advance(FRAME_MS);
    expect(Math.abs(find('released')?.velocity.x ?? Number.NaN)).toBeLessThan(
      1,
    );
  });
  it('velocityWindowMs보다 짧게 멈췄다 떼면 속도가 남는다', () => {
    const wheel = new Fullrate({ history: { velocityWindowMs: 300 } }).group();
    const el = element();
    wheel.attach(el);
    const { find } = record((listener) => wheel.onFrame(listener));
    drag(el, 100, 160, 20);
    advance(200);
    release(el, 160, 50);
    advance(FRAME_MS);
    expect(find('released')?.velocity.x).toBeGreaterThan(500);
  });
  it('속도는 최근 history.capacity개의 샘플로 잰다', () => {
    const wheel = new Fullrate({ history: { capacity: 2 } }).group();
    const el = element();
    wheel.attach(el);
    const { find } = record((listener) => wheel.onFrame(listener));
    press(el, 0, 50);
    advance(FRAME_MS);
    move(el, 10, 50);
    advance(FRAME_MS);
    move(el, 50, 50);
    advance(FRAME_MS);
    release(el, 50, 50);
    advance(FRAME_MS);
    // 마지막 두 샘플은 16ms 사이에 40px을 움직였으므로 초당 2500px이다. 샘플을 모두 쓰면 초당 약 1563px이다.
    expect(find('released')?.velocity.x).toBeCloseTo(2500, 0);
  });
  it('프레임의 이벤트는 모두 그 프레임 시각보다 먼저 일어났다', () => {
    const canvas = new Fullrate().group();
    const el = element();
    canvas.attach(el);
    const { frames } = record((listener) => canvas.onFrame(listener));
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
    const fullrate = new Fullrate();
    const sheet = fullrate.group();
    const tabs = fullrate.group();
    const sheetEl = element();
    const tabEl = element();
    sheet.attach(sheetEl);
    tabs.attach(tabEl);
    const sheetFrames = record((listener) => sheet.onFrame(listener)).frames;
    const tabFrames = record((listener) => tabs.onFrame(listener)).frames;
    press(sheetEl, 0, 0, 1);
    press(tabEl, 0, 0, 2);
    advance(FRAME_MS * 3);
    expect(sheetFrames.length).toBeGreaterThan(0);
    expect(sheetFrames.map((frame) => frame.now)).toEqual(
      tabFrames.map((frame) => frame.now),
    );
  });
});

describe('프레임 루프', () => {
  it('아무것도 누르지 않으면 부르지 않는다', () => {
    const group = new Fullrate().group();
    group.attach(element());
    const listener = vi.fn();
    group.onFrame(listener);
    advance(500);
    expect(listener).not.toHaveBeenCalled();
  });
  it.each([
    ['기본값', {}, 400],
    ['idleMs: 200', { idleMs: 200 }, 200],
  ])(
    '손을 떼면 idleMs 동안 빈 프레임을 더 보내고 멈춘다(%s)',
    (_, config, idleMs) => {
      const group = new Fullrate(config).group();
      const el = element();
      group.attach(el);
      const { frames } = record((listener) => group.onFrame(listener));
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
  it('구독을 끊으면 더는 부르지 않는다', () => {
    const group = new Fullrate().group();
    const el = element();
    group.attach(el);
    const listener = vi.fn();
    const stop = group.onFrame(listener);
    stop();
    press(el, 0, 0);
    advance(FRAME_MS * 3);
    expect(listener).not.toHaveBeenCalled();
  });
  it('그룹끼리는 서로의 입력을 받지 않는다', () => {
    const fullrate = new Fullrate();
    const sheet = fullrate.group();
    const tabs = fullrate.group();
    const sheetEl = element();
    sheet.attach(sheetEl);
    tabs.attach(element());
    const tabsListener = vi.fn();
    tabs.onFrame(tabsListener);
    press(sheetEl, 0, 0);
    advance(FRAME_MS * 3);
    expect(tabsListener).not.toHaveBeenCalled();
  });
});

describe('정리', () => {
  it('입력이 취소되면 그때까지의 거리와 속도를 함께 알리고 pointer를 비운다', () => {
    const group = new Fullrate().group();
    const el = element();
    group.attach(el, { id: 'card' });
    const { frames, find } = record((listener) => group.onFrame(listener));
    drag(el, 100, 130, 10);
    pointer('pointercancel', el, 130, 50);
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
  it('누르는 동안 컨트롤러를 떼어 내면 cancelled를 알린다', () => {
    const group = new Fullrate().group();
    const el = element();
    const controller = group.attach(el, { id: 'card' });
    const { frames, find } = record((listener) => group.onFrame(listener));
    drag(el, 100, 130, 10);
    controller.detach();
    advance(FRAME_MS);
    expect(find('cancelled')).toMatchObject({
      id: 'card',
      offset: { x: 30, y: 0 },
    });
    expect(frames.at(-1)?.pointer).toBeNull();
  });
  it('떼어 낸 컨트롤러는 입력을 받지 않는다', () => {
    const group = new Fullrate().group();
    const el = element();
    const controller = group.attach(el);
    const listener = vi.fn();
    group.onFrame(listener);
    controller.detach();
    press(el, 0, 0);
    advance(FRAME_MS * 3);
    expect(listener).not.toHaveBeenCalled();
  });
  it('그룹을 없애면 그 그룹의 컨트롤러가 모두 입력을 받지 않는다', () => {
    const group = new Fullrate().group();
    const el = element();
    group.attach(el);
    const listener = vi.fn();
    group.onFrame(listener);
    group.destroy();
    press(el, 0, 0);
    advance(FRAME_MS * 3);
    expect(listener).not.toHaveBeenCalled();
  });
  it('Fullrate를 없애면 모든 그룹이 입력을 받지 않는다', () => {
    const fullrate = new Fullrate();
    const sheet = fullrate.group();
    const tabs = fullrate.group();
    const sheetEl = element();
    const tabEl = element();
    sheet.attach(sheetEl);
    tabs.attach(tabEl);
    const listener = vi.fn();
    sheet.onFrame(listener);
    tabs.onFrame(listener);
    fullrate.destroy();
    press(sheetEl, 0, 0);
    press(tabEl, 0, 0);
    advance(FRAME_MS * 3);
    expect(listener).not.toHaveBeenCalled();
  });
});
