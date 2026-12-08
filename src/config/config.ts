import type { GroupConfig, ScrollConfig } from '../drivers/Driver';
import type { ViewConfig } from '../view/ViewHost';

/** `'scroll'` is the 120Hz technique for Apple's WebKit; `'pointer'` is the standard approach for other browsers. */
type DriverKind = 'scroll' | 'pointer';

interface HistoryConfig {
  /** Number of input samples kept for velocity calculation. Defaults to `32`. */
  capacity?: number;
  /** Time span (ms) of recent input used for velocity calculation. Defaults to `80`. */
  velocityWindowMs?: number;
}

/** Settings that can be changed at runtime with `configure()`, except `driver`, which is fixed at creation. */
interface FullrateSettings {
  /** With `'auto'`, the driver is chosen from the environment at creation. Defaults to `'auto'`. */
  driver?: DriverKind | 'auto';
  /** Target display refresh rate. The `scroll` driver times its input reads from it. Defaults to `120`. */
  displayHz?: number;
  /** Number of input reads per frame. `scroll` driver only. Defaults to `2`. */
  samplesPerFrame?: number;
  /** How far ahead of the display refresh (ms) input is read. `scroll` driver only. Defaults to `1`. */
  leadMs?: number;
  /** How long (ms) `onFrame` keeps being called after release. Defaults to `400`. */
  idleMs?: number;
  /** A release within this distance (CSS pixels) of the press counts as a tap. With `axis: 'either'`, the axis locks once this distance is exceeded. Defaults to `10`. */
  tapSlop?: number;
  /** Whether to hold the display at 120Hz while pressed. `scroll` driver only. Defaults to `true`. */
  boost?: boolean;
  /** How much recent input is kept to compute velocity. */
  history?: HistoryConfig;
}

/** `Data` is the type of `data` the drawing module receives. It is inferred from `view.load`, and `post()` accepts only that type. */
interface FullrateConfig<Data = unknown> extends FullrateSettings {
  /** Groups of draggable elements, keyed by name. */
  groups?: Record<string, GroupConfig>;
  /** Existing scroll areas whose position is read, keyed by name. */
  scrolls?: Record<string, ScrollConfig>;
  /** Where and how to draw. */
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

// 문자열 '120'을 숫자 120과 구별해 보여 준다.
function shown(value: unknown) {
  return typeof value === 'string' ? `'${value}'` : String(value);
}

function assertPositive(name: string, value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      `${name} must be a number greater than 0: ${shown(value)}`,
    );
  }
}

function assertNonNegative(name: string, value: number) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(
      `${name} must be a number of 0 or greater: ${shown(value)}`,
    );
  }
}

function assertWhole(name: string, value: number) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(
      `${name} must be a whole number greater than 0: ${shown(value)}`,
    );
  }
}

function assertBoolean(name: string, value: unknown) {
  if (typeof value !== 'boolean') {
    throw new RangeError(`${name} must be true or false: ${shown(value)}`);
  }
}

function defined<T extends object>(settings: T | undefined): Partial<T> {
  return Object.fromEntries(
    Object.entries(settings ?? {}).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

function assertOneOf(name: string, value: unknown, options: readonly string[]) {
  if (!options.includes(value as string)) {
    throw new RangeError(
      `${name} must be one of ${options.join(', ')}: ${shown(value)}`,
    );
  }
}

function assertInstance(
  value: unknown,
  type: abstract new () => object,
  expected: string,
  where: string,
) {
  if (!(value instanceof type)) {
    throw new TypeError(
      `Expected ${expected} for ${where}, but got ${shown(value)}.`,
    );
  }
}

function resolveConfig(config: FullrateSettings = {}): ResolvedConfig {
  const resolved: ResolvedConfig = {
    ...DEFAULT_CONFIG,
    ...defined(config),
    history: { ...DEFAULT_CONFIG.history, ...defined(config.history) },
  };
  assertOneOf('driver', resolved.driver, DRIVERS);
  assertPositive('displayHz', resolved.displayHz);
  assertWhole('samplesPerFrame', resolved.samplesPerFrame);
  assertPositive('idleMs', resolved.idleMs);
  assertWhole('history.capacity', resolved.history.capacity);
  assertPositive('history.velocityWindowMs', resolved.history.velocityWindowMs);
  assertNonNegative('leadMs', resolved.leadMs);
  assertNonNegative('tapSlop', resolved.tapSlop);
  assertBoolean('boost', resolved.boost);
  return resolved;
}

export {
  assertBoolean,
  assertInstance,
  assertOneOf,
  defined,
  DEFAULT_CONFIG,
  resolveConfig,
  shown,
};
export type {
  DriverKind,
  FullrateConfig,
  FullrateSettings,
  HistoryConfig,
  ResolvedConfig,
};
