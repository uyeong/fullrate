import { judge, START } from './gesture';
import { SampleHistory } from './history';
import { notify } from './notify';
import {
  assertBoolean,
  assertFunction,
  assertInstance,
  assertObject,
  assertOneOf,
  shown,
  warnUnknown,
} from '../config/config';

import type { FrameClock } from './clock';
import type { Judgement } from './gesture';
import type { Sample } from './history';
import type { ResolvedConfig } from '../config/config';
import type {
  ActivePointer,
  Axis,
  Controller,
  ControllerId,
  ElementConfig,
  ElementEntry,
  Frame,
  FrameListener,
  FullrateEvent,
  GroupConfig,
  GroupHandle,
  GroupSettings,
  Pinch,
  Point,
  Rect,
} from '../drivers/Driver';

interface Press extends Sample {
  rect: DOMRectReadOnly;
}

interface InputSink {
  // 그룹이 이미 다른 손가락을 받고 있으면 false를 돌려준다. 드라이버는 이 입력을 붙잡지 않는다.
  press(press: Press): boolean;
  move(sample: Sample): void;
  // 탭이었는지 돌려준다. 드라이버는 탭이 아니면 뒤따르는 click을 막는다.
  release(sample: Sample): { tap: boolean } | null;
  cancel(at: number): void;
  pinch(pair: [Point, Point] | null): void;
}

type Listen = (element: HTMLElement, axis: Axis, sink: InputSink) => () => void;

interface GroupOptions {
  config: ResolvedConfig;
  clock: FrameClock;
  listen: Listen;
  group: GroupConfig;
  name: string;
}

interface Member {
  element: HTMLElement;
  id: ControllerId;
  axis: Axis | undefined;
  sink: InputSink;
  unlisten: () => void;
}

// 누르는 동안 쓰는 판정 값은 누를 때 정해 둔다. 그래서 실행 중에 바꾼 설정은 다음 누르기부터 적용한다.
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
  pinch: boolean;
  pinched: boolean;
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

function isList(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    !(value instanceof Element) &&
    Symbol.iterator in value
  );
}

function entryOf(entry: ElementEntry, where: string): ElementConfig {
  const given: unknown = entry;
  if (isList(given)) {
    throw new TypeError(
      `Add elements to ${where} one element at a time: ${shown(given)}`,
    );
  }
  if (typeof given !== 'object' || given === null || given instanceof Element) {
    assertInstance(given, HTMLElement, 'an element', where);
    return { element: given as HTMLElement };
  }
  const config = given as ElementConfig;
  assertInstance(config.element, HTMLElement, 'an element', where);
  warnUnknown(config, ['element', 'id', 'axis'], `an element of ${where}`);
  return config;
}

function assertId(id: unknown, where: string) {
  if (
    typeof id !== 'string' &&
    (typeof id !== 'number' || !Number.isFinite(id))
  ) {
    throw new TypeError(
      `id of ${where} must be a string or a finite number: ${shown(id)}`,
    );
  }
}

const AXES: readonly Axis[] = ['x', 'y', 'both', 'either'];

function checkedAxis(axis: Axis | undefined) {
  if (axis !== undefined) {
    assertOneOf('axis', axis, AXES);
  }
  return axis;
}

function checkedPinch(pinch: boolean | undefined) {
  if (pinch !== undefined) {
    assertBoolean('pinch', pinch);
  }
  return pinch;
}

// 한 요소를 두 그룹에 넣으면 두 그룹이 같은 입력을 나눠 받고, scroll 드라이버는 오버레이를 두 겹 붙인다. Fullrate가 달라도 같다.
const owners = new WeakMap<HTMLElement, string>();

