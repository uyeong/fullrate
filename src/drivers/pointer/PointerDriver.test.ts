import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Fullrate } from '../../index';

import type { Frame, FullrateEvent } from '../../index';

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

function pointerEvent(
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
) {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    clientX: x,
    clientY: y,
    ...init,
  });
}

function pointer(
  type: string,
  el: HTMLElement,
  x: number,
  y: number,
  pointerId = 1,
) {
  el.dispatchEvent(pointerEvent(type, x, y, { pointerId }));
}

// jsdom에서는 timeStamp를 정할 수 없고, getCoalescedEvents()도 넘긴 이벤트의 사본을 돌려준다.
// 그래서 브라우저가 적는 시각을 덮어쓰고, 묶인 샘플도 덮어쓴 그대로 돌려주게 한다.
function stamped(event: PointerEvent, timeStamp: number) {
  Object.defineProperty(event, 'timeStamp', { value: timeStamp });
  return event;
}

function coalesce(event: PointerEvent, samples: PointerEvent[]) {
  Object.defineProperty(event, 'getCoalescedEvents', { value: () => samples });
  return event;
}

// 포인터로 일어난 click은 detail이 1 이상이고, 키보드로 일어난 click은 0이다.
function click(el: HTMLElement, detail = 1) {
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail }),
  );
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
}

// onFrame이 받은 프레임을 모두 모은다.
function record(onFrame: (listener: (frame: Frame) => void) => () => void) {
  const frames: Frame[] = [];
  onFrame((frame) => frames.push(frame));
  const events = (): FullrateEvent[] => frames.flatMap((frame) => frame.events);
  const all = <K extends FullrateEvent['kind']>(kind: K) =>
    events().filter(
      (event): event is Extract<FullrateEvent, { kind: K }> =>
        event.kind === kind,
    );
  return { frames, events, all };
}

