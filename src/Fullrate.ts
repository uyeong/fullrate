import { resolveConfig } from './config/config';
import { chooseDriver, readEnvironment } from './core/environment';
import { createScroll } from './core/scroll';
import { PointerDriver } from './drivers/pointer/PointerDriver';
import { ScrollDriver } from './drivers/scroll/ScrollDriver';
import { listenScroll, readScroll } from './drivers/shared/scrollInput';
import { assertDrawable, ViewHost } from './view/ViewHost';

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

/** Declare everything up front when creating it; use methods to add things later or change them at runtime. */
class Fullrate<Data = unknown> {
  /** The driver chosen at creation: `'scroll'` or `'pointer'`. */
  readonly driver: DriverKind;
  // 드라이버와 그룹이 같은 객체를 읽는다. configure()는 이 객체를 그 자리에서 고친다.
  readonly #config: ResolvedConfig;
  readonly #impl: Driver;
  readonly #groups = new Map<string, GroupHandle>();
  readonly #scrolls = new Map<string, ScrollHandle>();
  #view: ViewHost | null = null;

  constructor({
    groups = {},
    scrolls = {},
    view,
    ...settings
  }: FullrateConfig<Data> = {}) {
    this.#config = resolveConfig(settings);
    if (view) {
      assertDrawable(view.canvas);
    }
    this.driver = chooseDriver(readEnvironment(), this.#config.driver);
    this.#impl =
      this.driver === 'scroll' ? new ScrollDriver() : new PointerDriver();
    this.#impl.init(this.#config);
    for (const [name, group] of Object.entries(groups)) {
      this.addGroup(name, group);
    }
    for (const [name, scroll] of Object.entries(scrolls)) {
      this.addScroll(name, scroll);
    }
    if (view) {
      this.setView(view);
    }
  }

  /** Returns the group with the given name. Throws if it doesn't exist. */
  group(name: string): ControllerGroup {
    return this.#find(name);
  }

  /** Adds a group. `group` has the same shape as `groups[name]`. Throws if the name is already taken. */
  addGroup(name: string, group: GroupConfig = {}): ControllerGroup {
    if (this.#groups.has(name)) {
      throw new Error(
        `Group already exists: ${name}. Use group(name).configure() to change it.`,
      );
    }
    const handle = this.#impl.group(group);
    this.#groups.set(name, handle);
    this.#view?.watch(name, handle);
    return handle;
  }

  /** Removes a group. Throws if it doesn't exist. */
  removeGroup(name: string) {
    const group = this.#find(name);
    this.#view?.unwatch(name);
    group.destroy();
    this.#groups.delete(name);
  }

  /** Returns the scroll area with the given name. Throws if it doesn't exist. */
  scroll(name: string): ScrollSource {
    return this.#findScroll(name);
  }

  /** Adds a scroll area. `scroll` has the same shape as `scrolls[name]`. Throws if the name is already taken. */
  addScroll(name: string, scroll: ScrollConfig): ScrollSource {
    if (this.#scrolls.has(name)) {
      throw new Error(`Scroll area already exists: ${name}`);
    }
    const handle = createScroll({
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
    const scroll = this.#findScroll(name);
    this.#view?.unwatchScroll(name);
    scroll.destroy();
    this.#scrolls.delete(name);
  }

  /**
   * Changes settings. Throws a `TypeError` if `driver` is included.
   * Gesture thresholds such as `tapSlop` take effect from the next `pressed` event.
   */
  configure(settings: Omit<FullrateSettings, 'driver'>) {
    if ('driver' in settings) {
      throw new TypeError(
        'driver cannot be changed at runtime. Create a new Fullrate instead.',
      );
    }
    const next = resolveConfig({
      ...this.#config,
      ...settings,
      history: { ...this.#config.history, ...settings.history },
    });
    Object.assign(this.#config, next);
  }

  /**
   * Sets or replaces the drawing settings. Pass `null` to stop drawing.
   * A canvas drawn in a worker can't be drawn on again, so pass a new canvas element to replace it. Otherwise this throws and keeps the current drawing.
   */
  setView(view: ViewConfig<Data> | null) {
    if (view) {
      assertDrawable(view.canvas);
    }
    this.#view?.destroy();
    this.#view = null;
    if (!view) {
      return;
    }
    // 워커 그리기는 렌더링 업데이트를 60FPS로 묶는 WebKit에서만 쓴다. 다른 브라우저는 메인 스레드로도 화면 주사율을 낸다.
    const offscreen =
      this.driver === 'scroll' && 'transferControlToOffscreen' in view.canvas;
    this.#view = new ViewHost(view, this.#impl.clock, offscreen);
    for (const [name, group] of this.#groups) {
      this.#view.watch(name, group);
    }
    for (const [name, scroll] of this.#scrolls) {
      this.#view.watchScroll(name, scroll);
    }
  }

  /** Sends app state to the drawing module. It may be sent to a worker, so it must be structured-cloneable. Throws if no drawing target is set. */
  post(data: Data) {
    if (!this.#view) {
      throw new Error(
        'No drawing target. Set one first with the view option or setView().',
      );
    }
    this.#view.post(data);
  }

  /** Tears down all groups, scroll areas, and drawing. */
  destroy() {
    this.setView(null);
    for (const group of this.#groups.values()) {
      group.destroy();
    }
    this.#groups.clear();
    for (const scroll of this.#scrolls.values()) {
      scroll.destroy();
    }
    this.#scrolls.clear();
    this.#impl.destroy();
  }

  #findScroll(name: string) {
    const scroll = this.#scrolls.get(name);
    if (!scroll) {
      throw new Error(`No such scroll area: ${name}`);
    }
    return scroll;
  }

  #find(name: string) {
    const group = this.#groups.get(name);
    if (!group) {
      throw new Error(`No such group: ${name}`);
    }
    return group;
  }
}

export { Fullrate };
