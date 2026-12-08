import {
  assertInstance,
  assertObject,
  defined,
  resolveConfig,
  shown,
  warnUnknown,
} from './config/config';
import { chooseDriver, readEnvironment } from './core/environment';
import { createScroll } from './core/scroll';
import { PointerDriver } from './drivers/pointer/PointerDriver';
import { ScrollDriver } from './drivers/scroll/ScrollDriver';
import { listenScroll, readScroll } from './drivers/shared/scrollInput';
import { assertViewable, ViewHost } from './view/ViewHost';

import type {
  DriverKind,
  FullrateConfig,
  FullrateSettings,
  ResolvedConfig,
} from './config/config';
import type {
  ControllerGroup,
  Driver,
  GroupConfig,
  GroupHandle,
  ScrollConfig,
  ScrollHandle,
  ScrollSource,
} from './drivers/Driver';
import type { ViewConfig } from './view/ViewHost';

// 선언한 이름은 객체의 키라 늘 문자열이다. 메서드로 숫자를 넘기면 group('1')로 찾지 못하므로 받지 않는다.
function assertName(kind: string, name: unknown) {
  if (typeof name !== 'string') {
    throw new TypeError(`A ${kind} name must be a string: ${shown(name)}`);
  }
}

// 내부는 Data와 Message를 모르는 채로 값을 나르기만 하므로, 타입 매개변수를 지운 설정으로 다룬다.
function internal<Data, Message>(view: ViewConfig<Data, Message>) {
  return view as unknown as ViewConfig;
}

/** Declare everything up front when creating it; use methods to add things later or change them at runtime. */
class Fullrate<Data = unknown, Message = unknown> {
  /** The driver chosen at creation: `'scroll'` or `'pointer'`. */
  readonly driver: DriverKind;
  // 드라이버와 그룹이 같은 객체를 읽는다. configure()는 이 객체를 그 자리에서 고친다.
  readonly #config: ResolvedConfig;
  readonly #impl: Driver;
  readonly #groups = new Map<string, GroupHandle>();
  readonly #scrolls = new Map<string, ScrollHandle>();
  #view: ViewHost | null = null;
  #destroyed = false;

