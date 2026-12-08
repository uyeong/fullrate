import { SampleHistory } from './history';
import { assertFunction } from '../config/config';

import type { FrameClock } from './clock';
import type { ResolvedConfig } from '../config/config';
import type {
  Point,
  ScrollConfig,
  ScrollFrame,
  ScrollHandle,
  ScrollListener,
} from '../drivers/Driver';

interface ScrollReading {
  position: Point;
  max: Point;
}

interface ScrollOptions {
  config: ResolvedConfig;
  where: string;
  clock: FrameClock;
  scroll: ScrollConfig;
  read: () => ScrollReading;
  listen: (onScroll: () => void) => () => void;
}

// Apple의 WebKit은 scroll 이벤트를 60Hz로 보내지만, scroll 드라이버의 시계는 그 사이에도 120Hz로 읽는다.
function createScroll({
  where,
  config,
  clock,
  scroll,
  read,
  listen,
}: ScrollOptions): ScrollHandle {
  if (scroll.onFrame !== undefined) {
    assertFunction(`onFrame of ${where}`, scroll.onFrame);
  }
  const listeners = new Set<ScrollListener>();
  const history = new SampleHistory(
    config.history.capacity,
    config.history.velocityWindowMs,
  );
  let last: Point | null = null;
  let changedAt = 0;
  let unsubscribe: (() => void) | null = null;
  const frameAt = (now: number): ScrollFrame => {
    const { position, max } = read();
    if (!last || last.x !== position.x || last.y !== position.y) {
      history.push({ ...position, at: now });
      last = position;
      changedAt = now;
    }
    return {
      now,
      position: { ...position },
      velocity: history.velocity(now),
      max: { ...max },
    };
  };
  const stop = () => {
    unsubscribe?.();
    unsubscribe = null;
  };
  const tick = (now: number) => {
    const frame = frameAt(now);
    for (const listener of [...listeners]) {
      listener(frame);
    }
    if (now - changedAt >= config.idleMs) {
      stop();
    }
  };
  const wake = () => {
    if (!unsubscribe && listeners.size > 0) {
      unsubscribe = clock.subscribe(tick);
    }
  };
  // 요소는 Fullrate보다 오래 살 수 있으므로, 없앨 때 scroll 이벤트 듣기도 멈춘다.
  const unlisten = listen(wake);
  let removed = false;
  const handle: ScrollHandle = {
    element: scroll.element,
    current: frameAt,
    onFrame(listener) {
      if (removed) {
        throw new Error(
          'This scroll area was removed, or its Fullrate was destroyed.',
        );
      }
      assertFunction(`onFrame of ${where}`, listener);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stop();
        }
      };
    },
    destroy() {
      unlisten();
      listeners.clear();
      stop();
      removed = true;
    },
  };
  if (scroll.onFrame !== undefined) {
    handle.onFrame(scroll.onFrame);
  }
  return handle;
}

export { createScroll };
