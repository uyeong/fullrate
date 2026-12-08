import type { ResolvedConfig } from '../../config/config';
import type { FrameScheduler } from '../../core/clock';
import type { ReadTiming } from '../../core/vsync';

type Reader = (at: number) => void;
type Plan = (now: number, timing: ReadTiming) => number;

const PACE_MS = 250;
const PACE_DISTANCE = 200;

// 화면 주사율을 120Hz로 유지하려고, 누르는 동안 보이지 않는 스크롤 영역을 부드럽게 스크롤한다.
// ProMotion 화면은 움직임이 없으면 주사율을 낮추기 때문이다.
function createPacer() {
  const pacer = document.createElement('div');
  const content = document.createElement('div');
  let down = true;
  let pacedAt = -Infinity;
  pacer.setAttribute('aria-hidden', 'true');
  Object.assign(pacer.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '1px',
    height: '1px',
    overflow: 'scroll',
    opacity: '0',
    pointerEvents: 'none',
  });
  content.style.height = `${PACE_DISTANCE * 2}px`;
  pacer.append(content);
  document.body.append(pacer);
  return {
    pace(now: number) {
      if (now - pacedAt < PACE_MS) {
        return;
      }
      pacedAt = now;
      pacer.scrollTo?.({ top: down ? PACE_DISTANCE : 0, behavior: 'smooth' });
      down = !down;
    },
    remove: () => pacer.remove(),
  };
}

// 스크롤 위치를 vsync에 맞춰 한 프레임에 samplesPerFrame번 읽고, 그중 마지막 읽기에서 프레임을 만든다.
// 렌더링 업데이트를 60FPS로 묶는 WebKit에서도 타이머는 묶이지 않으므로, 타이머로 120Hz 시계를 만든다.
class ReadLoop implements FrameScheduler {
  readonly #config: ResolvedConfig;
  readonly #plan: Plan;
  readonly #slot: number;
  readonly #readers = new Set<Reader>();
  #frame: (() => void) | null = null;
  #running = false;
  #vsync = 0;
  #nextAt = 0;
  #count = 0;
  #stopAt = 0;
  #channel: MessageChannel | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #pacer: ReturnType<typeof createPacer> | null = null;

  constructor(config: ResolvedConfig, plan: Plan) {
    this.#config = config;
    this.#plan = plan;
    this.#slot = 1000 / config.displayHz / config.samplesPerFrame;
  }

  now() {
    return performance.now();
  }

  request(callback: () => void) {
    this.#frame = callback;
    this.wake();
    return () => {
      if (this.#frame === callback) {
        this.#frame = null;
      }
    };
  }

  startReading(reader: Reader) {
    this.#readers.add(reader);
    this.wake();
  }

  stopReading(reader: Reader) {
    this.#readers.delete(reader);
  }

  wake() {
    const now = this.now();
    this.#stopAt = Math.max(this.#stopAt, now + this.#config.idleMs);
    this.#pace(now);
    if (this.#running) {
      return;
    }
    this.#running = true;
    requestAnimationFrame(this.#onVsync);
    this.#post();
  }

  destroy() {
    this.#running = false;
    this.#readers.clear();
    this.#frame = null;
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
    }
    this.#channel?.port1.close();
    this.#channel = null;
    this.#pacer?.remove();
    this.#pacer = null;
  }

  #pace(now: number) {
    if (!this.#config.boost || this.#readers.size === 0) {
      return;
    }
    this.#pacer ??= createPacer();
    this.#pacer.pace(now);
  }

  // 읽기와 상관없이 rAF를 돌린다. 타임스탬프가 vsync 기준점이 되고,
  // 도는 rAF가 있으면 Safari가 스크롤 위치를 더 자주 보낸다.
  #onVsync = (time: number) => {
    this.#vsync = time;
    if (this.#running) {
      requestAnimationFrame(this.#onVsync);
    }
  };

  // setTimeout을 이어 부르면 브라우저가 지연을 4ms 이상으로 늘린다. 메시지를 한 번 거쳐 이 제한을 피한다.
  #post() {
    if (!this.#channel) {
      this.#channel = new MessageChannel();
      this.#channel.port1.onmessage = this.#schedule;
    }
    this.#channel.port2.postMessage(null);
  }

  #schedule = () => {
    const now = this.now();
    this.#nextAt = this.#plan(now, {
      vsync: this.#vsync,
      previous: this.#nextAt,
      slot: this.#slot,
      lead: this.#config.leadMs,
    });
    this.#timer = setTimeout(this.#tick, this.#nextAt - now);
  };

  #tick = () => {
    const now = this.now();
    const frame = this.#frame;
    this.#timer = null;
    for (const reader of [...this.#readers]) {
      reader(now);
    }
    this.#count += 1;
    if (frame && this.#count % this.#config.samplesPerFrame === 0) {
      this.#frame = null;
      frame();
    }
    if (this.#readers.size > 0) {
      this.#stopAt = Math.max(this.#stopAt, now + this.#config.idleMs);
      this.#pace(now);
    }
    if (
      this.#running &&
      (this.#readers.size > 0 || this.#frame || now < this.#stopAt)
    ) {
      this.#post();
    } else {
      this.#running = false;
    }
  };
}

export { ReadLoop };
