import type { Point } from '../drivers/Driver';

interface Sample {
  x: number;
  y: number;
  at: number;
}

const ZERO: Point = { x: 0, y: 0 };

// 속도는 손가락이 움직이며 남긴 샘플로만 잰다. 손을 뗀 위치는 마지막 샘플과 같으므로 넣지 않는다.
// 기준 시각(now)에서 windowMs보다 오래된 샘플은 버린다. 그래서 멈췄다 떼면 속도가 0이 된다.
class SampleHistory {
  readonly #capacity: number;
  readonly #windowMs: number;
  #samples: Sample[] = [];

  constructor(capacity: number, windowMs: number) {
    this.#capacity = capacity;
    this.#windowMs = windowMs;
  }

  push(sample: Sample) {
    this.#samples.push(sample);
    if (this.#samples.length > this.#capacity) {
      this.#samples.shift();
    }
  }

  velocity(now: number): Point {
    const recent = this.#samples.filter(
      (sample) => now - sample.at <= this.#windowMs,
    );
    const first = recent.at(0);
    const last = recent.at(-1);
    if (!first || !last || last.at === first.at) {
      return ZERO;
    }
    const seconds = (last.at - first.at) / 1000;
    return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
  }
}

export { SampleHistory };
export type { Sample };
