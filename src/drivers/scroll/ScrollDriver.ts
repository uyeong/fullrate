import { ReadLoop } from './ReadLoop';
import { FrameClock } from '../../core/clock';
import { createGroup } from '../../core/group';
import { calibrate, offsetOf, UNCALIBRATED } from '../../core/tracking';
import { nextReadAt } from '../../core/vsync';
import { both, listenPinch, listenPointer } from '../shared/pointerInput';

import type { ResolvedConfig } from '../../config/config';
import type { InputSink } from '../../core/group';
import type { AxisTracking } from '../../core/tracking';
import type { Axis, Driver, GroupConfig, GroupHandle, Point } from '../Driver';

// 스크롤 영역의 여유 거리(CSS 픽셀). 가운데에서 시작해 양쪽으로 이만큼 끌 수 있다.
// 끝단에 닿으면 터치 이벤트의 위치로 대신 읽으므로, 이 값은 읽기 정밀도에만 영향을 준다.
const SLACK = 20000;
const OVERLAY = 'data-fullrate-overlay';
const STYLE = `[${OVERLAY}]{scrollbar-width:none}[${OVERLAY}]::-webkit-scrollbar{display:none}`;

interface Tracking {
  identifier: number;
  start: Point;
  last: Point;
  touch: Point;
  x: AxisTracking;
  y: AxisTracking;
}

interface ScrollReading {
  delta: Point;
  edge: { x: boolean; y: boolean };
}

const styled = new WeakMap<
  Document,
  { style: HTMLStyleElement; users: number }
>();

function injectStyle(doc: Document) {
  const entry = styled.get(doc) ?? {
    style: doc.createElement('style'),
    users: 0,
  };
  if (entry.users === 0) {
    entry.style.setAttribute(OVERLAY, '');
    entry.style.textContent = STYLE;
    doc.head.append(entry.style);
    styled.set(doc, entry);
  }
  entry.users += 1;
  return () => {
    entry.users -= 1;
    if (entry.users === 0) {
      entry.style.remove();
    }
  };
}

