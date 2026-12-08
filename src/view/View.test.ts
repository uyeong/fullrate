import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defineView, serveView } from '../index';
import { destroyCreated, Fullrate } from '../testing/fullrate';
import { fakeScrolling, restoreScrolling } from '../testing/webkit';

import type { ViewConfig, ViewContext, ViewFrame, ViewSpec } from '../index';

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyView = ViewSpec<any, any>;

interface Drawn {
  contexts: ViewContext[];
  frames: ViewFrame<{ selected: number }>[];
  resized?: ViewContext[];
}

// keepGoing이 true면 입력이 없어도 다음 프레임을 요청한다.
function spec(drawn: Drawn, keepGoing: () => boolean = () => false) {
  return defineView({
    setup(context) {
      drawn.contexts.push(context);
      return { count: 0 };
    },
    frame(state, frame: ViewFrame<{ selected: number }>) {
      state.count += 1;
      drawn.frames.push(frame);
      return keepGoing();
    },
    resize(_, context) {
      drawn.resized?.push(context);
    },
  });
}

// 브라우저의 워커 대신 같은 스레드에서 serveView를 돌린다. 메시지는 실제 워커처럼 다음 태스크에 도착한다.
// 워커 안에서 난 오류는 브라우저가 Worker의 error 이벤트로 알린다.
class FakeWorker {
  terminated = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly #scope = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    postMessage: (message: unknown) => {
      const data = structuredClone(message);
      setTimeout(() => {
        if (!this.terminated) {
          this.onmessage?.(new MessageEvent('message', { data }));
        }
      }, 0);
    },
  };

  constructor(view: AnyView) {
    serveView(view, this.#scope);
  }

  // 실제 워커처럼 보낸 순간의 값을 복제해 전한다. setup은 가짜 OffscreenCanvas가 캔버스 요소를 담고 있어 복제할 수 없으므로 그대로 넘긴다.
  postMessage(data: { type: string }) {
    const copy = data.type === 'setup' ? data : structuredClone(data);
    setTimeout(() => {
      if (this.terminated) {
        return;
      }
      try {
        this.#scope.onmessage?.(new MessageEvent('message', { data: copy }));
      } catch (error) {
        this.onerror?.(new ErrorEvent('error', { error }));
      }
    }, 0);
  }

  terminate() {
    this.terminated = true;
  }
}

// scroll 드라이버의 읽기 루프가 쓰는 MessageChannel을 가짜 타이머로 돌린다.
class FakeChannel {
  readonly port1 = { onmessage: null as (() => void) | null, close() {} };
  readonly port2 = {
    postMessage: () => setTimeout(() => this.port1.onmessage?.(), 0),
  };
}

// jsdom에는 ResizeObserver가 없다. 테스트가 크기 변화를 직접 알린다.
const observers: FakeResizeObserver[] = [];
class FakeResizeObserver {
  readonly targets = new Set<Element>();
  readonly #callback: () => void;

  constructor(callback: () => void) {
    this.#callback = callback;
    observers.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve(target: Element) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
  }

  static resize(target: Element) {
    for (const observer of observers) {
      if (observer.targets.has(target)) {
        observer.#callback();
      }
    }
  }
}

function element() {
  const el = document.createElement('div');
  document.body.append(el);
  return el;
}

function canvas(x = 0, y = 0) {
  const el = document.createElement('canvas');
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(x, y, 200, 100),
  );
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
      pointerId,
      pointerType: 'touch',
      clientX: x,
      clientY: y,
    }),
  );
}

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

// 두 경로가 같은 약속을 지키는지 함께 확인한다.
// - 메인 스레드: Apple의 WebKit이 아니므로 load()로 모듈을 가져와 그린다.
// - 워커: Apple의 WebKit에서 캔버스를 워커로 넘겨 그린다.
const paths = {
  '메인 스레드': (view: AnyView) => ({ load: () => Promise.resolve(view) }),
  워커: (view: AnyView) => {
    vi.stubGlobal('GestureEvent', class {});
    vi.stubGlobal('MessageChannel', FakeChannel);
    HTMLCanvasElement.prototype.transferControlToOffscreen = function () {
      return { transferred: this } as unknown as OffscreenCanvas;
    };
    return {
      load: () => Promise.reject(new Error('워커 경로에서는 호출하지 않는다.')),
      worker: () => new FakeWorker(view) as unknown as Worker,
    };
  },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: [...FAKED] });
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  destroyCreated();
  observers.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // @ts-expect-error 테스트가 더한 메서드를 지운다.
  delete HTMLCanvasElement.prototype.transferControlToOffscreen;
  document.body.replaceChildren();
});

