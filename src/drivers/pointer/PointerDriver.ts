import { FrameClock } from '../../core/clock';
import { createGroup } from '../../core/group';
import { listenPointer } from '../shared/pointerInput';

import type { ResolvedConfig } from '../../config/config';
import type { Driver, GroupConfig, GroupHandle } from '../Driver';

// 이 브라우저들은 rAF가 이미 화면 주사율을 따르므로, 프레임은 rAF로 만든다.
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
      throw new Error('init()을 먼저 불러야 한다.');
    }
    return createGroup({
      config: this.#config,
      clock: this.#clock,
      listen: (element, axis, sink) =>
        listenPointer(element, element, axis, sink),
      group,
    });
  }

  destroy() {}
}

export { PointerDriver };
