import type { DriverKind } from '../config/config';

interface EnvironmentFacts {
  hasGestureEvent: boolean;
}

// Apple의 WebKit(iOS, iPadOS, macOS Safari와 WKWebView)은 렌더링 업데이트를 60FPS로 묶는다.
// GestureEvent는 이 WebKit에만 있어, 이 값으로 WebKit을 가린다.
function chooseDriver(
  facts: EnvironmentFacts,
  preferred: DriverKind | 'auto',
): DriverKind {
  if (preferred !== 'auto') {
    return preferred;
  }
  return facts.hasGestureEvent ? 'scroll' : 'pointer';
}

function readEnvironment(scope: object = globalThis): EnvironmentFacts {
  return { hasGestureEvent: 'GestureEvent' in scope };
}

export { chooseDriver, readEnvironment };
export type { EnvironmentFacts };
