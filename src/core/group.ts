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
  ControllerId,
  ElementEntry,
  Frame,
  FrameListener,
  FullrateEvent,
  GroupConfig,
  GroupHandle,
  GroupSettings,
  Point,
  Rect,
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
  group: GroupConfig;
}

interface Member {
  element: HTMLElement;
  id: ControllerId;
  // 요소에 따로 준 축이다. 없으면 그룹의 축을 쓴다.
  axis: Axis | undefined;
  sink: InputSink;
  unlisten: () => void;
}

// 누르는 동안 쓰는 판정 값은 누를 때 정해 둔다. 그래서 실행 중에 설정을 바꿔도 다음 누르기부터 적용된다.
interface Active {
  member: Member;
  axis: Axis;
  slop: number;
  origin: Sample;
  point: Point;
  rect: Rect;
  // 직전 이벤트의 offset이다. moved의 delta를 여기서 잰다.
  reported: Point;
  judgement: Judgement;
  history: SampleHistory;
}

// scroll 드라이버는 요소 안에 오버레이를 붙인다. 자식을 그리지 않는 요소에는 붙일 수 없으므로,
// 두 드라이버가 같은 약속을 지키게 처음부터 받지 않는다.
const CHILDLESS = new Set([
  'AREA',
  'AUDIO',
  'BR',
  'CANVAS',
  'EMBED',
  'HR',
  'IFRAME',
  'IMG',
  'INPUT',
  'OBJECT',
  'SELECT',
  'TEXTAREA',
  'VIDEO',
  'WBR',
]);

function entryOf(entry: ElementEntry) {
  return 'element' in entry ? entry : { element: entry };
}

function createGroup({
  config,
  clock,
  listen,
  group,
}: GroupOptions): GroupHandle {
  const listeners = new Set<FrameListener>();
  const members = new Map<HTMLElement, Member>();
  // 누르는 동안 축이 바뀐 요소다. 드라이버가 붙잡은 입력을 끊지 않도록, 손을 뗀 뒤에 다시 붙인다.
  const stale = new Set<Member>();
  let groupAxis: Axis = group.axis ?? 'both';
  let queue: FullrateEvent[] = [];
  let active: Active | null = null;
  let releasedAt: number | null = null;
  let unsubscribe: (() => void) | null = null;
  let added = 0;
  const axisOf = (member: Member) => member.axis ?? groupAxis;
  const relisten = (member: Member) => {
    member.unlisten();
    member.unlisten = listen(member.element, axisOf(member), member.sink);
  };
  const stop = () => {
    unsubscribe?.();
    unsubscribe = null;
  };
  const pointerAt = (now: number): ActivePointer | null =>
    active && {
      id: active.member.id,
      point: active.point,
      offset: active.judgement.offset,
      velocity: active.history.velocity(now),
      lock: active.judgement.lock,
      rect: active.rect,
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
    id: current.member.id,
    point: current.point,
    offset: current.judgement.offset,
    at,
    rect: current.rect,
  });
  const moved = (current: Active, at: number): FullrateEvent => {
    const { offset } = current.judgement;
    const delta = {
      x: offset.x - current.reported.x,
      y: offset.y - current.reported.y,
    };
    current.reported = offset;
    return { kind: 'moved', ...base(current, at), delta };
  };
  const follow = (current: Active, sample: Sample) => {
    current.point = { x: sample.x, y: sample.y };
    current.judgement = judge(
      current.axis,
      current.judgement,
      sample.x - current.origin.x,
      sample.y - current.origin.y,
      current.slop,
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
    for (const member of stale) {
      if (members.has(member.element)) {
        relisten(member);
      }
    }
    stale.clear();
    return ended;
  };
  const sinkFor = (member: () => Member): InputSink => ({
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
        member: member(),
        axis: axisOf(member()),
        slop: config.tapSlop,
        origin: press,
        point: { x: press.x, y: press.y },
        rect: {
          x: press.rect.x,
          y: press.rect.y,
          width: press.rect.width,
          height: press.rect.height,
        },
        judgement: START,
        reported: START.offset,
        history,
      };
      releasedAt = null;
      queue.push({ kind: 'pressed', ...base(active, press.at) });
      run();
      return true;
    },
    move(sample) {
      if (active?.member !== member()) {
        return;
      }
      follow(active, sample);
      queue.push(moved(active, sample.at));
    },
    release(sample) {
      if (active?.member !== member()) {
        return null;
      }
      if (sample.x !== active.point.x || sample.y !== active.point.y) {
        follow(active, sample);
        queue.push(moved(active, sample.at));
      }
      const tap = !active.judgement.dragged;
      queue.push({ kind: 'released', ...end(active, sample.at), tap });
      return { tap };
    },
    cancel(at) {
      if (active?.member !== member()) {
        return;
      }
      queue.push({ kind: 'cancelled', ...end(active, at) });
    },
  });
  const handle: GroupHandle = {
    add(entry): Controller {
      const { element, id = added, axis } = entryOf(entry);
      if (members.has(element)) {
        throw new Error('이미 그룹에 넣은 요소다.');
      }
      if (CHILDLESS.has(element.tagName)) {
        throw new TypeError(
          `자식을 그리지 않는 요소(${element.tagName.toLowerCase()})는 넣을 수 없다. div 같은 요소로 감싸서 넣는다.`,
        );
      }
      const member: Member = {
        element,
        id,
        axis,
        sink: sinkFor(() => member),
        unlisten: () => {},
      };
      added += 1;
      members.set(element, member);
      relisten(member);
      return { id, element };
    },
    remove(element) {
      const member = members.get(element);
      if (!member) {
        throw new Error('그룹에 없는 요소다.');
      }
      members.delete(element);
      stale.delete(member);
      member.unlisten();
      member.sink.cancel(clock.now());
    },
    configure(settings: GroupSettings) {
      groupAxis = settings.axis ?? groupAxis;
      for (const member of members.values()) {
        if (member.axis !== undefined) {
          continue;
        }
        if (active?.member === member) {
          stale.add(member);
        } else {
          relisten(member);
        }
      }
    },
    members() {
      return [...members.values()].map(({ id, element }) => ({ id, element }));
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
      for (const element of [...members.keys()]) {
        handle.remove(element);
      }
      listeners.clear();
      queue = [];
      stop();
    },
  };
  for (const entry of group.elements ?? []) {
    handle.add(entry);
  }
  if (group.onFrame) {
    handle.onFrame(group.onFrame);
  }
  return handle;
}

export { createGroup };
export type { InputSink, Listen, Press };