describe.each(Object.entries(paths))('그리기(%s)', (_, path) => {
  it('그리기 모듈이 받은 프레임을 고쳐도 다음 프레임의 값은 입력과 layout을 따른다', async () => {
    const seen: { offset: number; width: number }[] = [];
    const view = defineView({
      setup: () => null,
      frame: (_, { frames, layout }) => {
        const pointer = frames.tabs?.pointer;
        const rect = layout.tabs?.[0];
        if (pointer && rect) {
          seen.push({ offset: pointer.offset.x, width: rect.width });
          pointer.offset.x += 1000;
          rect.width = 1;
        }
        return false;
      },
    });
    const tab = element();
    vi.spyOn(tab, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 80, 40),
    );
    new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(), ...path(view) },
    });
    await advance(FRAME_MS);
    pointer('pointerdown', tab, 10, 10);
    await advance(FRAME_MS);
    pointer('pointermove', tab, 30, 10);
    await advance(FRAME_MS);
    pointer('pointermove', tab, 40, 10);
    await advance(FRAME_MS);
    expect(seen.at(-1)).toEqual({ offset: 30, width: 80 });
  });
  it('setup을 한 번 호출하고, 캔버스를 기기 픽셀 크기로 맞춘다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const target = canvas();
    new Fullrate({ view: { canvas: target, ...path(spec(drawn)) } });
    await advance(FRAME_MS);
    expect(drawn.contexts).toHaveLength(1);
    expect(drawn.contexts[0]).toMatchObject({
      width: 200,
      height: 100,
      dpr: 2,
    });
    expect([target.width, target.height]).toEqual([400, 200]);
  });
  it('setup 뒤에는 입력이나 post가 없어도 한 번 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    new Fullrate({ view: { canvas: canvas(), ...path(spec(drawn)) } });
    await advance(FRAME_MS);
    expect(drawn.frames).toHaveLength(1);
    expect(drawn.frames[0]).toMatchObject({ frames: {}, data: undefined });
  });
  it('post한 값은 복제해서 넘기므로, 보낸 뒤 객체를 고쳐도 그리기 모듈이 받은 값은 그대로다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(spec(drawn, () => true)) },
    });
    const data = { selected: 1 };
    await advance(FRAME_MS);
    fullrate.post(data);
    await advance(FRAME_MS);
    data.selected = 9;
    await advance(FRAME_MS * 3);
    const posted = drawn.frames.filter((frame) => frame.data !== undefined);
    expect(posted.length).toBeGreaterThan(2);
    expect(posted.every((frame) => frame.data?.selected === 1)).toBe(true);
  });
  it('view.data로 선언한 값은 post하지 않아도 처음 그릴 때부터 data로 받고, post하면 바뀐다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const initial = { selected: 0 };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(spec(drawn)), data: initial },
    });
    initial.selected = 9;
    await advance(FRAME_MS);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(drawn.frames.map((frame) => frame.data)).toEqual([
      { selected: 0 },
      { selected: 1 },
    ]);
  });
  it('그리기 모듈이 emit한 값을 view의 onMessage로 받는다', async () => {
    const onMessage = vi.fn();
    const messenger = defineView({
      setup: (context) => context,
      frame(context, frame) {
        context.emit({ echo: frame.data });
      },
    });
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(messenger), onMessage },
    });
    await advance(FRAME_MS);
    fullrate.post('안녕');
    await advance(FRAME_MS);
    expect(onMessage).toHaveBeenLastCalledWith({ echo: '안녕' });
  });
  it('그룹 요소의 영역을 캔버스 기준으로 layout에 넘기고, 요소 크기가 바뀌면 다시 잰다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const rect = vi.spyOn(tab, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(120, 60, 80, 40));
    const fullrate = new Fullrate({
      groups: { tabs: { elements: [{ element: tab, id: 'home' }] } },
      view: { canvas: canvas(100, 50), ...path(spec(drawn)) },
    });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.layout).toEqual({
      tabs: { home: { x: 20, y: 10, width: 80, height: 40 } },
    });
    rect.mockReturnValue(new DOMRect(120, 60, 160, 40));
    FakeResizeObserver.resize(tab);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.layout.tabs?.home?.width).toBe(160);
  });
  it('post한 데이터를 넘기고, 입력이 없어도 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.post({ selected: 2 });
    await advance(FRAME_MS);
    expect(drawn.frames).toHaveLength(2);
    expect(drawn.frames[1]).toMatchObject({
      frames: {},
      data: { selected: 2 },
    });
  });
  it('frame이 true를 돌려주면 다음 프레임에도 호출하고, false를 돌려주면 멈춘다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    let animating = true;
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(spec(drawn, () => animating)) },
    });
    await advance(FRAME_MS);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS * 5);
    expect(drawn.frames.length).toBeGreaterThan(2);
    animating = false;
    await advance(FRAME_MS * 3);
    const stopped = drawn.frames.length;
    await advance(FRAME_MS * 10);
    expect(drawn.frames).toHaveLength(stopped);
  });
  it('캔버스 크기가 바뀌면 기기 픽셀 크기를 다시 맞추고, resize를 호출한 뒤 다시 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [], resized: [] };
    const target = canvas();
    new Fullrate({ view: { canvas: target, ...path(spec(drawn)) } });
    await advance(FRAME_MS);
    vi.mocked(target.getBoundingClientRect).mockReturnValue(
      new DOMRect(0, 0, 300, 150),
    );
    FakeResizeObserver.resize(target);
    await advance(FRAME_MS);
    expect(drawn.resized).toHaveLength(1);
    expect(drawn.resized?.[0]).toMatchObject({
      width: 300,
      height: 150,
      dpr: 2,
    });
    const drawnOn = drawn.contexts[0]?.canvas;
    expect([drawnOn?.width, drawnOn?.height]).toEqual([600, 300]);
    // 처음 한 번 그리고, 크기가 바뀐 뒤 한 번 더 그린다.
    expect(drawn.frames).toHaveLength(2);
  });
  it('크기가 그대로면 resize를 호출하지 않는다', async () => {
    const drawn: Drawn = { contexts: [], frames: [], resized: [] };
    const target = canvas();
    new Fullrate({ view: { canvas: target, ...path(spec(drawn)) } });
    await advance(FRAME_MS);
    FakeResizeObserver.resize(target);
    await advance(FRAME_MS);
    expect(drawn.resized).toHaveLength(0);
  });
  it('Fullrate를 없애면 캔버스 크기를 더 보지 않는다', async () => {
    const drawn: Drawn = { contexts: [], frames: [], resized: [] };
    const target = canvas();
    const fullrate = new Fullrate({
      view: { canvas: target, ...path(spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.destroy();
    expect(observers.some((observer) => observer.targets.has(target))).toBe(
      false,
    );
  });
  it('Fullrate를 없애거나 setView로 그리기 대상을 바꾸면 그리기 모듈의 destroy를 state와 함께 한 번 호출한다', async () => {
    const destroyed: unknown[] = [];
    const view = (name: string) =>
      defineView({
        setup: () => ({ name }),
        frame: () => false,
        destroy: (state) => destroyed.push(state),
      });
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(view('처음')) },
    });
    await advance(FRAME_MS);
    fullrate.setView({ canvas: canvas(), ...path(view('다음')) });
    await advance(FRAME_MS);
    fullrate.destroy();
    fullrate.destroy();
    await advance(FRAME_MS);
    expect(destroyed).toEqual([{ name: '처음' }, { name: '다음' }]);
  });
  it('Fullrate를 없애면 더는 그리지 않는다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...path(spec(drawn, () => true)) },
    });
    await advance(FRAME_MS);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS * 3);
    fullrate.destroy();
    const drawnBefore = drawn.frames.length;
    await advance(FRAME_MS * 10);
    expect(drawn.frames).toHaveLength(drawnBefore);
  });
});

