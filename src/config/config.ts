import type { GroupConfig, ScrollConfig } from '../drivers/Driver';
import type { ViewConfig } from '../view/ViewHost';

/** `'scroll'` is the 120Hz technique for Apple's WebKit; `'pointer'` is the standard approach for other browsers. */
type DriverKind = 'scroll' | 'pointer';

/** How much recent input `velocity` is computed from. */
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
  /** How long (ms) `onFrame` keeps being called after release. A change applies right away, even to a release already in progress. Defaults to `400`. */
  idleMs?: number;
  /** A release within this distance (CSS pixels) of the press counts as a tap. With `axis: 'either'`, the axis locks once this distance is exceeded. Defaults to `10`. */
  tapSlop?: number;
  /** Whether to hold the display at 120Hz while pressed. `scroll` driver only. Defaults to `true`. */
  boost?: boolean;
  /** How much recent input is kept to compute velocity. */
  history?: HistoryConfig;
}

/** `Data` is the type of `data` the drawing module receives. It is inferred from `view.load`, and `post()` accepts only that type. */
interface FullrateConfig<
  Data = unknown,
  Message = unknown,
> extends FullrateSettings {
  /** Groups of draggable elements, keyed by name. */
  groups?: Record<string, GroupConfig>;
  /** Existing scroll areas whose position is read, keyed by name. */
  scrolls?: Record<string, ScrollConfig>;
  /** Where and how to draw. */
  view?: ViewConfig<Data, Message>;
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
function shown(value: unknown): string {
  if (typeof value === 'string') {
    return `'${value}'`;
  }
  if (typeof Element !== 'undefined' && value instanceof Element) {
    return `<${value.tagName.toLowerCase()}>`;
  }
  // 요소를 담은 목록을 JSON으로 바꾸면 {"0":{}}처럼 보여 알아보기 어렵다. 그래서 종류와 길이만 보여 준다.
  if (
    typeof value === 'object' &&
    value !== null &&
    Symbol.iterator in value &&
    'length' in value
  ) {
    const kind = Object.getPrototypeOf(value)?.constructor?.name ?? 'List';
    return `${String(kind)}(${String(value.length)})`;
  }
  if (typeof value === 'object' && value !== null) {
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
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
    throw new TypeError(`${name} must be true or false: ${shown(value)}`);
  }
}

function assertObject(where: string, value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${where} must be an object: ${shown(value)}`);
  }
}

function assertFunction(name: string, value: unknown) {
  if (typeof value !== 'function') {
    throw new TypeError(`${name} must be a function: ${shown(value)}`);
  }
}

function defined<T extends object>(settings: T | undefined): Partial<T> {
  return Object.fromEntries(
    Object.entries(settings ?? {}).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

// 알 수 없는 키를 오류로 거부하면 다음 버전에 더할 설정을 쓰는 코드가 깨지므로, 무시하되 오타를 찾을 수 있게 경고한다.
function warnUnknown(
  value: object | undefined,
  known: readonly string[],
  where: string,
) {
  for (const key of Object.keys(value ?? {})) {
    if (!known.includes(key)) {
      console.warn(
        `fullrate: unknown setting ${shown(key)} in ${where} is ignored.`,
      );
    }
  }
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
  if (config.history !== undefined) {
    assertObject('history', config.history);
  }
  warnUnknown(config, Object.keys(DEFAULT_CONFIG), 'the settings');
  warnUnknown(config.history, Object.keys(DEFAULT_CONFIG.history), 'history');
  const given = defined(config);
  const history = defined(config.history);
  const resolved: ResolvedConfig = {
    driver: given.driver ?? DEFAULT_CONFIG.driver,
    displayHz: given.displayHz ?? DEFAULT_CONFIG.displayHz,
    samplesPerFrame: given.samplesPerFrame ?? DEFAULT_CONFIG.samplesPerFrame,
    leadMs: given.leadMs ?? DEFAULT_CONFIG.leadMs,
    idleMs: given.idleMs ?? DEFAULT_CONFIG.idleMs,
    tapSlop: given.tapSlop ?? DEFAULT_CONFIG.tapSlop,
    boost: given.boost ?? DEFAULT_CONFIG.boost,
    history: {
      capacity: history.capacity ?? DEFAULT_CONFIG.history.capacity,
      velocityWindowMs:
        history.velocityWindowMs ?? DEFAULT_CONFIG.history.velocityWindowMs,
    },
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
  assertFunction,
  assertInstance,
  assertObject,
  assertOneOf,
  defined,
  DEFAULT_CONFIG,
  resolveConfig,
  shown,
  warnUnknown,
};
export type {
  DriverKind,
  FullrateConfig,
  FullrateSettings,
  HistoryConfig,
  ResolvedConfig,
};
