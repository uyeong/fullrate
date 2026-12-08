interface FrameScheduler {
  now(): number;
  // 다음 프레임에 callback을 한 번 부르고, 취소 함수를 돌려준다.
  request(callback: () => void): () => void;
}

type Tick = (now: number) => void;

// 같은 Fullrate의 그룹이 프레임 시각을 함께 쓰게, 프레임마다 시각을 한 번만 읽어 모든 구독자에게 준다.
class FrameClock {
  readonly #scheduler: FrameScheduler;
  readonly #ticks = new Set<Tick>();
  #cancel: (() => void) | null = null;

  constructor(scheduler: FrameScheduler) {
    this.#scheduler = scheduler;
  }

  now() {
    return this.#scheduler.now();
  }

  subscribe(tick: Tick) {
    this.#ticks.add(tick);
    this.#schedule();
    return () => {
      this.#ticks.delete(tick);
      if (this.#ticks.size === 0) {
        this.#cancel?.();
        this.#cancel = null;
      }
    };
  }

  #schedule() {
    if (this.#cancel || this.#ticks.size === 0) {
      return;
    }
    this.#cancel = this.#scheduler.request(() => {
      const now = this.#scheduler.now();
      this.#cancel = null;
      for (const tick of [...this.#ticks]) {
        tick(now);
      }
      this.#schedule();
    });
  }
}

export { FrameClock };
export type { FrameScheduler };