describe('그리기: 입력 프레임', () => {
  it('누르는 동안 프레임마다 그리고, 그룹 이름을 키로 그 그룹의 프레임을 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    pointer('pointerdown', tab, 100, 50);
    await advance(FRAME_MS);
    pointer('pointermove', tab, 130, 50);
    await advance(FRAME_MS);
    expect(drawn.frames.length).toBeGreaterThanOrEqual(2);
    expect(drawn.frames.at(-1)?.frames.tabs?.pointer?.offset).toEqual({
      x: 30,
      y: 0,
    });
  });
  it('data는 마지막으로 post한 값이고, 그 뒤 입력으로 그릴 때도 그대로 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const fullrate = new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.post({ selected: 1 });
    fullrate.post({ selected: 2 });
    await advance(FRAME_MS);
    pointer('pointerdown', tab, 100, 50);
    await advance(FRAME_MS);
    // 처음 그릴 때는 아직 post한 값이 없다.
    expect(drawn.frames.map((frame) => frame.data)).toEqual([
      undefined,
      { selected: 2 },
      { selected: 2 },
    ]);
  });
  it('그리기 모듈이 받는 위치(point, rect)는 모두 캔버스 기준이다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    vi.spyOn(tab, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(120, 60, 80, 40),
    );
    new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(100, 50), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    pointer('pointerdown', tab, 130, 70);
    await advance(FRAME_MS);
    pointer('pointermove', tab, 150, 70);
    await advance(FRAME_MS);
    const rect = { x: 20, y: 10, width: 80, height: 40 };
    const events = drawn.frames.flatMap(
      (frame) => frame.frames.tabs?.events ?? [],
    );
    expect(
      events.map(({ kind, point, rect }) => ({ kind, point, rect })),
    ).toEqual([
      { kind: 'pressed', point: { x: 30, y: 20 }, rect },
      { kind: 'moved', point: { x: 50, y: 20 }, rect },
    ]);
    const tabs = drawn.frames.at(-1)?.frames.tabs;
    expect(tabs?.pointer).toMatchObject({ point: { x: 50, y: 20 }, rect });
  });
  it('핀치의 가운데도 캔버스 기준으로 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const photo = element();
    new Fullrate({
      groups: { photo: { pinch: true, elements: [photo] } },
      view: { canvas: canvas(100, 50), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    pointer('pointerdown', photo, 130, 70);
    pointer('pointerdown', photo, 230, 70, 2);
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.frames.photo?.pinch).toEqual({
      id: 1,
      origin: { x: 80, y: 20 },
      center: { x: 80, y: 20 },
      scale: 1,
    });
  });
  it('입력이 없는 프레임에도 모든 그룹을 넘기고, 이벤트는 비우고 pointer는 마지막 값을 쓴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const fullrate = new Fullrate({
      groups: { tabs: { elements: [tab] }, sheet: { elements: [element()] } },
      view: {
        canvas: canvas(),
        ...paths['메인 스레드'](spec(drawn, () => true)),
      },
    });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.frames).toEqual({
      tabs: { now: expect.any(Number), events: [], pointer: null, pinch: null },
      sheet: {
        now: expect.any(Number),
        events: [],
        pointer: null,
        pinch: null,
      },
    });
    pointer('pointerdown', tab, 10, 10);
    await advance(FRAME_MS);
    // 누르는 동안 입력 없이 post로만 그린 프레임에도 지금 누르고 있는 pointer가 들어간다.
    fullrate.post({ selected: 1 });
    await advance(0);
    expect(drawn.frames.at(-1)?.frames.tabs).toMatchObject({
      events: [],
      pointer: { id: 0 },
    });
  });
  it('누를 때 요소의 영역을 다시 재므로, 크기 변화 없이 자리를 옮긴 요소도 layout이 맞다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const rect = vi.spyOn(tab, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(0, 0, 80, 40));
    new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    rect.mockReturnValue(new DOMRect(50, 30, 80, 40));
    pointer('pointerdown', tab, 60, 40);
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.layout.tabs?.[0]).toEqual({
      x: 50,
      y: 30,
      width: 80,
      height: 40,
    });
  });
  it('그리기 모듈을 가져오는 동안 온 입력도 이벤트를 잃지 않고 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const view = spec(drawn);
    new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: {
        canvas: canvas(),
        load: () =>
          new Promise<typeof view>((resolve) =>
            setTimeout(() => resolve(view), FRAME_MS * 4),
          ),
      },
    });
    pointer('pointerdown', tab, 0, 0);
    await advance(FRAME_MS);
    pointer('pointermove', tab, 30, 0);
    await advance(FRAME_MS * 5);
    const kinds = drawn.frames.flatMap((frame) =>
      (frame.frames.tabs?.events ?? []).map((event) => event.kind),
    );
    expect(kinds).toEqual(['pressed', 'moved']);
  });
  it('onFrame 안에서 post한 값은 같은 프레임의 그리기에 함께 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    let fullrate: Fullrate | null = null;
    fullrate = new Fullrate({
      groups: {
        tabs: {
          elements: [tab],
          onFrame: ({ events }) => {
            if (events.some((event) => event.kind === 'pressed')) {
              fullrate?.post({ selected: 7 });
            }
          },
        },
      },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    pointer('pointerdown', tab, 0, 0);
    await advance(FRAME_MS);
    const pressed = drawn.frames.find((frame) =>
      frame.frames.tabs?.events.some((event) => event.kind === 'pressed'),
    );
    expect(pressed?.data).toEqual({ selected: 7 });
  });
  it('scrolls에 스크롤 영역의 위치를 늘 넘기고, 스크롤하면 그 위치로 다시 그린다', async () => {
    fakeScrolling();
    const drawn: Drawn = { contexts: [], frames: [] };
    const list = element();
    Object.defineProperty(list, 'scrollHeight', { value: 900 });
    Object.defineProperty(list, 'clientHeight', { value: 300 });
    Object.defineProperty(list, 'scrollWidth', { value: 200 });
    Object.defineProperty(list, 'clientWidth', { value: 200 });
    list.scrollTop = 120;
    new Fullrate({
      scrolls: { list: { element: list } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.scrolls.list).toMatchObject({
      position: { x: 0, y: 120 },
      velocity: { x: 0, y: 0 },
      max: { x: 0, y: 600 },
    });
    list.scrollTop = 200;
    list.dispatchEvent(new Event('scroll'));
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.scrolls.list?.position.y).toBe(200);
    // scroll 이벤트 없이 위치만 바뀌어도, 스크롤 중인 동안은 프레임마다 읽어 다시 그린다.
    list.scrollTop = 260;
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.scrolls.list?.position.y).toBe(260);
    restoreScrolling();
  });
  it('화면이 스크롤되어도 그것만으로는 다시 그리지 않고, 다음에 그릴 때 영역을 다시 잰다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const rect = vi.spyOn(tab, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(0, 0, 80, 40));
    const fullrate = new Fullrate({
      groups: { tabs: { elements: [tab] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    const count = drawn.frames.length;
    rect.mockReturnValue(new DOMRect(0, 30, 80, 40));
    window.dispatchEvent(new Event('scroll'));
    await advance(FRAME_MS);
    expect(drawn.frames).toHaveLength(count);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.layout.tabs?.[0]?.y).toBe(30);
  });
  it('같은 시각에 온 여러 그룹의 프레임을 한 번에 넘긴다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const tab = element();
    const sheet = element();
    new Fullrate({
      groups: { tabs: { elements: [tab] }, sheet: { elements: [sheet] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    tab.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }),
    );
    sheet.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 2 }),
    );
    await advance(FRAME_MS);
    expect(Object.keys(drawn.frames.at(-1)?.frames ?? {}).sort()).toEqual([
      'sheet',
      'tabs',
    ]);
  });
  it('나중에 더한 그룹의 프레임도 넘기고, 뺀 그룹의 프레임은 넘기지 않는다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const card = element();
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.addGroup('cards', { elements: [card] });
    pointer('pointerdown', card, 0, 0);
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.frames.cards).toBeDefined();
    pointer('pointerup', card, 0, 0);
    fullrate.removeGroup('cards');
    await advance(FRAME_MS * 3);
    expect(drawn.frames.at(-1)?.frames.cards).toBeUndefined();
  });
  it('그룹을 빼면 한 번 더 그려, 그리기 모듈이 뺀 그룹을 지우게 한다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      groups: { rows: { elements: [element()] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.removeGroup('rows');
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.layout).toEqual({});
  });
  it('스크롤 영역을 빼면 한 번 더 그려, 뺀 영역을 scrolls에서 지운다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      scrolls: { list: { element: element() } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.removeScroll('list');
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.scrolls).toEqual({});
  });
  it('그룹에 요소를 더하거나 빼면 누르지 않아도 다시 그려 layout에 바로 반영한다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const first = element();
    const second = element();
    const fullrate = new Fullrate({
      groups: { rows: { elements: [{ element: first, id: 'a' }] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.group('rows').add({ element: second, id: 'b' });
    await advance(FRAME_MS);
    expect(Object.keys(drawn.frames.at(-1)?.layout.rows ?? {})).toEqual([
      'a',
      'b',
    ]);
    fullrate.group('rows').remove(first);
    await advance(FRAME_MS);
    expect(Object.keys(drawn.frames.at(-1)?.layout.rows ?? {})).toEqual(['b']);
  });
  it('그룹에서 뺀 요소는 크기가 바뀌어도 다시 그리지 않는다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const row = element();
    const fullrate = new Fullrate({
      groups: { rows: { elements: [row] } },
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    fullrate.group('rows').remove(row);
    await advance(FRAME_MS);
    const count = drawn.frames.length;
    FakeResizeObserver.resize(row);
    await advance(FRAME_MS);
    expect(drawn.frames).toHaveLength(count);
  });
});

describe('그리기: 경로 고르기와 메서드', () => {
  it('Apple의 WebKit이 아니면 worker를 줘도 메인 스레드에서 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const worker = vi.fn();
    // OffscreenCanvas를 쓸 수 있어도 메인 스레드로 화면 주사율을 내므로 워커를 쓰지 않는다.
    HTMLCanvasElement.prototype.transferControlToOffscreen = () =>
      ({}) as OffscreenCanvas;
    new Fullrate({
      view: {
        canvas: canvas(),
        ...paths['메인 스레드'](spec(drawn)),
        worker: worker as never,
      },
    });
    await advance(FRAME_MS);
    expect(worker).not.toHaveBeenCalled();
    expect(drawn.contexts).toHaveLength(1);
  });
  it('transferControlToOffscreen이 없는 WebKit(iOS 16.0~16.3)에서는 메인 스레드에서 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const worker = vi.fn();
    vi.stubGlobal('GestureEvent', class {});
    new Fullrate({
      view: {
        canvas: canvas(),
        ...paths['메인 스레드'](spec(drawn)),
        worker: worker as never,
      },
    });
    await advance(FRAME_MS);
    expect(worker).not.toHaveBeenCalled();
    expect(drawn.contexts).toHaveLength(1);
  });
  it('워커로 그릴 때는 setup에 넘긴 캔버스(OffscreenCanvas)를 준다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const target = canvas();
    new Fullrate({ view: { canvas: target, ...paths.워커(spec(drawn)) } });
    await advance(FRAME_MS);
    expect(drawn.contexts[0]?.canvas).toEqual({ transferred: target });
  });
  it('setView로 그리기 대상을 나중에 정하거나 바꾸고, null이면 그만 그린다', async () => {
    const first: Drawn = { contexts: [], frames: [] };
    const second: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate();
    fullrate.setView({
      canvas: canvas(),
      ...paths['메인 스레드'](spec(first)),
    });
    await advance(FRAME_MS);
    fullrate.setView({
      canvas: canvas(),
      ...paths['메인 스레드'](spec(second)),
    });
    await advance(FRAME_MS);
    const firstDrawn = first.frames.length;
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(first.frames).toHaveLength(firstDrawn);
    expect(second.frames.at(-1)?.data).toEqual({ selected: 1 });
    fullrate.setView(null);
    expect(() => fullrate.post({ selected: 2 })).toThrow(Error);
  });
  it('워커로 넘긴 캔버스로 그리기 대상을 다시 정하면 오류로 알리고, 그리던 대상은 그대로 그린다', async () => {
    const first: Drawn = { contexts: [], frames: [] };
    const second: Drawn = { contexts: [], frames: [] };
    const target = canvas();
    const fullrate = new Fullrate({
      view: { canvas: target, ...paths.워커(spec(first)) },
    });
    await advance(FRAME_MS);
    expect(() =>
      fullrate.setView({ canvas: target, ...paths.워커(spec(second)) }),
    ).toThrow(Error);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(first.frames.at(-1)?.data).toEqual({ selected: 1 });
    expect(second.contexts).toHaveLength(0);
  });
  it('복제할 수 없는 data로 그리기 대상을 바꾸면 오류로 알리고, 그리던 대상은 그대로 그린다', async () => {
    const first: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(first)) },
    });
    await advance(FRAME_MS);
    expect(() =>
      fullrate.setView({
        canvas: canvas(),
        ...paths['메인 스레드'](spec(first)),
        data: { selected: () => 1 } as never,
      }),
    ).toThrow(TypeError);
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(first.frames.at(-1)?.data).toEqual({ selected: 1 });
  });
  it.each([
    ['객체가 아닌 view', () => 3, /view must be an object/],
    [
      'load가 없는 view',
      () => ({ canvas: canvas() }),
      /view\.load must be a function/,
    ],
    [
      '함수가 아닌 worker',
      () => ({ canvas: canvas(), load: () => Promise.reject(), worker: 3 }),
      /view\.worker must be a function/,
    ],
    [
      '함수가 아닌 onMessage',
      () => ({ canvas: canvas(), load: () => Promise.reject(), onMessage: 3 }),
      /view\.onMessage must be a function/,
    ],
    ['false인 view', () => false, /view must be an object/],
  ])('%s를 만들 때 TypeError로 알린다', (_, view, message) => {
    const create = () => new Fullrate({ view: view() as never });
    expect(create).toThrow(TypeError);
    expect(create).toThrow(message);
  });
  it('setView에 null 말고 객체가 아닌 값을 넘기면 TypeError로 알리고, 그리던 대상은 그대로 그린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    await advance(FRAME_MS);
    expect(() => fullrate.setView(0 as never)).toThrow(
      /view must be an object/,
    );
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(drawn.frames.at(-1)?.data).toEqual({ selected: 1 });
  });
  it('view가 null이면 그리지 않는 것으로 본다', () => {
    expect(() => new Fullrate({ view: null as never }).post({})).toThrow(
      /No drawing target/,
    );
  });
  it('worker()가 오류를 던지는 설정으로 그리기 대상을 바꾸면 오류로 알리고, 그리던 대상은 그대로 그린다', async () => {
    const first: Drawn = { contexts: [], frames: [] };
    const second: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths.워커(spec(first)) },
    });
    await advance(FRAME_MS);
    expect(() =>
      fullrate.setView({
        canvas: canvas(),
        ...paths.워커(spec(second)),
        worker: () => {
          throw new Error('no worker');
        },
      }),
    ).toThrow('no worker');
    fullrate.post({ selected: 1 });
    await advance(FRAME_MS);
    expect(first.frames.at(-1)?.data).toEqual({ selected: 1 });
  });
  it('worker()가 오류를 던지면 캔버스를 워커로 넘기지 않아, 같은 캔버스를 다시 쓸 수 있다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const target = canvas();
    const failing = {
      ...paths.워커(spec(drawn)),
      worker: () => {
        throw new Error('no worker');
      },
    };
    expect(
      () => new Fullrate({ view: { canvas: target, ...failing } }),
    ).toThrow('no worker');
    expect(() =>
      new Fullrate({
        view: { canvas: target, ...paths.워커(spec(drawn)) },
      }).destroy(),
    ).not.toThrow();
  });
  it('워커로 넘긴 캔버스는 Fullrate를 없앤 뒤에도 새 Fullrate의 그리기 대상으로 쓸 수 없다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const target = canvas();
    new Fullrate({
      view: { canvas: target, ...paths.워커(spec(drawn)) },
    }).destroy();
    expect(
      () =>
        new Fullrate({ view: { canvas: target, ...paths.워커(spec(drawn)) } }),
    ).toThrow(Error);
  });
  it('모듈을 가져오는 동안 그리기 대상을 바꾸면 이전 모듈의 setup은 호출하지 않는다', async () => {
    const first: Drawn = { contexts: [], frames: [] };
    const second: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(first)) },
    });
    fullrate.setView({
      canvas: canvas(),
      ...paths['메인 스레드'](spec(second)),
    });
    await advance(FRAME_MS);
    expect([first.contexts.length, second.contexts.length]).toEqual([0, 1]);
  });
  it('그리기 모듈을 가져오지 못하면 무엇이 실패했는지 콘솔 오류로 알린다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('network');
    new Fullrate({
      view: { canvas: canvas(), load: () => Promise.reject(cause) },
    });
    await advance(FRAME_MS);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('view.load'),
      cause,
    );
    error.mockRestore();
  });
  it('그리기 모듈의 setup이 오류를 던지면 load가 아니라 setup에서 실패했다고 콘솔 오류로 알린다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('no context');
    const view = defineView({
      setup: () => {
        throw cause;
      },
      frame: () => false,
    });
    new Fullrate({
      view: { canvas: canvas(), load: () => Promise.resolve(view) },
    });
    await advance(FRAME_MS);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('setup()'),
      cause,
    );
    expect(error).not.toHaveBeenCalledWith(
      expect.stringContaining('view.load()'),
      cause,
    );
    error.mockRestore();
  });
  it.each(Object.entries(paths))(
    '그리기 모듈의 resize가 오류를 던지면(%s) resize에서 실패했다고 콘솔 오류로 알리고, 다음 그리기를 이어 간다',
    async (_, path) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const cause = new Error('bad resize');
      let frames = 0;
      const view = defineView({
        setup: () => null,
        frame: () => {
          frames += 1;
          return false;
        },
        resize: () => {
          throw cause;
        },
      });
      const target = canvas();
      new Fullrate({ view: { canvas: target, ...path(view) } });
      await advance(FRAME_MS);
      const drawn = frames;
      vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 300, 100),
      );
      FakeResizeObserver.resize(target);
      await advance(FRAME_MS);
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/^fullrate: .*resize\(\)/),
        cause,
      );
      expect(frames).toBeGreaterThan(drawn);
      error.mockRestore();
    },
  );
  it.each(Object.entries(paths))(
    '그리기 모듈의 frame이 오류를 던지면(%s) frame에서 실패했다고 콘솔 오류로 알리고, 다음에도 다시 그린다',
    async (_, path) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const cause = new Error('bad frame');
      let calls = 0;
      const view = defineView({
        setup: () => null,
        frame: () => {
          calls += 1;
          throw cause;
        },
      });
      const fullrate = new Fullrate({
        view: { canvas: canvas(), ...path(view) },
      });
      await advance(FRAME_MS);
      fullrate.post(null);
      await advance(FRAME_MS);
      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/^fullrate: .*frame\(\)/),
        cause,
      );
      expect(calls).toBe(2);
      error.mockRestore();
    },
  );
  it('워커에서 그리기 모듈 밖의 오류가 나면 워커에서 실패했다고 한 번만 콘솔 오류로 알린다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('import failed');
    let created: FakeWorker | null = null;
    const { worker, ...rest } = paths.워커(spec({ contexts: [], frames: [] }));
    new Fullrate({
      view: {
        canvas: canvas(),
        ...rest,
        worker: () => {
          created = worker() as unknown as FakeWorker;
          return created as unknown as Worker;
        },
      },
    });
    const event = new ErrorEvent('error', { error: cause, cancelable: true });
    (created as FakeWorker | null)?.onerror?.(event);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('worker'),
      cause,
    );
    // 막지 않으면 브라우저가 같은 오류를 처리하지 않은 오류로 한 번 더 알린다.
    expect(event.defaultPrevented).toBe(true);
    error.mockRestore();
  });
  it.each([
    ['load가 undefined를 돌려주면', () => Promise.resolve(undefined)],
    [
      'load가 frame이 없는 객체를 돌려주면',
      () => Promise.resolve({ setup: () => null }),
    ],
  ])('%s 무엇이 잘못됐는지 콘솔 오류로 알린다', async (_, load) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    new Fullrate({ view: { canvas: canvas(), load: load as never } });
    await advance(FRAME_MS);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('view.load() must resolve to a drawing module'),
    );
    error.mockRestore();
  });
  it('worker가 Worker가 아닌 값을 돌려주면 캔버스를 넘기기 전에 TypeError로 알린다', () => {
    const target = canvas();
    const config = {
      canvas: target,
      ...paths.워커(spec({ contexts: [], frames: [] })),
    };
    expect(
      () => new Fullrate({ view: { ...config, worker: () => ({}) as Worker } }),
    ).toThrow(/view\.worker\(\) must return a Worker/);
    expect(() => new Fullrate({ view: config }).destroy()).not.toThrow();
  });
  it('워커로 넘기지 못하는 캔버스면 만든 워커를 끝내고 무엇이 잘못됐는지 알린다', () => {
    const target = canvas();
    const { worker, ...rest } = paths.워커(spec({ contexts: [], frames: [] }));
    HTMLCanvasElement.prototype.transferControlToOffscreen = () => {
      throw new DOMException('has a context', 'InvalidStateError');
    };
    let created: FakeWorker | null = null;
    const create = () =>
      new Fullrate({
        view: {
          canvas: target,
          ...rest,
          worker: () => {
            created = worker() as unknown as FakeWorker;
            return created as unknown as Worker;
          },
        },
      });
    expect(create).toThrow(/can't be handed to a worker/);
    expect(created).toMatchObject({ terminated: true });
  });
  it('워커 안에서 그리기 모듈의 setup이 오류를 던지면 setup에서 실패했다고 콘솔 오류로 알린다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('no context');
    const view = defineView({
      setup: () => {
        throw cause;
      },
      frame: () => false,
    });
    new Fullrate({ view: { canvas: canvas(), ...paths.워커(view) } });
    await advance(FRAME_MS);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('setup()'),
      cause,
    );
    error.mockRestore();
  });
  it('serveView를 부르지 않은 워커도 Fullrate를 없애면 끝낸다', async () => {
    const silent = {
      terminated: false,
      onmessage: null,
      onerror: null,
      postMessage() {},
      terminate() {
        this.terminated = true;
      },
    };
    const fullrate = new Fullrate({
      view: {
        canvas: canvas(),
        ...paths.워커(spec({ contexts: [], frames: [] })),
        worker: () => silent as never,
      },
    });
    await advance(FRAME_MS);
    fullrate.destroy();
    await advance(1000);
    expect(silent.terminated).toBe(true);
  });
  it('복제할 수 없는 값을 post하면 post()에서 무엇이 잘못됐는지 TypeError로 알린다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const fullrate = new Fullrate({
      view: { canvas: canvas(), ...paths['메인 스레드'](spec(drawn)) },
    });
    expect(() => fullrate.post({ selected: () => 1 } as never)).toThrow(
      TypeError,
    );
    expect(() => fullrate.post({ selected: () => 1 } as never)).toThrow(
      /post\(\)/,
    );
  });
  it.each(Object.entries(paths))(
    '그리기 모듈의 destroy가 오류를 던져도(%s) 나머지 정리를 마치고 콘솔 오류로 알린다',
    async (_, path) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const cause = new Error('cleanup failed');
      const el = element();
      const view = defineView({
        setup: () => ({}),
        frame: () => false,
        destroy: () => {
          throw cause;
        },
      });
      const workers: FakeWorker[] = [];
      const route = path(view);
      const config = {
        canvas: canvas(),
        ...route,
        ...('worker' in route
          ? {
              worker: () => {
                const worker = new FakeWorker(view);
                workers.push(worker);
                return worker as unknown as Worker;
              },
            }
          : {}),
      };
      const fullrate = new Fullrate({
        groups: { tabs: { elements: [el] } },
        view: config,
      });
      await advance(FRAME_MS);
      expect(() => fullrate.destroy()).not.toThrow();
      await advance(FRAME_MS);
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('destroy()'),
        cause,
      );
      expect(el.style.touchAction).toBe('');
      expect(workers.filter((worker) => !worker.terminated)).toEqual([]);
      error.mockRestore();
    },
  );
  it.each(Object.entries(paths))(
    '그리기 모듈이 복제할 수 없는 값을 emit하면(%s) emit()에서 TypeError로 알린다',
    async (_, path) => {
      const contexts: ViewContext[] = [];
      const view = defineView({
        setup: (context) => {
          contexts.push(context);
          return {};
        },
        frame: () => false,
      });
      new Fullrate({ view: { canvas: canvas(), ...path(view) } });
      await advance(FRAME_MS);
      const emit = contexts[0]?.emit;
      expect(() => emit?.({ run: () => 1 })).toThrow(TypeError);
      expect(() => emit?.({ run: () => 1 })).toThrow(/emit\(\)/);
    },
  );
  it('view 설정의 알 수 없는 키는 콘솔 경고로 알린다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drawn: Drawn = { contexts: [], frames: [] };
    new Fullrate({
      view: {
        canvas: canvas(),
        ...paths['메인 스레드'](spec(drawn)),
        onmessage: () => {},
      } as never,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("'onmessage'"));
    warn.mockRestore();
  });
  it('Fullrate를 없애면 워커를 끝낸다', async () => {
    const drawn: Drawn = { contexts: [], frames: [] };
    const { worker, ...rest } = paths.워커(spec(drawn));
    let created: FakeWorker | null = null;
    const fullrate = new Fullrate({
      view: {
        canvas: canvas(),
        ...rest,
        worker: () => {
          created = worker() as unknown as FakeWorker;
          return created as unknown as Worker;
        },
      },
    });
    await advance(FRAME_MS);
    fullrate.destroy();
    // 워커가 그리기 모듈의 destroy를 호출한 뒤에 끝낸다.
    await advance(FRAME_MS);
    expect(created).toMatchObject({ terminated: true });
  });
  it('그리기 대상이 없는데 post하면 오류로 알린다', () => {
    expect(() => new Fullrate().post({})).toThrow(Error);
  });
  it('post와 view.data는 그리기 모듈의 Data 타입으로 검사한다', () => {
    const view = defineView<null, { selected: number }>({
      setup: () => null,
      frame: () => false,
    });
    const load = () => Promise.resolve(view);
    const fullrate = new Fullrate({
      view: { canvas: canvas(), load, data: { selected: 0 } },
    });
    fullrate.post({ selected: 1 });
    // @ts-expect-error 그리기 모듈의 Data와 다른 값은 보낼 수 없다.
    fullrate.post({ selected: '1' });
    // @ts-expect-error 선언한 data도 같은 타입이어야 한다.
    new Fullrate({ view: { canvas: canvas(), load, data: { picked: 0 } } });
    expect(fullrate.driver).toBe('pointer');
  });
  it('그리기 모듈이 정한 Message 타입으로 emit을 검사하고, onMessage는 그 타입을 받는다', async () => {
    const received: number[] = [];
    const view = defineView<null, { selected: number }, { score: number }>({
      setup: ({ emit }) => {
        emit({ score: 3 });
        // @ts-expect-error Message와 다른 값은 emit할 수 없다.
        expect(() => emit({ score: () => 1 })).toThrow(TypeError);
        return null;
      },
      frame: () => false,
    });
    new Fullrate({
      view: {
        canvas: canvas(),
        load: () => Promise.resolve(view),
        onMessage: (message) => received.push(message.score),
      },
    });
    await advance(FRAME_MS);
    expect(received).toEqual([3]);
  });
  it('setView는 선언과 같은 모양의 설정을 받는다', () => {
    const config: ViewConfig = {
      canvas: canvas(),
      load: () => Promise.resolve(spec({ contexts: [], frames: [] })),
    };
    expect(() => new Fullrate().setView(config)).not.toThrow();
  });
});
