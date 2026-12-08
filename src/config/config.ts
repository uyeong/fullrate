import type { GroupConfig, ScrollConfig } from '../drivers/Driver';
import type { ViewConfig } from '../view/ViewHost';

type DriverKind = 'scroll' | 'pointer';

interface HistoryConfig {
  capacity?: number;
  velocityWindowMs?: number;
}

// 실행 중에 configure()로 바꿀 수 있는 값이다. driver만은 만들 때 한 번 정한다.
interface FullrateSettings {
  // 'auto'면 초기화할 때 환경을 보고 고른다.
  driver?: DriverKind | 'auto';
  displayHz?: number;
  samplesPerFrame?: number;
  leadMs?: number;
  idleMs?: number;
  // 누른 뒤 이 거리(CSS 픽셀) 안에서 떼면 탭으로 본다. axis가 'either'면 이 거리를 넘을 때 축을 잠근다.
  tapSlop?: number;
  boost?: boolean;
  history?: HistoryConfig;
}

// Data는 그리기 모듈이 받는 data의 타입이다. view의 load에서 추론하고, post()도 같은 타입만 받는다.
interface FullrateConfig<Data = unknown> extends FullrateSettings {
  // 이름마다 그룹 하나를 선언한다. 나중에 더할 그룹은 addGroup()으로 더한다.
  groups?: Record<string, GroupConfig>;
  // 이름마다 읽을 스크롤 영역 하나를 선언한다. 나중에 더할 영역은 addScroll()로 더한다.
  scrolls?: Record<string, ScrollConfig>;
  // 그리기 대상이다. 나중에 정하거나 바꿀 때는 setView()를 쓴다.
  view?: ViewConfig<Data>;
}

interface ResolvedConfig {
  driver: DriverKind | 'auto';
  displayHz: number;
  samplesPerFrame: number;
  leadMs: number;
  idleMs: number;
  tapSlop: number;
  boost: boolean;
  history: Required<HistoryConfig>;
}

// 기본값은 rida.dev 글의 데모 코드 설정을 따른다.
const DEFAULT_CONFIG: ResolvedConfig = {
  driver: 'auto',
  displayHz: 120,
  samplesPerFrame: 2,
  leadMs: 1,
  idleMs: 400,
  tapSlop: 10,
  boost: true,
  history: { capacity: 32, velocityWindowMs: 80 },
};
const DRIVERS = ['auto', 'scroll', 'pointer'];

function assertPositive(name: string, value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name}는 0보다 큰 수여야 한다: ${value}`);
  }
}

function assertNonNegative(name: string, value: number) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name}는 0 이상이어야 한다: ${value}`);
  }
}

function resolveConfig(config: FullrateSettings = {}): ResolvedConfig {
  const resolved: ResolvedConfig = {
    ...DEFAULT_CONFIG,
    ...config,
    history: { ...DEFAULT_CONFIG.history, ...config.history },
  };
  if (!DRIVERS.includes(resolved.driver)) {
    throw new RangeError(
      `driver는 ${DRIVERS.join(', ')} 중 하나여야 한다: ${resolved.driver}`,
    );
  }
  assertPositive('displayHz', resolved.displayHz);
  assertPositive('samplesPerFrame', resolved.samplesPerFrame);
  assertPositive('idleMs', resolved.idleMs);
  assertPositive('history.capacity', resolved.history.capacity);
  assertPositive('history.velocityWindowMs', resolved.history.velocityWindowMs);
  assertNonNegative('leadMs', resolved.leadMs);
  assertNonNegative('tapSlop', resolved.tapSlop);
  return resolved;
}

export { DEFAULT_CONFIG, resolveConfig };
export type {
  DriverKind,
  FullrateConfig,
  FullrateSettings,
  HistoryConfig,
  ResolvedConfig,
};
