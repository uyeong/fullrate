# fullrate

웹에서 손가락 입력과 화면 그리기를 기기의 화면 주사율 그대로 처리하는 모듈이다.

## 배경

iOS Safari는 `requestAnimationFrame`과 렌더링 업데이트를 1초에 60번으로 묶는다. 그래서 120Hz 화면의 iPhone에서도 JavaScript로 움직이는 화면은 60FPS에 머문다. macOS Safari와 앱 안의 WKWebView도 같다.

[rida.dev의 글](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)은 이 제한을 두 가지로 넘는다.

- **입력**: 투명한 스크롤 영역을 컨트롤러로 겹쳐 두고, 스크롤 위치를 vsync에 맞춰 1초에 최대 120번 읽는다.
- **그리기**: 워커의 `OffscreenCanvas`로 그린다. 이 프레임은 렌더링 과정을 기다리지 않고 화면에 나온다.

다른 브라우저는 rAF와 포인터 이벤트가 이미 화면 주사율을 따르므로, 이 방법이 필요 없다. 그래서 이 모듈은 사용하는 쪽에 인터페이스 하나만 보여 주고, 초기화할 때 환경에 맞는 구현을 고른다.

## 사용법

필요한 것은 모두 만들 때 선언한다. 메서드는 나중에 더하거나 실행 중에 바꿀 때 쓴다. 이 원칙은 [CLAUDE.md](./CLAUDE.md#api-설계-원칙)에 있다.

```ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: [homeEl, { element: searchEl, id: 'search', axis: 'both' }],
      onFrame: ({ events, pointer }) => {
        // events: pressed, moved, released, cancelled
        // pointer: 지금 누르고 있는 요소의 id, 위치, 거리, 속도
      },
    },
  },
});

fullrate.addGroup('sheet', { axis: 'y', elements: [sheetEl], onFrame }); // 나중에 더하기
fullrate.group('tabs').configure({ axis: 'both' }); // 다음 누르기부터 적용
fullrate.configure({ tapSlop: 20 });
fullrate.destroy();
```

### 스크롤 영역 읽기

이미 있는 스크롤 영역(scroll snap 시트, 목록 등)의 위치를 읽을 때는 `scrolls`를 선언한다. 오버레이를 덮지 않으므로 네이티브 스크롤과 스냅, 관성, 바운스가 그대로 남는다. 스크롤되는 동안 그룹과 같은 시계로 프레임마다 위치를 읽는다. 그래서 Apple의 WebKit에서는 scroll 이벤트가 60Hz로 와도 위치는 120Hz로 읽는다.

```ts
const fullrate = new Fullrate({
  scrolls: {
    sheet: {
      element: scroller,
      onFrame: ({ position, velocity, max }) => {
        // position: scrollLeft와 scrollTop, max: 스크롤할 수 있는 가장 먼 위치
      },
    },
  },
});
fullrate.addScroll('list', { element: listEl, onFrame }); // 나중에 더하기
```

그리기 모듈은 `ViewFrame.scrolls[name]`으로 같은 값을 받는다. 스크롤하지 않을 때도 지금 위치가 늘 들어 있다.

### 그리기

캔버스에 그릴 때는 `view`를 함께 선언한다. 그리기 모듈은 Apple의 WebKit에서는 워커의 `OffscreenCanvas`로, 그 밖에서는 메인 스레드에서 돈다. 두 곳에서 같은 코드가 돈다.

```ts
// main.ts
const fullrate = new Fullrate({
  groups: { tabs: { axis: 'x', elements: tabEls } },
  view: {
    canvas,
    load: async () => (await import('./draw')).view,
    worker: () =>
      new Worker(new URL('./draw.worker.ts', import.meta.url), {
        type: 'module',
      }),
    // 그리기 모듈이 emit()으로 보낸 값을 받는다
    onMessage: (message) => showScore(message),
    // 처음 그릴 때 넘길 앱 상태다. post()와 같은 값이다
    data: { selected: 0 },
  },
});
fullrate.post({ selected: 2 }); // 앱 상태를 바꿔 그리기 모듈에 보낸다. 보낼 때 복제한다
// post()와 view.data의 타입은 load가 돌려주는 그리기 모듈의 Data 타입으로 검사한다

// draw.ts
export const view = defineView({
  // emit은 메인 스레드로 값을 보낸다
  setup: ({ canvas, width, height, dpr, emit }) => ({
    ctx: canvas.getContext('2d'),
    emit,
  }),
  // frames는 그룹 이름을 키로 모든 그룹을 담는다. 입력이 없으면 events는 비고 pointer는 마지막 값이다.
  // layout은 그룹 요소의 영역이다. 그리기 모듈이 받는 위치는 모두 캔버스 기준이다.
  // true를 돌려주면 입력이 없어도 다음 프레임에 다시 부른다.
  frame: (state, { now, frames, layout, data }) => false,
  // 선택. 캔버스 크기가 바뀌면 픽셀 크기를 다시 맞춘 뒤 부르고, frame을 한 번 더 부른다.
  resize: (state, { width, height, dpr }) => {},
  // 선택. Fullrate를 없애거나 setView()로 그리기 대상을 바꿀 때 한 번 부른다.
  destroy: (state) => {},
});

// draw.worker.ts
import { serveView } from 'fullrate';
import { view } from './draw';
serveView(view);
```

그리기 모듈은 만들자마자 한 번 그린다. 그 뒤로는 입력이 올 때, `post()`할 때, 캔버스 크기가 바뀔 때, `frame`이 true를 돌려줬을 때 다시 그린다. `onFrame` 안에서 `post()`한 값은 같은 프레임의 그리기에 함께 들어간다. 워커에서는 `performance.now()`의 기준이 메인 스레드와 다르므로, 시각은 `ViewFrame.now`를 쓴다.

모듈이 무엇을 약속하는지는 테스트가 명세로서 설명한다. [`src/Fullrate.test.ts`](./src/Fullrate.test.ts)는 사용처별 약속을 담고, 드라이버마다의 약속은 `src/drivers/*/*.test.ts`에, 그리기의 약속은 `src/view/View.test.ts`에 있다.

## 구조

union-player처럼, 파사드가 환경에 맞는 드라이버를 하나 골라 갖는다. 사용자 코드는 파사드만 쓴다.

```mermaid
classDiagram
  direction LR
  class Fullrate {
    group(name) ControllerGroup
    addGroup(name, config) ControllerGroup
    removeGroup(name)
    configure(settings)
    setView(config)
    post(data)
    destroy()
  }
  class ViewHost
  class Driver {
    <<interface>>
    init(config)
    group(config) ControllerGroup
    destroy()
  }
  class ControllerGroup {
    <<interface>>
    add(entry) Controller
    remove(element)
    configure(settings)
    onFrame(listener) unsubscribe
  }
  class ScrollDriver
  class PointerDriver
  Fullrate o-- Driver
  Fullrate o-- ViewHost
  ScrollDriver ..|> Driver
  PointerDriver ..|> Driver
  Driver --> ControllerGroup
```

| 구성 요소       | 하는 일                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| `Fullrate`      | 사용자가 쓰는 파사드. 초기화할 때 환경을 판별해 드라이버를 고르고, 그룹을 이름으로 관리한다 |
| `ScrollDriver`  | Apple의 WebKit용. 스크롤 영역 오버레이와 120Hz 읽기 루프, 화면 주사율 유지 스크롤을 쓴다    |
| `PointerDriver` | 그 밖의 브라우저용. 포인터 이벤트와 `getCoalescedEvents()`, rAF를 쓴다                      |
| `src/core`      | 두 드라이버가 함께 쓰는 규칙. 그룹, 제스처 판정, 속도, 프레임 시계, 읽기 시각 계산 등이다   |
| `src/config`    | 초기 설정의 인터페이스와 기본값, 검증                                                       |

작업 순서와 남은 일은 [TODO.md](./TODO.md)에 있다.

## 저장소 구성

| 디렉터리 | 내용                                                |
| -------- | --------------------------------------------------- |
| `src`    | 모듈 소스와 단위 테스트                             |
| `demo`   | 데모 페이지. 홈, 사용법, 쇼케이스로 이루어진다      |
| `skills` | 이 모듈로 비슷한 기능을 구현할 에이전트를 위한 스킬 |

## 설정

`new Fullrate(config)`에 넘기는 값이다. 주지 않은 값은 기본값을 쓴다. `driver`를 뺀 값은 `configure()`로 실행 중에 바꿀 수 있다.

| 이름                       | 기본값   | 뜻                                                                                                             |
| -------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `driver`                   | `'auto'` | 드라이버. `'auto'`면 환경을 보고 `'scroll'`과 `'pointer'` 가운데 고른다                                        |
| `displayHz`                | `120`    | 목표 화면 주사율                                                                                               |
| `samplesPerFrame`          | `2`      | 한 프레임에 입력을 읽는 횟수(`scroll` 드라이버)                                                                |
| `leadMs`                   | `1`      | vsync보다 먼저 읽는 여유 시간(`scroll` 드라이버)                                                               |
| `idleMs`                   | `400`    | 손을 뗀 뒤 프레임을 더 보내는 시간                                                                             |
| `tapSlop`                  | `10`     | 탭으로 보는 거리(CSS 픽셀). `axis: 'either'`에서는 이 거리를 넘을 때 축을 잠근다                               |
| `boost`                    | `true`   | 화면 주사율을 120Hz로 유지하는 숨긴 스크롤을 쓸지(`scroll` 드라이버)                                           |
| `history.capacity`         | `32`     | 속도 계산에 쓰는 샘플 수                                                                                       |
| `history.velocityWindowMs` | `80`     | 속도를 계산하는 시간 범위                                                                                      |
| `groups`                   | `{}`     | 이름마다 그룹 하나. 그룹은 `axis`(기본 `'both'`), `elements`, `onFrame`을 받는다                               |
| `scrolls`                  | `{}`     | 이름마다 읽을 스크롤 영역 하나. `element`와 `onFrame`을 받는다                                                 |
| `view`                     | 없음     | 그리기 대상. `canvas`, `load`, `worker`(선택), `onMessage`(선택), `data`(선택)를 받는다. 바꿀 때는 `setView()` |

## 개발

```bash
pnpm install
pnpm test        # 단위 테스트
pnpm test:coverage  # 단위 테스트와 커버리지(목표 70%)
pnpm lint
pnpm typecheck
pnpm build       # dist에 ESM 번들과 타입 선언을 만든다
```

Node 버전은 `.nvmrc`를 따른다.

## 지원 환경

지원 범위는 다음과 같다.

| 환경     | 지원 범위     |
| -------- | ------------- |
| 데스크톱 | 최신 브라우저 |
| iOS      | 16.0 이상     |
| Android  | 9.0 이상      |

빌드 대상 브라우저는 `package.json`의 `browserslist`에 둔다.

## 참고 문서

- [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)
- 원리를 단계별로 살펴보는 데모
  - [스크롤 위치를 120Hz로 읽는 원리](https://codepen.io/uyeong/full/XJRGRRv)
  - [canvas를 120FPS로 내보내는 원리](https://codepen.io/uyeong/full/PwmLRZy)
  - 탭 바 단계별 데모: [구조](https://codepen.io/uyeong/full/emWXMgz), [컨트롤러](https://codepen.io/uyeong/full/wBdOmdZ), [상태 기계](https://codepen.io/uyeong/full/WbjmzjV), [셰이더](https://codepen.io/uyeong/full/pvPYLwJ)
- union-player: 환경마다 구현을 고르는 구조의 참고 사례