// y=50에서 오른쪽으로 60px 끌고 뗀다.
function dragAndRelease(el: HTMLElement) {
  pointer('pointerdown', el, 100, 50);
  for (let x = 120; x <= 160; x += 20) {
    advance(FRAME_MS);
    pointer('pointermove', el, x, 50);
  }
  advance(FRAME_MS);
  pointer('pointerup', el, 160, 50);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('pointer 드라이버: 브라우저의 기본 동작', () => {
  it.each([
    ['x', 'pan-y'],
    ['y', 'pan-x'],
    ['both', 'none'],
    ['either', 'none'],
  ] as const)(
    'axis가 %s이면 브라우저가 그 축을 가져가지 않게 touch-action을 %s로 둔다',
    (axis, touchAction) => {
      const group = new Fullrate().addGroup('group');
      const el = element();
      group.add({ element: el, axis });
      expect(el.style.touchAction).toBe(touchAction);
    },
  );
  it('그룹에서 빼면 요소의 touch-action을 넣기 전 값으로 되돌린다', () => {
    const el = element();
    el.style.touchAction = 'manipulation';
    const fullrate = new Fullrate({
      groups: { slider: { axis: 'x', elements: [el] } },
    });
    fullrate.group('slider').remove(el);
    expect(el.style.touchAction).toBe('manipulation');
  });
  it('그룹의 축을 바꾸면 손을 뗀 뒤 touch-action도 바꾼다', () => {
    const el = element();
    const fullrate = new Fullrate({
      groups: { slider: { axis: 'x', elements: [el] } },
    });
    pointer('pointerdown', el, 100, 50);
    fullrate.group('slider').configure({ axis: 'y' });
    // 누르는 동안 바꾸면 브라우저가 입력을 가져갈 수 있으므로 그대로 둔다.
    expect(el.style.touchAction).toBe('pan-y');
    pointer('pointerup', el, 100, 50);
    expect(el.style.touchAction).toBe('pan-x');
  });
  it('누르지 않을 때 그룹의 축을 바꾸면 touch-action을 바로 바꾼다', () => {
    const el = element();
    const fullrate = new Fullrate({
      groups: { slider: { axis: 'x', elements: [el] } },
    });
    fullrate.group('slider').configure({ axis: 'both' });
    expect(el.style.touchAction).toBe('none');
  });
});

describe('pointer 드라이버: 묶인 샘플', () => {
  it('이벤트 하나에 묶인 샘플마다 moved를 일어난 시각 순서로 알린다', () => {
    const canvas = new Fullrate().addGroup('canvas');
    const el = element();
    canvas.add(el);
    const { frames, all } = record((listener) => canvas.onFrame(listener));
    pointer('pointerdown', el, 0, 0);
    advance(FRAME_MS);
    // 브라우저는 마지막 샘플을 이벤트 자신으로 준다. 샘플은 4ms 간격으로 일어났다.
    const samples = [10, 20, 30].map((x, index) =>
      stamped(pointerEvent('pointermove', x, 0), 1000 + index * 4),
    );
    el.dispatchEvent(
      coalesce(stamped(pointerEvent('pointermove', 30, 0), 1008), samples),
    );
    advance(FRAME_MS);
    const moved = all('moved');
    expect(moved.map((event) => event.offset.x)).toEqual([10, 20, 30]);
    expect(moved[1].at - moved[0].at).toBeCloseTo(4);
    expect(moved[2].at - moved[1].at).toBeCloseTo(4);
    for (const frame of frames) {
      for (const event of frame.events) {
        expect(event.at).toBeLessThanOrEqual(frame.now);
      }
    }
  });
  it('묶인 샘플이 누르기 전에 일어났다고 적혀 있어도, 누른 시각보다 앞선 시각을 알리지 않는다', () => {
    const canvas = new Fullrate().addGroup('canvas');
    const el = element();
    canvas.add(el);
    const { all } = record((listener) => canvas.onFrame(listener));
    pointer('pointerdown', el, 0, 0);
    // 누른 직후의 이벤트에 50ms 전부터 쌓인 샘플이 묶여 온다.
    const samples = [10, 20].map((x, index) =>
      stamped(pointerEvent('pointermove', x, 0), 950 + index * 50),
    );
    el.dispatchEvent(
      coalesce(stamped(pointerEvent('pointermove', 20, 0), 1000), samples),
    );
    advance(FRAME_MS);
    const pressedAt = all('pressed')[0].at;
    expect(all('moved').map((event) => event.at - pressedAt)).toEqual([0, 0]);
  });
  it('getCoalescedEvents()가 없는 브라우저에서는 이벤트의 위치 하나를 알린다', () => {
    const canvas = new Fullrate().addGroup('canvas');
    const el = element();
    canvas.add(el);
    const { all } = record((listener) => canvas.onFrame(listener));
    pointer('pointerdown', el, 0, 0);
    advance(FRAME_MS);
    const event = pointerEvent('pointermove', 30, 0);
    Object.defineProperty(event, 'getCoalescedEvents', { value: undefined });
    el.dispatchEvent(event);
    advance(FRAME_MS);
    expect(all('moved').map((moved) => moved.offset.x)).toEqual([30]);
  });
});

describe('pointer 드라이버: 누른 손가락 하나만 따른다', () => {
  it('같은 요소에서 다른 손가락이 움직이거나 떼도 무시한다', () => {
    const slider = new Fullrate().addGroup('slider');
    const el = element();
    slider.add(el);
    const { events } = record((listener) => slider.onFrame(listener));
    pointer('pointerdown', el, 100, 50, 1);
    advance(FRAME_MS);
    pointer('pointerdown', el, 200, 50, 2);
    pointer('pointermove', el, 260, 50, 2);
    pointer('pointerup', el, 260, 50, 2);
    pointer('pointercancel', el, 260, 50, 2);
    advance(FRAME_MS);
    pointer('pointermove', el, 130, 50, 1);
    advance(FRAME_MS);
    expect(events().map((event) => event.kind)).toEqual(['pressed', 'moved']);
    expect(events().at(-1)?.offset).toEqual({ x: 30, y: 0 });
  });
  it('마우스는 왼쪽 버튼으로 누를 때만 받는다', () => {
    const slider = new Fullrate().addGroup('slider');
    const el = element();
    slider.add(el);
    const { events } = record((listener) => slider.onFrame(listener));
    el.dispatchEvent(
      pointerEvent('pointerdown', 100, 50, { pointerType: 'mouse', button: 2 }),
    );
    advance(FRAME_MS);
    expect(events()).toEqual([]);
    el.dispatchEvent(
      pointerEvent('pointerdown', 100, 50, { pointerType: 'mouse', button: 0 }),
    );
    advance(FRAME_MS);
    expect(events().map((event) => event.kind)).toEqual(['pressed']);
  });
});

describe('pointer 드라이버: 포인터 캡처', () => {
  it('누르는 동안 포인터 캡처가 풀리면 cancelled를 알린다', () => {
    const group = new Fullrate().addGroup('group');
    const el = element();
    group.add({ element: el, id: 'card' });
    const { all } = record((listener) => group.onFrame(listener));
    pointer('pointerdown', el, 100, 50);
    advance(FRAME_MS);
    pointer('pointermove', el, 130, 50);
    advance(FRAME_MS);
    pointer('lostpointercapture', el, 130, 50);
    advance(FRAME_MS);
    expect(all('cancelled')).toMatchObject([
      { id: 'card', offset: { x: 30, y: 0 } },
    ]);
  });
});

describe('pointer 드라이버: 끈 뒤의 click 막기', () => {
  it('끈 뒤에 click이 오지 않았어도, 다음 탭의 click은 요소에 간다', () => {
    const tabs = new Fullrate().addGroup('tabs');
    const el = element();
    tabs.add(el);
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    dragAndRelease(el);
    pointer('pointerdown', el, 100, 50);
    advance(FRAME_MS);
    pointer('pointerup', el, 100, 50);
    click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('끈 직후라도 키보드로 일어난 click(detail 0)은 막지 않는다', () => {
    const tabs = new Fullrate().addGroup('tabs');
    const el = element();
    tabs.add(el);
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    dragAndRelease(el);
    click(el, 0);
    click(el);
    // 키보드 click은 요소에 가고, 끈 뒤 브라우저가 보낸 포인터 click은 그대로 막는다.
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0]?.[0]).toMatchObject({ detail: 0 });
  });
  it('끈 뒤 click이 오지 않고 시간이 지나면, 그 뒤의 click은 요소에 간다', () => {
    const tabs = new Fullrate().addGroup('tabs');
    const el = element();
    tabs.add(el);
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    dragAndRelease(el);
    advance(1000);
    // 키보드로 버튼을 누른 것처럼 pointerdown 없이 click만 온다.
    click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