// 브라우저는 scrollLeft와 scrollTop을 정수로 반올림한다. 그래서 스크롤 영역을 기기 픽셀 비율(dpr)만큼 키우고 CSS로 1/dpr만큼 줄인다.
// 그러면 정수 1이 1/dpr CSS 픽셀이 되어, 기기 픽셀 단위로 읽을 수 있다.
function createOverlay(axis: Axis, dpr: number) {
  const overlay = document.createElement('div');
  const plane = document.createElement('div');
  const scrollsX = axis !== 'y';
  const scrollsY = axis !== 'x';
  overlay.setAttribute(OVERLAY, '');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.tabIndex = -1;
  Object.assign(overlay.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${100 * dpr}%`,
    height: `${100 * dpr}%`,
    transform: `scale(${1 / dpr})`,
    transformOrigin: '0 0',
    overflowX: scrollsX ? 'scroll' : 'hidden',
    overflowY: scrollsY ? 'scroll' : 'hidden',
    overscrollBehaviorX: scrollsX ? 'contain' : 'auto',
    overscrollBehaviorY: scrollsY ? 'contain' : 'auto',
    zIndex: '2147483647',
  });
  Object.assign(plane.style, {
    width: `calc(100% + ${SLACK * 2 * dpr}px)`,
    height: `calc(100% + ${SLACK * 2 * dpr}px)`,
  });
  overlay.append(plane);
  return overlay;
}

function center(overlay: HTMLElement, dpr: number) {
  overlay.scrollLeft = SLACK * dpr;
  overlay.scrollTop = SLACK * dpr;
}

function readScroll(overlay: HTMLElement, dpr: number): ScrollReading {
  const {
    scrollLeft,
    scrollTop,
    scrollWidth,
    scrollHeight,
    clientWidth,
    clientHeight,
  } = overlay;
  return {
    delta: {
      x: (SLACK * dpr - scrollLeft) / dpr,
      y: (SLACK * dpr - scrollTop) / dpr,
    },
    edge: {
      x: scrollLeft <= 0 || scrollLeft >= scrollWidth - clientWidth,
      y: scrollTop <= 0 || scrollTop >= scrollHeight - clientHeight,
    },
  };
}

// 끝난 손가락은 changedTouches에만 있다. touches는 아직 닿아 있는 손가락이다.
function endedTouch(event: TouchEvent, identifier: number) {
  return Array.from(event.changedTouches).find(
    (touch) => touch.identifier === identifier,
  );
}

// touches는 화면에 닿아 있는 모든 손가락이다. 다른 요소를 누른 손가락은 이 요소의 두 번째 포인터가 아니다.
function touchesOn(element: HTMLElement, list: TouchList) {
  return Array.from(list).filter(
    (touch) => touch.target instanceof Node && element.contains(touch.target),
  );
}

function touchOf(event: TouchEvent, identifier: number) {
  const touches = [
    ...Array.from(event.changedTouches),
    ...Array.from(event.touches),
  ];
  return touches.find((touch) => touch.identifier === identifier);
}

class ScrollDriver implements Driver {
  readonly kind = 'scroll';
  #config: ResolvedConfig | null = null;
  #loop: ReadLoop | null = null;
  #clock: FrameClock | null = null;
  // 이 드라이버의 요소를 누르고 있는 손가락이다. 이 손가락이 있으면 다른 그룹에 하나씩 둔 두 손가락의 확대 제스처도 막는다.
  readonly #touching = new Set<number>();
  readonly #onGesture = (event: Event) => {
    if (this.#touching.size > 0) {
      event.preventDefault();
    }
  };

  get clock() {
    if (!this.#clock) {
      throw new Error('init() must be called first.');
    }
    return this.#clock;
  }

  init(config: ResolvedConfig) {
    this.#config = config;
    this.#loop = new ReadLoop(config, nextReadAt);
    this.#clock = new FrameClock(this.#loop);
    // Safari는 터치 이벤트를 막아도 화면 확대 제스처를 따로 시작한다. 손가락이 서로 다른 요소에 있으면 제스처 이벤트가 요소로 오지 않을 수 있어 문서에서 듣는다.
    document.addEventListener('gesturestart', this.#onGesture);
    document.addEventListener('gesturechange', this.#onGesture);
  }

  group(group: GroupConfig, name: string): GroupHandle {
    if (!this.#config || !this.#loop || !this.#clock) {
      throw new Error('init() must be called first.');
    }
    const loop = this.#loop;
    const touching = this.#touching;
    const points = new Map<number, Point>();
    return createGroup({
      config: this.#config,
      clock: this.#clock,
      listen: (element, axis, sink) =>
        listen(loop, element, axis, sink, points, touching),
      group,
      name,
    });
  }

  destroy() {
    this.#loop?.destroy();
    document.removeEventListener('gesturestart', this.#onGesture);
    document.removeEventListener('gesturechange', this.#onGesture);
  }
}

// 터치가 없는 기기(macOS Safari)에는 스크롤 오버레이가 할 일이 없다. 오버레이를 두면 트랙패드 스크롤만 가로채므로, 요소에서 포인터 이벤트를 받는다.
function listen(
  loop: ReadLoop,
  element: HTMLElement,
  axis: Axis,
  sink: InputSink,
  points: Map<number, Point>,
  touching: Set<number>,
) {
  if (!(navigator.maxTouchPoints > 0)) {
    return both(
      listenPointer(element, element, axis, sink),
      listenPinch(element, sink, points),
    );
  }
  return both(
    both(listenTouch(loop, element, axis, sink), blockZoom(element, touching)),
    listenTouchPinch(element, sink, points),
  );
}

// pointer 드라이버가 touch-action으로 막는 것과 같게, pinch 설정과 상관없이 막는다.
// touchmove를 막으면 이 요소의 스크롤도 멈춘다. 그래서 다른 요소의 손가락까지 세어 touchmove를 막지 않고, 그 경우는 제스처 이벤트만 막는다.
function blockZoom(element: HTMLElement, touching: Set<number>) {
  const owned = new Set<number>();
  const onStart = (event: TouchEvent) => {
    for (const touch of touchesOn(element, event.changedTouches)) {
      owned.add(touch.identifier);
      touching.add(touch.identifier);
    }
  };
  const onMove = (event: TouchEvent) => {
    if (touchesOn(element, event.touches).length > 1) {
      event.preventDefault();
    }
  };
  const onEnd = (event: TouchEvent) => {
    for (const touch of Array.from(event.changedTouches)) {
      owned.delete(touch.identifier);
      touching.delete(touch.identifier);
    }
  };
  element.addEventListener('touchstart', onStart, { passive: true });
  element.addEventListener('touchmove', onMove, { passive: false });
  element.addEventListener('touchend', onEnd, { passive: true });
  element.addEventListener('touchcancel', onEnd, { passive: true });
  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchmove', onMove);
    element.removeEventListener('touchend', onEnd);
    element.removeEventListener('touchcancel', onEnd);
    for (const id of owned) {
      touching.delete(id);
    }
  };
}

// 스크롤 위치로는 두 손가락 사이의 거리를 알 수 없으므로, 핀치는 터치 이벤트로 읽는다. iOS는 터치 이벤트를 1초에 60번 보낸다.
// 오버레이의 이벤트가 요소로 올라오므로 요소에서 듣는다. points는 그룹의 요소들이 함께 쓴다.
function listenTouchPinch(
  element: HTMLElement,
  sink: InputSink,
  points: Map<number, Point>,
) {
  const owned = new Set<number>();
  const report = () => {
    const [a, b] = [...points.values()];
    sink.pinch(a && b ? [a, b] : null);
  };
  const onStart = (event: TouchEvent) => {
    for (const touch of touchesOn(element, event.changedTouches)) {
      owned.add(touch.identifier);
      points.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
    }
    report();
  };
  const onMove = (event: TouchEvent) => {
    for (const touch of Array.from(event.touches)) {
      if (points.has(touch.identifier)) {
        points.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
      }
    }
    report();
  };
  const onEnd = (event: TouchEvent) => {
    for (const touch of Array.from(event.changedTouches)) {
      owned.delete(touch.identifier);
      points.delete(touch.identifier);
    }
    report();
  };
  const listeners = [
    ['touchstart', onStart],
    ['touchmove', onMove],
    ['touchend', onEnd],
    ['touchcancel', onEnd],
  ] as const;
  for (const [type, listener] of listeners) {
    element.addEventListener(type, listener, { passive: true });
  }
  return () => {
    for (const [type, listener] of listeners) {
      element.removeEventListener(type, listener);
    }
    if (owned.size > 0) {
      for (const id of owned) {
        points.delete(id);
      }
      report();
    }
  };
}

function listenTouch(
  loop: ReadLoop,
  element: HTMLElement,
  axis: Axis,
  sink: InputSink,
) {
  const dpr = window.devicePixelRatio || 1;
  const overlay = createOverlay(axis, dpr);
  const position = element.style.position;
  const isolation = element.style.isolation;
  let tracking: Tracking | null = null;
  // 탭이면 다음 click을 아래 요소로 넘기고, 끌었으면 버린다. null이면 이 오버레이가 만든 click이 아니다.
  let pendingClick: Point | false | null = null;
  const sampleAt = (current: Tracking, at: number) => {
    const { delta, edge } = readScroll(overlay, dpr);
    const x = offsetOf(current.x, current.touch.x, delta.x, edge.x);
    const y = offsetOf(current.y, current.touch.y, delta.y, edge.y);
    return { x: current.start.x + x, y: current.start.y + y, at };
  };
  const read = (at: number) => {
    if (!tracking) {
      return;
    }
    const sample = sampleAt(tracking, at);
    if (sample.x !== tracking.last.x || sample.y !== tracking.last.y) {
      tracking.last = { x: sample.x, y: sample.y };
      sink.move(sample);
    }
  };
  const follow = (event: TouchEvent) => {
    const touch = tracking && touchOf(event, tracking.identifier);
    if (!tracking || !touch) {
      return;
    }
    const { delta, edge } = readScroll(overlay, dpr);
    tracking.touch = {
      x: touch.clientX - tracking.start.x,
      y: touch.clientY - tracking.start.y,
    };
    tracking.x = calibrate(tracking.x, tracking.touch.x, delta.x, edge.x);
    tracking.y = calibrate(tracking.y, tracking.touch.y, delta.y, edge.y);
  };
  // 헤드리스 Chrome의 터치 흉내에서는 요소를 감싼 페이지가 스크롤을 가져가도 touchcancel이 오지 않았다. 그래서 손가락이 움직인 뒤에
  // 감싼 영역이 스크롤되면, pointer 드라이버가 받는 pointercancel처럼 취소한다. 손가락이 움직이기 전의 스크롤은 누르기 전 관성의 끝일 수 있어 넘긴다.
  const onPageScroll = (event: Event) => {
    const { target } = event;
    const encloses =
      target instanceof Document ||
      (target instanceof Element && target.contains(element));
    if (!tracking || !encloses) {
      return;
    }
    if (tracking.touch.x === 0 && tracking.touch.y === 0) {
      return;
    }
    sink.cancel(performance.now());
    pendingClick = false;
    finish();
  };
  const finish = () => {
    tracking = null;
    document.removeEventListener('scroll', onPageScroll, { capture: true });
    loop.stopReading(read);
    // 손을 뗀 뒤의 관성 스크롤을 멈추고, 다음 누르기를 위해 가운데로 돌려 둔다.
    overlay.style.overflow = 'hidden';
    requestAnimationFrame(() => {
      center(overlay, dpr);
      overlay.style.overflowX = axis !== 'y' ? 'scroll' : 'hidden';
      overlay.style.overflowY = axis !== 'x' ? 'scroll' : 'hidden';
    });
  };
  const onStart = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (tracking || !touch) {
      return;
    }
    const at = performance.now();
    const rect = DOMRectReadOnly.fromRect(element.getBoundingClientRect());
    if (!sink.press({ x: touch.clientX, y: touch.clientY, at, rect })) {
      return;
    }
    tracking = {
      identifier: touch.identifier,
      start: { x: touch.clientX, y: touch.clientY },
      last: { x: touch.clientX, y: touch.clientY },
      touch: { x: 0, y: 0 },
      x: UNCALIBRATED,
      y: UNCALIBRATED,
    };
    pendingClick = null;
    document.addEventListener('scroll', onPageScroll, {
      capture: true,
      passive: true,
    });
    loop.startReading(read);
  };
  const onEnd = (event: TouchEvent) => {
    if (!tracking || !endedTouch(event, tracking.identifier)) {
      return;
    }
    follow(event);
    // 손을 뗀 위치는 터치 이벤트가 정확히 알려 준다. 스크롤은 손가락을 늦게 따라오거나 보정값이 어긋날 수 있다.
    const sample = {
      x: tracking.start.x + tracking.touch.x,
      y: tracking.start.y + tracking.touch.y,
      at: performance.now(),
    };
    const result = sink.release(sample);
    pendingClick = result?.tap ? { x: sample.x, y: sample.y } : false;
    finish();
  };
  const onCancel = (event: TouchEvent) => {
    if (!tracking || !endedTouch(event, tracking.identifier)) {
      return;
    }
    sink.cancel(performance.now());
    pendingClick = false;
    finish();
  };
  const onClick = (event: MouseEvent) => {
    const target = pendingClick;
    pendingClick = null;
    if (target === null) {
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    if (target) {
      forwardClick(element, overlay, target, event);
    }
  };
  const onScroll = () => loop.wake();
  const unstyle = injectStyle(element.ownerDocument);
  if (getComputedStyle(element).position === 'static') {
    element.style.position = 'relative';
  }
  // 오버레이의 z-index가 요소 밖으로 새지 않게 요소가 쌓임 맥락을 만든다. 그래야 위에 겹친 형제 요소를 덮지 않는다.
  element.style.isolation = 'isolate';
  element.append(overlay);
  center(overlay, dpr);
  overlay.addEventListener('touchstart', onStart, { passive: true });
  overlay.addEventListener('touchmove', follow, { passive: true });
  overlay.addEventListener('touchend', onEnd, { passive: true });
  overlay.addEventListener('touchcancel', onCancel, { passive: true });
  overlay.addEventListener('scroll', onScroll, { passive: true });
  overlay.addEventListener('click', onClick, true);
  // 터치 화면 기기에 붙인 마우스와 펜(iPad 트랙패드 등)은 오버레이에서 포인터 이벤트로 받는다.
  // 오버레이의 스크롤은 터치에 필요하므로 touch-action은 건드리지 않는다. 리스너는 오버레이와 함께 사라진다.
  listenPointer(overlay, element, axis, sink, {
    accepts: (event) => event.pointerType !== 'touch',
    touchAction: false,
    onRelease: (tap, point) => {
      pendingClick = tap ? point : false;
    },
  });
  return () => {
    loop.stopReading(read);
    document.removeEventListener('scroll', onPageScroll, { capture: true });
    overlay.remove();
    unstyle();
    element.style.position = position;
    element.style.isolation = isolation;
  };
}

// 오버레이가 요소를 덮고 있으므로, 탭의 click은 오버레이 아래에 있던 요소로 넘긴다.
// element.click()은 detail이 0인 click을 보내 키보드 click과 구별되지 않으므로, 브라우저가 보낸 click을 본떠 보낸다.
function forwardClick(
  element: HTMLElement,
  overlay: HTMLElement,
  point: Point,
  original: MouseEvent,
) {
  overlay.style.pointerEvents = 'none';
  const below = document.elementFromPoint?.(point.x, point.y);
  overlay.style.pointerEvents = '';
  const target =
    below instanceof HTMLElement && element.contains(below) ? below : element;
  target.dispatchEvent(new MouseEvent('click', original));
}

export { ScrollDriver };
