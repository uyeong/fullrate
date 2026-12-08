// 테스트가 만든 Fullrate를 기억했다가 afterEach에서 없앤다. 빌드와 커버리지에서 뺀다.
// Fullrate는 문서에도 리스너를 붙이므로, 없애지 않으면 다음 테스트로 넘어간다.
import { Fullrate as Base } from '../index';

import type { FullrateConfig } from '../index';

const created: { destroy(): void }[] = [];

class Fullrate<Data = unknown, Message = unknown> extends Base<Data, Message> {
  constructor(config?: FullrateConfig<Data, Message>) {
    super(config);
    created.push(this);
  }
}

function destroyCreated() {
  for (const fullrate of created.splice(0)) {
    fullrate.destroy();
  }
}

export { destroyCreated, Fullrate };