function createGroup({
  config,
  clock,
  listen,
  group,
  name,
}: GroupOptions): GroupHandle {
  const where = `group ${shown(name)}`;
  assertObject(where, group);
  warnUnknown(group, ['axis', 'pinch', 'elements', 'onFrame'], where);
  if (group.onFrame !== undefined) {
    assertFunction(`onFrame of ${where}`, group.onFrame);
  }
  const listeners = new Set<FrameListener>();
  const watchers = new Set<() => void>();
  const changed = () => {
    for (const watcher of [...watchers]) {
      watcher();
    }
  };
  const members = new Map<HTMLElement, Member>();
  // 누르는 동안 축이 바뀐 요소다. 드라이버가 붙잡은 입력과 다른 요소의 두 번째 포인터를 끊지 않도록, 손을 뗀 뒤에 다시 붙인다.
  const stale = new Set<Member>();
  let groupAxis: Axis = checkedAxis(group.axis) ?? 'both';
  let groupPinch = checkedPinch(group.pinch) ?? false;
  let pinch: (Pinch & { distance: number }) | null = null;
  let pinches = 0;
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
    const frame: Frame = {
      now,
      events: queue,
      pointer: pointerAt(now),
      pinch: pinch && {
        id: pinch.id,
        origin: pinch.origin,
        center: pinch.center,
        scale: pinch.scale,
      },
    };
    queue = [];
    notify(listeners, frame);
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
    pinch = null;
    releasedAt = at;
    if (stale.size > 0) {
      // 손을 뗀 뒤에 오는 click이 누른 오버레이에 닿도록, 다시 붙이기는 한 프레임 미룬다.
      const cancel = clock.subscribe(() => {
        cancel();
        relistenStale();
      });
    }
    return ended;
  };
  const relistenStale = () => {
    if (active) {
      return;
    }
    for (const member of stale) {
      if (members.has(member.element)) {
        relisten(member);
      }
    }
    stale.clear();
  };
  const sinkFor = (element: HTMLElement): InputSink => ({
    press(press) {
      const member = members.get(element);
      if (active || !member) {
        return false;
      }
      const history = new SampleHistory(
        config.history.capacity,
        config.history.velocityWindowMs,
      );
      history.push(press);
      active = {
        member,
        axis: axisOf(member),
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
        pinch: groupPinch,
        pinched: false,
        reported: START.offset,
        history,
      };
      releasedAt = null;
      queue.push({ kind: 'pressed', ...base(active, press.at) });
      run();
      return true;
    },
    move(sample) {
      if (active?.member.element !== element) {
        return;
      }
      follow(active, sample);
      queue.push(moved(active, sample.at));
    },
    release(sample) {
      if (active?.member.element !== element) {
        return null;
      }
      if (sample.x !== active.point.x || sample.y !== active.point.y) {
        follow(active, sample);
        queue.push(moved(active, sample.at));
      }
      const tap = !active.judgement.dragged && !active.pinched;
      queue.push({ kind: 'released', ...end(active, sample.at), tap });
      return { tap };
    },
    cancel(at) {
      if (active?.member.element !== element) {
        return;
      }
      queue.push({ kind: 'cancelled', ...end(active, at) });
    },
    pinch(pair) {
      if (pair && active) {
        active.pinched = true;
      }
      if (!pair || !(active?.pinch ?? groupPinch)) {
        pinch = null;
        return;
      }
      const [a, b] = pair;
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      if (!pinch) {
        pinches += 1;
        pinch = { id: pinches, origin: center, center, scale: 1, distance };
        return;
      }
      pinch.center = center;
      pinch.scale = distance / pinch.distance;
    },
  });
  let removed = false;
  const assertAlive = () => {
    if (removed) {
      throw new Error('This group was removed, or its Fullrate was destroyed.');
    }
  };
  const handle: GroupHandle = {
    add(entry): Controller {
      assertAlive();
      const { element, id = added, axis } = entryOf(entry, where);
      checkedAxis(axis);
      assertId(id, where);
      if (members.has(element)) {
        throw new Error('Element is already in the group.');
      }
      const owner = owners.get(element);
      if (owner !== undefined) {
        throw new Error(
          `Element is already in group ${shown(owner)}. Remove it from there first.`,
        );
      }
      // layout은 id를 객체의 키로 쓰므로, 0과 '0'은 같은 id다.
      const taken = [...members.values()].find(
        (member) => String(member.id) === String(id),
      );
      if (taken) {
        const hint =
          typeof id === 'number' || typeof taken.id === 'number'
            ? ' Elements without an id get their insertion order (from 0) as their id, so give ids to all elements or to none.'
            : '';
        throw new Error(
          `Another element in ${where} already has id ${shown(id)}.${hint}`,
        );
      }
      if (CHILDLESS.has(element.tagName)) {
        throw new TypeError(
          `An element that doesn't render children (${element.tagName.toLowerCase()}) can't be added. Wrap it in an element such as a div.`,
        );
      }
      const member: Member = {
        element,
        id,
        axis,
        sink: sinkFor(element),
        unlisten: () => {},
      };
      added += 1;
      members.set(element, member);
      owners.set(element, name);
      relisten(member);
      changed();
      return { id, element };
    },
    remove(element) {
      assertAlive();
      const member = members.get(element);
      if (!member) {
        throw new Error('Element is not in the group.');
      }
      members.delete(element);
      owners.delete(element);
      stale.delete(member);
      member.unlisten();
      member.sink.cancel(clock.now());
      changed();
    },
    configure(settings: GroupSettings) {
      assertAlive();
      assertObject(`settings of ${where}`, settings);
      warnUnknown(settings, ['axis', 'pinch'], where);
      const axis = checkedAxis(settings.axis);
      const pinch = checkedPinch(settings.pinch);
      groupAxis = axis ?? groupAxis;
      groupPinch = pinch ?? groupPinch;
      for (const member of members.values()) {
        if (member.axis !== undefined) {
          continue;
        }
        if (active) {
          stale.add(member);
        } else {
          relisten(member);
        }
      }
    },
    members() {
      return [...members.values()].map(({ id, element }) => ({ id, element }));
    },
    onMembersChange(watcher) {
      watchers.add(watcher);
      return () => {
        watchers.delete(watcher);
      };
    },
    onFrame(listener) {
      assertAlive();
      assertFunction(`onFrame of ${where}`, listener);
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
      if (removed) {
        return;
      }
      for (const element of [...members.keys()]) {
        handle.remove(element);
      }
      // 앱이 누르기에 건 타이머를 정리할 수 있게, 빼면서 생긴 cancelled는 다음 프레임을 기다리지 않고 알린다.
      if (queue.length > 0) {
        tick(clock.now());
      }
      listeners.clear();
      watchers.clear();
      queue = [];
      stop();
      removed = true;
    },
  };
  if (group.elements !== undefined && !Array.isArray(group.elements)) {
    const hint = isList(group.elements)
      ? ' Convert a NodeList with Array.from().'
      : '';
    throw new TypeError(
      `elements of ${where} must be an array: ${shown(group.elements)}.${hint}`,
    );
  }
  try {
    for (const entry of group.elements ?? []) {
      handle.add(entry);
    }
  } catch (error) {
    handle.destroy();
    throw error;
  }
  if (group.onFrame !== undefined) {
    handle.onFrame(group.onFrame);
  }
  return handle;
}

export { createGroup };
export type { InputSink, Listen, Press };
