import { resolveConfig } from './config/config';
import { chooseDriver, readEnvironment } from './core/environment';
import { PointerDriver } from './drivers/pointer/PointerDriver';
import { ScrollDriver } from './drivers/scroll/ScrollDriver';

import type { DriverKind, FullrateConfig } from './config/config';
import type { ControllerGroup, Driver } from './drivers/Driver';

// 사용자 코드가 쓰는 파사드다. 만들 때 환경을 보고 드라이버를 하나 고르고, 이후에는 그 드라이버에 맡긴다.
class Fullrate {
  readonly driver: DriverKind;
  readonly #impl: Driver;
  readonly #groups = new Set<ControllerGroup>();

  constructor(config?: FullrateConfig) {
    const resolved = resolveConfig(config);
    this.driver = chooseDriver(readEnvironment(), resolved.driver);
    this.#impl =
      this.driver === 'scroll' ? new ScrollDriver() : new PointerDriver();
    this.#impl.init(resolved);
  }

  group(): ControllerGroup {
    const group = this.#impl.group();
    this.#groups.add(group);
    return group;
  }

  destroy() {
    for (const group of this.#groups) {
      group.destroy();
    }
    this.#groups.clear();
    this.#impl.destroy();
  }
}

export { Fullrate };
