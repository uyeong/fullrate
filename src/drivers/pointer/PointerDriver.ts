import { FrameClock } from '../../core/clock';
import { createGroup } from '../../core/group';
import { both, listenPinch, listenPointer } from '../shared/pointerInput';

import type { ResolvedConfig } from '../../config/config';
import type { Driver, GroupConfig, GroupHandle } from '../Driver';

// pointer 드라이버를 쓰는 브라우저는 rAF가 이미 화면 주사율을 따른다.
const scheduler = {
  now: () => performance.now(),
  request(callback: () => void) {
    const id = requestAnimationFrame(() => callback());
    return () => cancelAnimationFrame(id);
  },
};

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
      throw new Error('init() must be called first.');
    }
    return createGroup({
      config: this.#config,
      clock: this.#clock,
      listen: (element, axis, sink, pinch) => {
        const unlisten = listenPointer(element, element, axis, sink);
        return pinch ? both(unlisten, listenPinch(element, sink)) : unlisten;
      },
      group,
    });
  }

  destroy() {}
}

export { PointerDriver };
