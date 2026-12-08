import { resolveConfig } from './config/config';
import { chooseDriver, readEnvironment } from './core/environment';
import { PointerDriver } from './drivers/pointer/PointerDriver';
import { ScrollDriver } from './drivers/scroll/ScrollDriver';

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
} from './drivers/Driver';

// 사용자 코드가 쓰는 파사드다. 만들 때 환경을 보고 드라이버를 하나 고르고, 이후에는 그 드라이버에 맡긴다.
// 필요한 것은 모두 만들 때 선언하고, 메서드는 나중에 더하거나 실행 중에 바꿀 때 쓴다.
class Fullrate {
  readonly driver: DriverKind;
  // 드라이버와 그룹이 같은 객체를 읽는다. configure()는 이 객체를 그 자리에서 고친다.
  readonly #config: ResolvedConfig;
  readonly #impl: Driver;
  readonly #groups = new Map<string, GroupHandle>();

  constructor({ groups = {}, ...settings }: FullrateConfig = {}) {
    this.#config = resolveConfig(settings);
    this.driver = chooseDriver(readEnvironment(), this.#config.driver);
    this.#impl =
      this.driver === 'scroll' ? new ScrollDriver() : new PointerDriver();
    this.#impl.init(this.#config);
    for (const [name, group] of Object.entries(groups)) {
      this.addGroup(name, group);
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
    return handle;
  }

  removeGroup(name: string) {
    this.#find(name).destroy();
    this.#groups.delete(name);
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

  destroy() {
    for (const group of this.#groups.values()) {
      group.destroy();
    }
    this.#groups.clear();
    this.#impl.destroy();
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
