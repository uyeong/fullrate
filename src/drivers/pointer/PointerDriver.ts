import { FrameClock } from '../../core/clock';
import { createGroup } from '../../core/group';

import type { ResolvedConfig } from '../../config/config';
import type { InputSink } from '../../core/group';
import type { Sample } from '../../core/history';
import type { Axis, Driver, GroupConfig, GroupHandle } from '../Driver';

// 이 브라우저들은 rAF가 이미 화면 주사율을 따르므로, 프레임은 rAF로 만든다.
const scheduler = {
  now: () => performance.now(),
  request(callback: () => void) {
    const id = requestAnimationFrame(() => callback());
    return () => cancelAnimationFrame(id);
  },
};
// 브라우저가 컨트롤러의 축으로 스크롤하거나 확대하면 pointercancel로 입력을 가져가므로, 그 축의 기본 동작을 끈다.
const TOUCH_ACTION: Record<Axis, string> = {
  x: 'pan-y',
  y: 'pan-x',
  both: 'none',
  either: 'none',
};
// click은 pointerup과 다른 태스크로 늦게 올 수 있다. 모바일 브라우저의 click 지연은 길어야 300ms이므로 그동안만 막는다.
// 시간이 지나면 막기를 풀어, 나중에 키보드 같은 다른 입력으로 일어난 click은 요소에 보낸다.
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
function guardClick(doc: Document) {
  const release = () => {
    clearTimeout(timer);
    doc.removeEventListener('click', swallow, true);
    doc.removeEventListener('pointerdown', release, true);
  };
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    release();
  };
  const timer = setTimeout(release, CLICK_GUARD_MS);
  doc.addEventListener('click', swallow, true);
  doc.addEventListener('pointerdown', release, true);
}

function listen(element: HTMLElement, axis: Axis, sink: InputSink) {
  const touchAction = element.style.touchAction;
  let pointerId: number | null = null;
  let lastAt = 0;
  const onDown = (event: PointerEvent) => {
    // 마우스의 다른 버튼은 메뉴나 붙여 넣기처럼 브라우저가 쓰는 동작이다.
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const at = performance.now();
    // getBoundingClientRect()는 부를 때마다 새 값을 돌려주므로, 누른 시점의 값으로 남는다.
    const rect = element.getBoundingClientRect();
    if (!sink.press({ x: event.clientX, y: event.clientY, at, rect })) {
      return;
    }
    pointerId = event.pointerId;
    lastAt = at;
    // jsdom에는 포인터 캡처가 없다.
    if (typeof element.setPointerCapture === 'function') {
      element.setPointerCapture(event.pointerId);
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
    if (released && !released.tap) {
      guardClick(element.ownerDocument);
    }
  };
  // 캡처는 pointerup 뒤에도 풀린다. 그때는 그룹이 이미 입력을 끝냈으므로 cancel을 무시한다.
  const onCancel = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    sink.cancel(performance.now());
  };
  element.style.touchAction = TOUCH_ACTION[axis];
  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onCancel);
  element.addEventListener('lostpointercapture', onCancel);
  // 막아 둔 click은 떼어 낸 뒤에도 그대로 둔다. 끈 직후에 떼어 내도 click이 요소에 가지 않아야 하고, 막기는 곧 스스로 풀린다.
  return () => {
    element.style.touchAction = touchAction;
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onCancel);
    element.removeEventListener('lostpointercapture', onCancel);
  };
}

class PointerDriver implements Driver {
  readonly kind = 'pointer';
  #config: ResolvedConfig | null = null;
  readonly #clock = new FrameClock(scheduler);

  get clock() {
    return this.#clock;
  }

  init(config: ResolvedConfig) {
    this.#config = config;
  }

  group(group: GroupConfig): GroupHandle {
    if (!this.#config) {
      throw new Error('init()을 먼저 불러야 한다.');
    }
    return createGroup({
      config: this.#config,
      clock: this.#clock,
      listen,
      group,
    });
  }

  destroy() {}
}

export { PointerDriver };
