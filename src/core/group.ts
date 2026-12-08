import { judge, START } from './gesture';
import { SampleHistory } from './history';

import type { FrameClock } from './clock';
import type { Judgement } from './gesture';
import type { Sample } from './history';
import type { ResolvedConfig } from '../config/config';
import type {
  ActivePointer,
  Axis,
  Controller,
  ControllerGroup,
  ControllerId,
  ControllerOptions,
  Frame,
  FullrateEvent,
  Point,
} from '../drivers/Driver';

interface Press extends Sample {
  rect: DOMRectReadOnly;
}

// 드라이버가 입력을 그룹에 넘기는 통로다. 드라이버는 DOM에서 읽은 값만 넘기고, 판정은 그룹이 한다.
interface InputSink {
  // 그룹이 이미 다른 손가락을 받고 있으면 false를 돌려준다. 드라이버는 이 입력을 붙잡지 않는다.
  press(press: Press): boolean;
  move(sample: Sample): void;
  // 탭이었는지 돌려준다. 드라이버는 탭이 아니면 뒤따르는 click을 막는다.
  release(sample: Sample): { tap: boolean } | null;
  cancel(at: number): void;
}

type Listen = (element: HTMLElement, axis: Axis, sink: InputSink) => () => void;

interface GroupOptions {
  config: ResolvedConfig;
  clock: FrameClock;
  listen: Listen;
}

interface Active {
  owner: object;
  id: ControllerId;
  axis: Axis;
  origin: Sample;
  point: Point;
  judgement: Judgement;
  history: SampleHistory;
}

function createGroup({ config, clock, listen }: GroupOptions): ControllerGroup {
  const listeners = new Set<(frame: Frame) => void>();
  const controllers = new Set<() => void>();
  let queue: FullrateEvent[] = [];
  let active: Active | null = null;
  let releasedAt: number | null = null;
  let unsubscribe: (() => void) | null = null;
  let attached = 0;
  const stop = () => {
    unsubscribe?.();
    unsubscribe = null;
  };
  const pointerAt = (now: number): ActivePointer | null =>
    active && {
      id: active.id,
      point: active.point,
      offset: active.judgement.offset,
      velocity: active.history.velocity(now),
      lock: active.judgement.lock,
    };
  const tick = (now: number) => {
    const frame: Frame = { now, events: queue, pointer: pointerAt(now) };
    queue = [];
    for (const listener of [...listeners]) {
      listener(frame);
    }
    if (!active && (releasedAt === null || now - releasedAt >= config.idleMs)) {
      stop();
    }
  };
  const run = () => {
    if (!unsubscribe && listeners.size > 0 && (active || releasedAt !== null)) {
      unsubscribe = clock.subscribe(tick);
    }
  };
  const base = (current: Active, at: number) => ({
    id: current.id,
    point: current.point,
    offset: current.judgement.offset,
    at,
  });
  const follow = (current: Active, sample: Sample) => {
    current.point = { x: sample.x, y: sample.y };
    current.judgement = judge(
      current.axis,
      current.judgement,
      sample.x - current.origin.x,
      sample.y - current.origin.y,
      config.tapSlop,
    );
    current.history.push(sample);
  };
  const end = (current: Active, at: number) => {
    const ended = {
      ...base(current, at),
      velocity: current.history.velocity(at),
      lock: current.judgement.lock,
    };
    active = null;
    releasedAt = at;
    return ended;
  };
  const sinkFor = (owner: object, id: ControllerId, axis: Axis): InputSink => ({
    press(press) {
      if (active) {
        return false;
      }
      const history = new SampleHistory(
        config.history.capacity,
        config.history.velocityWindowMs,
      );
      history.push(press);
      active = {
        owner,
        id,
        axis,
        origin: press,
        point: { x: press.x, y: press.y },
        judgement: START,
        history,
      };
      releasedAt = null;
      queue.push({
        kind: 'pressed',
        ...base(active, press.at),
        rect: press.rect,
      });
      run();
      return true;
    },
    move(sample) {
      if (active?.owner !== owner) {
        return;
      }
      follow(active, sample);
      queue.push({ kind: 'moved', ...base(active, sample.at) });
    },
    release(sample) {
      if (active?.owner !== owner) {
        return null;
      }
      if (sample.x !== active.point.x || sample.y !== active.point.y) {
        follow(active, sample);
        queue.push({ kind: 'moved', ...base(active, sample.at) });
      }
      const tap = !active.judgement.dragged;
      queue.push({ kind: 'released', ...end(active, sample.at), tap });
      return { tap };
    },
    cancel(at) {
      if (active?.owner !== owner) {
        return;
      }
      queue.push({ kind: 'cancelled', ...end(active, at) });
    },
  });
  return {
    attach(element: HTMLElement, options: ControllerOptions = {}): Controller {
      const owner = {};
      const id = options.id ?? attached;
      const sink = sinkFor(owner, id, options.axis ?? 'both');
      const unlisten = listen(element, options.axis ?? 'both', sink);
      const detach = () => {
        if (!controllers.delete(detach)) {
          return;
        }
        unlisten();
        sink.cancel(clock.now());
      };
      attached += 1;
      controllers.add(detach);
      return { id, element, detach };
    },
    onFrame(listener) {
      listeners.add(listener);
      run();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stop();
        }
      };
    },
    destroy() {
      for (const detach of [...controllers]) {
        detach();
      }
      listeners.clear();
      queue = [];
      stop();
    },
  };
}

export { createGroup };
export type { InputSink, Listen, Press };