  /** Creates the groups, scroll areas, and drawing declared in `config`. Throws if any of them is invalid, after cleaning up what it already created. */
  constructor(config: FullrateConfig<Data, Message> = {}) {
    assertObject('config', config);
    const { groups = {}, scrolls = {}, view, ...settings } = config;
    assertObject('groups', groups);
    assertObject('scrolls', scrolls);
    this.#config = resolveConfig(settings);
    // setView(null)과 같게, null은 그리지 않는다는 뜻으로 받는다.
    const drawn = view === null ? undefined : view;
    if (drawn !== undefined) {
      assertViewable(internal(drawn));
    }
    this.driver = chooseDriver(readEnvironment(), this.#config.driver);
    this.#impl =
      this.driver === 'scroll'
        ? new ScrollDriver(this.#config)
        : new PointerDriver(this.#config);
    try {
      for (const [name, group] of Object.entries(groups)) {
        this.addGroup(name, group);
      }
      for (const [name, scroll] of Object.entries(scrolls)) {
        this.addScroll(name, scroll);
      }
      if (drawn !== undefined) {
        this.setView(drawn);
      }
    } catch (error) {
      this.destroy();
      throw error;
    }
  }

  /** Returns the group with the given name. Throws if it doesn't exist. */
  group(name: string): ControllerGroup {
    this.#assertAlive();
    return this.#find(name);
  }

  /** Adds a group. `group` has the same shape as `groups[name]`. Throws if the name is already taken. */
  addGroup(name: string, group: GroupConfig = {}): ControllerGroup {
    this.#assertAlive();
    assertName('group', name);
    if (this.#groups.has(name)) {
      throw new Error(
        `Group already exists: ${shown(name)}. Change it through group(${shown(name)}), or remove it first with removeGroup().`,
      );
    }
    const handle = this.#impl.group(group, name);
    this.#groups.set(name, handle);
    this.#view?.watch(name, handle);
    return handle;
  }

  /** Removes a group. If one of its elements is being pressed, its listeners receive `cancelled` right away. Throws if it doesn't exist. */
  removeGroup(name: string) {
    this.#assertAlive();
    const group = this.#find(name);
    this.#view?.unwatch(name);
    group.destroy();
    this.#groups.delete(name);
  }

  /** Returns the scroll area with the given name. Throws if it doesn't exist. */
  scroll(name: string): ScrollSource {
    this.#assertAlive();
    return this.#findScroll(name);
  }

  /** Adds a scroll area. `scroll` has the same shape as `scrolls[name]`. Throws if the name is already taken. */
  addScroll(name: string, scroll: ScrollConfig): ScrollSource {
    this.#assertAlive();
    assertName('scroll area', name);
    if (this.#scrolls.has(name)) {
      throw new Error(`Scroll area already exists: ${shown(name)}`);
    }
    const where = `scroll area ${shown(name)}`;
    assertObject(where, scroll);
    assertInstance(scroll.element, HTMLElement, 'an element', where);
    warnUnknown(scroll, ['element', 'onFrame'], where);
    const handle = createScroll({
      where,
      config: this.#config,
      clock: this.#impl.clock,
      scroll,
      read: () => readScroll(scroll.element),
      listen: (onScroll) => listenScroll(scroll.element, onScroll),
    });
    this.#scrolls.set(name, handle);
    this.#view?.watchScroll(name, handle);
    return handle;
  }

  /** Removes a scroll area. Throws if it doesn't exist. */
  removeScroll(name: string) {
    this.#assertAlive();
    const scroll = this.#findScroll(name);
    this.#view?.unwatchScroll(name);
    scroll.destroy();
    this.#scrolls.delete(name);
  }

  /**
   * Changes settings. Settings whose value is `undefined` are left unchanged. Throws a `TypeError` if `driver` is given, and a `RangeError` for out-of-range values.
   * Gesture thresholds such as `tapSlop` take effect from the next `pressed` event.
   */
  configure(
    settings: Omit<FullrateSettings, 'driver'> & { driver?: undefined },
  ) {
    this.#assertAlive();
    assertObject('settings', settings);
    const given = defined(settings as FullrateSettings);
    if (given.driver !== undefined) {
      throw new TypeError(
        'driver cannot be changed at runtime. Create a new Fullrate instead.',
      );
    }
    if (given.history !== undefined) {
      assertObject('history', given.history);
    }
    const next = resolveConfig({
      ...this.#config,
      ...given,
      history: { ...this.#config.history, ...defined(given.history) },
    });
    Object.assign(this.#config, next);
  }

  /**
   * Sets or replaces the drawing settings. Pass `null` to stop drawing.
   * A canvas drawn in a worker can't be drawn on again, so pass a new canvas element to replace it.
   * If the new settings are invalid, such as a reused canvas or `data` that can't be cloned, this throws and keeps the current drawing.
   */
  setView(view: ViewConfig<Data, Message> | null) {
    this.#assertAlive();
    if (view === null) {
      this.#view?.destroy();
      this.#view = null;
      return;
    }
    const config = internal(view);
    assertViewable(config);
    // 워커 그리기는 렌더링 업데이트를 60FPS로 묶는 WebKit에서만 쓴다. 다른 브라우저는 메인 스레드로도 화면 주사율을 낸다.
    const offscreen =
      this.driver === 'scroll' && 'transferControlToOffscreen' in config.canvas;
    // 새 대상을 만들다 실패하면 그리던 대상을 지키도록, 다 만든 뒤에 바꾼다.
    const next = new ViewHost(config, this.#impl.clock, offscreen);
    this.#view?.destroy();
    this.#view = next;
    for (const [name, group] of this.#groups) {
      this.#view.watch(name, group);
    }
    for (const [name, scroll] of this.#scrolls) {
      this.#view.watchScroll(name, scroll);
    }
  }

  /** Sends app state to the drawing module. It may be sent to a worker, so it must be structured-cloneable. Throws if no drawing target is set. */
  post(data: Data) {
    this.#assertAlive();
    if (!this.#view) {
      throw new Error(
        'No drawing target. Set one first with the view option or setView().',
      );
    }
    this.#view.post(data);
  }

  /** Tears down all groups, scroll areas, and drawing. A group being pressed receives `cancelled` first. Calling it again does nothing; other methods throw afterwards. */
  destroy() {
    if (this.#destroyed) {
      return;
    }
    // 그룹을 없애며 알린 cancelled에서 앱이 post()할 수 있게, 그리기 대상은 맨 마지막에 없앤다.
    for (const group of this.#groups.values()) {
      group.destroy();
    }
    this.#groups.clear();
    for (const scroll of this.#scrolls.values()) {
      scroll.destroy();
    }
    this.#scrolls.clear();
    this.setView(null);
    this.#impl.destroy();
    this.#destroyed = true;
  }

  #assertAlive() {
    if (this.#destroyed) {
      throw new Error(
        'This Fullrate was destroyed. Create a new one to use it again.',
      );
    }
  }

  #findScroll(name: string) {
    const scroll = this.#scrolls.get(name);
    if (!scroll) {
      throw new Error(`No such scroll area: ${shown(name)}`);
    }
    return scroll;
  }

  #find(name: string) {
    const group = this.#groups.get(name);
    if (!group) {
      throw new Error(`No such group: ${shown(name)}`);
    }
    return group;
  }
}

export { Fullrate };
