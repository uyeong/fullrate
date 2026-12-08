import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Fullrate } from './index';
import { FakeChannel, fakeScrolling, restoreScrolling } from './testing/webkit';

import type { DriverKind, ScrollFrame } from './index';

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
const DRIVERS: DriverKind[] = ['pointer', 'scroll'];

// 스크롤할 수 있는 거리가 세로로 1200px인 스크롤 영역을 만든다.
function scroller() {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollHeight', { value: 2000 });
  Object.defineProperty(el, 'clientHeight', { value: 800 });
  Object.defineProperty(el, 'scrollWidth', { value: 400 });
  Object.defineProperty(el, 'clientWidth', { value: 400 });
  document.body.append(el);
  return el;
}

// 브라우저가 스크롤한 것처럼 위치를 옮기고 scroll 이벤트를 보낸다.
function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top;
  el.dispatchEvent(new Event('scroll'));
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
}

function recorder() {
  const frames: ScrollFrame[] = [];
  const onFrame = (frame: ScrollFrame) => {
    frames.push(frame);
  };
  return { frames, onFrame };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
  vi.stubGlobal('MessageChannel', FakeChannel);
  fakeScrolling();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  restoreScrolling();
  document.body.replaceChildren();
});

describe.each(DRIVERS)('스크롤 읽기(%s 드라이버)', (driver) => {
  it('스크롤되는 동안 프레임마다 위치와 속도, 스크롤할 수 있는 거리를 알린다', () => {
    const el = scroller();
    const { frames, onFrame } = recorder();
    new Fullrate({ driver, scrolls: { sheet: { element: el, onFrame } } });
    for (let top = 20; top <= 100; top += 20) {
      scrollTo(el, top);
      advance(FRAME_MS);
    }
    expect(frames.at(-1)).toMatchObject({
      position: { x: 0, y: 100 },
      max: { x: 0, y: 1200 },
    });
    // 프레임마다 20px씩 움직였으므로 초당 약 1250px이다.
    expect(frames.at(-1)?.velocity.y).toBeGreaterThan(900);
    expect(frames.at(-1)?.velocity.y).toBeLessThan(1600);
  });
  it('스크롤 이벤트 사이에도 프레임마다 그 순간의 위치를 읽는다', () => {
    const el = scroller();
    const { frames, onFrame } = recorder();
    new Fullrate({ driver, scrolls: { sheet: { element: el, onFrame } } });
    scrollTo(el, 10);
    advance(FRAME_MS);
    // 브라우저가 scroll 이벤트를 보내기 전에 위치가 먼저 바뀌었다.
    el.scrollTop = 40;
    advance(FRAME_MS);
    expect(frames.at(-1)?.position.y).toBe(40);
  });
  it('스크롤하지 않으면 부르지 않는다', () => {
    const onFrame = vi.fn();
    new Fullrate({
      driver,
      scrolls: { sheet: { element: scroller(), onFrame } },
    });
    advance(500);
    expect(onFrame).not.toHaveBeenCalled();
  });
  it('스크롤이 멈추면 속도를 0으로 알리고, idleMs가 지나면 멈춘다', () => {
    const el = scroller();
    const { frames, onFrame } = recorder();
    new Fullrate({
      driver,
      idleMs: 200,
      scrolls: { sheet: { element: el, onFrame } },
    });
    scrollTo(el, 50);
    advance(FRAME_MS);
    scrollTo(el, 100);
    advance(150);
    expect(frames.at(-1)?.velocity.y).toBe(0);
    advance(200);
    const stopped = frames.length;
    advance(1000);
    expect(frames).toHaveLength(stopped);
  });
  it('그룹과 같은 시계를 쓴다', () => {
    const el = scroller();
    const pad = document.createElement('div');
    document.body.append(pad);
    const scrolls = recorder();
    const groupNows: number[] = [];
    new Fullrate({
      driver: 'pointer',
      groups: {
        pad: {
          elements: [pad],
          onFrame: ({ now }) => {
            groupNows.push(now);
          },
        },
      },
      scrolls: { sheet: { element: el, onFrame: scrolls.onFrame } },
    });
    pad.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }),
    );
    scrollTo(el, 30);
    advance(FRAME_MS * 3);
    expect(scrolls.frames.map((frame) => frame.now)).toEqual(
      groupNows.slice(-scrolls.frames.length),
    );
  });
});

describe('스크롤 읽기: 메서드', () => {
  it('선언하지 않은 스크롤 영역을 나중에 더하고, 같은 모양의 설정을 받는다', () => {
    const el = scroller();
    const { frames, onFrame } = recorder();
    const fullrate = new Fullrate();
    fullrate.addScroll('list', { element: el, onFrame });
    scrollTo(el, 30);
    advance(FRAME_MS);
    expect(frames.at(-1)?.position.y).toBe(30);
  });
  it('이름으로 가져와 리스너를 더하고, 돌려받은 함수로 그만 받는다', () => {
    const el = scroller();
    const onFrame = vi.fn();
    const fullrate = new Fullrate({ scrolls: { sheet: { element: el } } });
    const stop = fullrate.scroll('sheet').onFrame(onFrame);
    scrollTo(el, 30);
    advance(FRAME_MS);
    expect(onFrame).toHaveBeenCalled();
    stop();
    const calls = onFrame.mock.calls.length;
    scrollTo(el, 60);
    advance(FRAME_MS * 3);
    expect(onFrame).toHaveBeenCalledTimes(calls);
  });
  it('뺀 스크롤 영역과, 없앤 Fullrate의 스크롤 영역은 더 읽지 않는다', () => {
    const list = scroller();
    const sheet = scroller();
    const onList = vi.fn();
    const onSheet = vi.fn();
    const fullrate = new Fullrate({
      scrolls: {
        list: { element: list, onFrame: onList },
        sheet: { element: sheet, onFrame: onSheet },
      },
    });
    fullrate.removeScroll('list');
    scrollTo(list, 30);
    advance(FRAME_MS * 3);
    fullrate.destroy();
    scrollTo(sheet, 30);
    advance(FRAME_MS * 3);
    expect(onList).not.toHaveBeenCalled();
    expect(onSheet).not.toHaveBeenCalled();
  });
  it('이미 있는 이름으로 더하거나, 없는 이름을 가져오거나 빼면 오류로 알린다', () => {
    const fullrate = new Fullrate({
      scrolls: { sheet: { element: scroller() } },
    });
    expect(() => fullrate.addScroll('sheet', { element: scroller() })).toThrow(
      Error,
    );
    expect(() => fullrate.scroll('list')).toThrow(Error);
    expect(() => fullrate.removeScroll('list')).toThrow(Error);
  });
});
