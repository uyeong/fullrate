import { resolveConfig } from './config/config';
import { chooseDriver, readEnvironment } from './core/environment';
import { createScroll } from './core/scroll';
import { PointerDriver } from './drivers/pointer/PointerDriver';
import { ScrollDriver } from './drivers/scroll/ScrollDriver';
import { listenScroll, readScroll } from './drivers/shared/scrollInput';
import { ViewHost } from './view/ViewHost';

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

// 사용자 코드가 쓰는 파사드다. 만들 때 환경을 보고 드라이버를 하나 고르고, 이후에는 그 드라이버에 맡긴다.
// 필요한 것은 모두 만들 때 선언하고, 메서드는 나중에 더하거나 실행 중에 바꿀 때 쓴다.
class Fullrate<Data = unknown> {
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

  group(name: string): ControllerGroup {
    return this.#find(name);
  }

  addGroup(name: string, group: GroupConfig = {}): ControllerGroup {
    if (this.#groups.has(name)) {
      throw new Error(
        `이미 있는 그룹이다: ${name}. 바꾸려면 group(name).configure()를 쓴다.`,
      );
    }
    const handle = this.#impl.group(group);
    this.#groups.set(name, handle);
    this.#view?.watch(name, handle);
    return handle;
  }

  removeGroup(name: string) {
    const group = this.#find(name);
    this.#view?.unwatch(name);
    group.destroy();
    this.#groups.delete(name);
  }

  scroll(name: string): ScrollSource {
    return this.#findScroll(name);
  }

  addScroll(name: string, scroll: ScrollConfig): ScrollSource {
    if (this.#scrolls.has(name)) {
      throw new Error(`이미 있는 스크롤 영역이다: ${name}`);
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

  removeScroll(name: string) {
    const scroll = this.#findScroll(name);
    this.#view?.unwatchScroll(name);
    scroll.destroy();
    this.#scrolls.delete(name);
  }

  configure(settings: Omit<FullrateSettings, 'driver'>) {
    if ('driver' in settings) {
      throw new TypeError(
        'driver는 실행 중에 바꿀 수 없다. 새 Fullrate를 만든다.',
      );
    }
    const next = resolveConfig({
      ...this.#config,
      ...settings,
      history: { ...this.#config.history, ...settings.history },
    });
    Object.assign(this.#config, next);
  }

  // 그리기 대상을 정하거나 바꾼다. null이면 그만 그린다.
  setView(view: ViewConfig<Data> | null) {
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

  // 그리기 모듈에 앱 상태를 보낸다. 워커로도 보내므로 구조화 복제할 수 있는 값이어야 한다.
  post(data: Data) {
    if (!this.#view) {
      throw new Error(
        '그리기 대상이 없다. view 설정이나 setView()로 먼저 정한다.',
      );
    }
    this.#view.post(data);
  }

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
      throw new Error(`없는 스크롤 영역이다: ${name}`);
    }
    return scroll;
  }

  #find(name: string) {
    const group = this.#groups.get(name);
    if (!group) {
      throw new Error(`없는 그룹이다: ${name}`);
    }
    return group;
  }
}

export { Fullrate };
