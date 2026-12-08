import type { InputSink } from '../../core/group';
import type { Sample } from '../../core/history';
import type { Axis, Point } from '../Driver';

// 브라우저가 컨트롤러의 축으로 스크롤하거나 확대하면 pointercancel로 입력을 가져가므로, 그 축의 기본 동작을 끈다.
const TOUCH_ACTION: Record<Axis, string> = {
  x: 'pan-y',
  y: 'pan-x',
  both: 'none',
  either: 'none',
};
// click은 pointerup과 다른 태스크로 늦게 올 수 있다. 모바일 브라우저의 click 지연은 길어야 300ms이므로 그동안만 막는다.
const CLICK_GUARD_MS = 300;

// jsdom처럼 event.timeStamp가 performance.now()와 다른 시계를 쓰는 환경이 있다.
// 그래서 이벤트를 받은 시각은 performance.now()로 잡고, 묶인 샘플 사이의 간격만 timeStamp에서 가져온다.
// 누른 시각도 이벤트를 받은 시각이라, 첫 이벤트에 묶인 샘플은 그보다 먼저 일어났을 수 있다.
// 시각이 거꾸로 가지 않게, 앞 샘플보다 이른 샘플은 앞 샘플의 시각을 쓴다.
function samplesOf(event: PointerEvent, after: number): Sample[] {
  const now = performance.now();
  const coalesced =
    typeof event.getCoalescedEvents === 'function'
      ? event.getCoalescedEvents()
      : [];
  const sources = coalesced.length > 0 ? coalesced : [event];
  let last = after;
  return sources.map((source) => {
    const at = now - (event.timeStamp - source.timeStamp);
    last = Math.max(last, at);
    return { x: source.clientX, y: source.clientY, at: last };
  });
}

// 막은 click을 기다리는 동안 다른 곳을 누르면, 그 뒤의 click은 새 입력의 것이므로 막기를 푼다.
// 끈 뒤의 click은 누른 요소와 뗀 곳의 공통 조상으로 갈 수 있어 문서에서 듣되, 요소와 상관없는 곳의 click은 막지 않는다.
function guardClick(element: HTMLElement) {
  const doc = element.ownerDocument;
  const release = () => {
    clearTimeout(timer);
    doc.removeEventListener('click', swallow, true);
    doc.removeEventListener('pointerdown', release, true);
  };
  // 키보드로 일어난 click은 detail이 0이다.
  const swallow = (event: MouseEvent) => {
    const { target } = event;
    const related =
      target instanceof Node &&
      (element.contains(target) || target.contains(element));
    if (event.detail === 0 || !related) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    release();
  };
  const timer = setTimeout(release, CLICK_GUARD_MS);
  doc.addEventListener('click', swallow, true);
  doc.addEventListener('pointerdown', release, true);
}

interface PointerInputOptions {
  accepts?: (event: PointerEvent) => boolean;
  touchAction?: boolean;
  onRelease?: (tap: boolean, point: Point) => void;
}

// target은 포인터 이벤트를 받는 곳이고, element는 위치와 크기를 알릴 요소다. 보통 둘은 같다.
function listenPointer(
  target: HTMLElement,
  element: HTMLElement,
  axis: Axis,
  sink: InputSink,
  {
    accepts = () => true,
    touchAction = true,
    onRelease = (tap) => {
      if (!tap) {
        guardClick(element);
      }
    },
  }: PointerInputOptions = {},
) {
  const previousTouchAction = target.style.touchAction;
  let pointerId: number | null = null;
  let lastAt = 0;
  const onDown = (event: PointerEvent) => {
    // 마우스의 다른 버튼은 메뉴나 붙여 넣기처럼 브라우저가 쓰는 동작이다.
    if (
      !accepts(event) ||
      (event.pointerType === 'mouse' && event.button !== 0)
    ) {
      return;
    }
    const at = performance.now();
    // getBoundingClientRect()는 호출할 때마다 새 값을 돌려주므로, 누른 시점의 값으로 남는다.
    const rect = element.getBoundingClientRect();
    if (!sink.press({ x: event.clientX, y: event.clientY, at, rect })) {
      return;
    }
    pointerId = event.pointerId;
    lastAt = at;
    // jsdom에는 포인터 캡처가 없다.
    if (typeof target.setPointerCapture === 'function') {
      target.setPointerCapture(event.pointerId);
    }
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    for (const sample of samplesOf(event, lastAt)) {
      sink.move(sample);
      lastAt = sample.at;
    }
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    const released = sink.release({
      x: event.clientX,
      y: event.clientY,
      at: performance.now(),
    });
    if (released) {
      onRelease(released.tap, { x: event.clientX, y: event.clientY });
    }
  };
  // 캡처는 pointerup 뒤에도 풀린다. 그때는 그룹이 이미 입력을 끝냈으므로 cancel을 무시한다.
  const onCancel = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    sink.cancel(performance.now());
  };
  if (touchAction) {
    target.style.touchAction = TOUCH_ACTION[axis];
  }
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);
  target.addEventListener('lostpointercapture', onCancel);
  // 막아 둔 click은 떼어 낸 뒤에도 그대로 둔다. 끈 직후에 떼어 내도 click이 요소에 가지 않아야 하고, 막기는 곧 스스로 풀린다.
  return () => {
    if (touchAction) {
      target.style.touchAction = previousTouchAction;
    }
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
    target.removeEventListener('lostpointercapture', onCancel);
  };
}

// 그룹은 포인터 하나만 받으므로, 핀치는 요소에 닿은 포인터를 따로 모아 잰다.
// 한 그룹의 요소들이 points를 함께 쓰면, 두 번째 포인터가 그룹의 다른 요소에 닿아도 두 포인터로 센다.
function listenPinch(
  target: HTMLElement,
  sink: InputSink,
  points = new Map<number, Point>(),
) {
  const owned = new Set<number>();
  const report = () => {
    const [a, b] = [...points.values()];
    sink.pinch(a && b ? [a, b] : null);
  };
  const onDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      return;
    }
    owned.add(event.pointerId);
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size > 1 && typeof target.setPointerCapture === 'function') {
      target.setPointerCapture(event.pointerId);
    }
    report();
  };
  const onMove = (event: PointerEvent) => {
    if (!points.has(event.pointerId)) {
      return;
    }
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    report();
  };
  const onEnd = (event: PointerEvent) => {
    owned.delete(event.pointerId);
    if (points.delete(event.pointerId)) {
      report();
    }
  };
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onEnd);
  target.addEventListener('pointercancel', onEnd);
  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onEnd);
    target.removeEventListener('pointercancel', onEnd);
    if (owned.size > 0) {
      for (const id of owned) {
        points.delete(id);
      }
      report();
    }
  };
}

function all(...cleanups: (() => void)[]) {
  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

export { all, listenPinch, listenPointer };
export type { PointerInputOptions };
