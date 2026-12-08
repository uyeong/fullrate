# fullrate

손가락을 따라 움직이는 웹 UI를 기기의 화면 주사율 그대로 그리는 모듈이다.

iOS Safari는 JavaScript로 움직이는 화면을 1초에 60번만 그린다. 그래서 120Hz 화면의 iPhone에서도 탭 바의 선택 표시나 슬라이더 손잡이를 끌면 움직임이 네이티브 앱보다 덜 부드럽다. macOS Safari와 앱 안의 WKWebView도 같다.

fullrate는 이 환경에서 손가락 위치를 1초에 최대 120번 읽고, 캔버스를 같은 빠르기로 그린다. 방법은 [rida.dev의 글](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)을 따른다. 다른 브라우저는 이미 화면 주사율대로 그리므로, 이때는 표준 방식을 그대로 쓴다. 환경과 상관없이 쓰는 코드는 하나다.

## 써 보기

끌 요소를 그룹으로 묶어 선언하면, 누르는 동안 fullrate가 프레임마다 `onFrame`을 호출한다.

```ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: tabButtons,
      onFrame: ({ events, pointer }) => {
        for (const event of events) {
          if (event.kind === 'released') {
            select(event.tap ? event.id : nearestTab(event));
          }
        }
        if (pointer) {
          moveIndicator(pointer.offset.x);
        }
      },
    },
  },
});

// 화면을 떠날 때
fullrate.destroy();
```

이벤트는 `pressed`, `moved`, `released`, `cancelled` 네 가지다. 모든 이벤트에는 위치(`point`), 누른 뒤로 움직인 거리(`offset`), 시각(`at`), 누를 때 잰 요소 영역(`rect`)이 들어 있다. 손을 떼면 속도(`velocity`)와 탭인지 여부(`tap`)도 함께 제공한다.

## 캔버스로 그리기

DOM을 고쳐 그리면 iOS Safari에서는 여전히 60FPS다. 그래서 움직이는 부분은 캔버스에 그린다. 그리기 모듈은 iOS Safari를 비롯한 Apple의 WebKit에서는 워커에서, 그 밖에서는 메인 스레드에서 돈다.

```ts
// main.ts
const fullrate = new Fullrate({
  groups: { tabs: { axis: 'x', elements: tabButtons } },
  view: {
    canvas,
    load: async () => (await import('./tabs.draw')).view,
    worker: () =>
      new Worker(new URL('./tabs.worker.ts', import.meta.url), {
        type: 'module',
      }),
    data: { selected: 0 },
  },
});
fullrate.post({ selected: 2 });
```

```ts
// tabs.draw.ts
import { defineView } from 'fullrate';

export const view = defineView({
  setup: ({ canvas, dpr }) => ({ ctx: canvas.getContext('2d') }),
  frame: (state, { frames, layout, data }) => {
    // frames.tabs.pointer를 따라가거나, layout.tabs[data.selected] 자리로 돌아간다
    return stillMoving;
  },
});
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';
import { view } from './tabs.draw';

serveView(view);
```

`frame`이 `true`를 돌려주면 손을 뗀 뒤에도 다음 프레임에 다시 그린다. 그리기 모듈이 받는 위치는 모두 캔버스 기준이다.

## 스크롤 위치 읽기

scroll snap으로 만든 바텀 시트처럼 브라우저가 움직이는 스크롤은 그대로 두고, 그 위치만 읽을 수도 있다. 스크롤 이벤트가 1초에 60번 와도 위치는 120번 읽는다.

```ts
const fullrate = new Fullrate({
  scrolls: {
    sheet: { element: scroller, onFrame: ({ position, max }) => {} },
  },
});
```

## 설정

자주 바꾸는 값은 다음과 같다. 모든 설정과 메서드는 데모의 API 페이지에 정리했다.

| 이름      | 기본값   | 뜻                                                              |
| --------- | -------- | --------------------------------------------------------------- |
| `driver`  | `'auto'` | `'pointer'`로 두면 iOS에서도 표준 방식을 쓴다. 비교할 때 쓴다   |
| `tapSlop` | `10`     | 이 거리(CSS 픽셀) 안에서 떼면 탭으로 본다                       |
| `idleMs`  | `400`    | 손을 뗀 뒤에도 프레임을 더 보내는 시간(ms). 관성을 그릴 때 쓴다 |

선언한 뒤에는 메서드로 바꾼다. 메서드는 선언과 같은 모양의 값을 받는다.

```ts
fullrate.addGroup('sheet', { axis: 'y', elements: [sheetEl], onFrame });
fullrate.group('tabs').configure({ axis: 'both' });
fullrate.configure({ tapSlop: 20 });
```

## 데모

`pnpm demo`로 데모를 띄운다. 홈에서는 두 방식을 나란히 비교한다. 쇼케이스에서는 탭 바, 바텀 시트, 슬라이더, 그리기 캔버스 같은 예제 15개를 써 볼 수 있다. 같은 와이파이의 iPhone에서 열면 차이가 보인다.

## 에이전트와 함께 쓰기

패키지의 `skills/fullrate`에 코딩 에이전트용 스킬이 들어 있다. 이 폴더를 받은 에이전트는 사용처에 맞는 구현 방법과 함정을 참고해 코드를 쓴다.

## 지원 환경

지원 범위는 다음과 같다.

| 환경     | 지원 범위     |
| -------- | ------------- |
| 데스크톱 | 최신 브라우저 |
| iOS      | 16.0 이상     |
| Android  | 9.0 이상      |

iOS 16.0~16.3에는 워커에서 캔버스를 그리는 기능이 없다. 이때는 오류 없이 메인 스레드에서 60FPS로 그린다.

## 개발

```bash
pnpm install
pnpm test           # 단위 테스트
pnpm test:coverage  # 커버리지 포함
pnpm lint
pnpm typecheck
pnpm build          # dist에 번들과 타입 선언을 만든다
pnpm demo           # 데모 개발 서버
```

Node 버전은 `.nvmrc`를 따른다. 작업 방식과 설계 원칙은 [CLAUDE.md](./CLAUDE.md)에, 남은 일은 [TODO.md](./TODO.md)에 있다.

## 참고 문서

- [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)
- 원리를 단계별로 살펴보는 데모
  - [스크롤 위치를 120Hz로 읽는 원리](https://codepen.io/uyeong/full/XJRGRRv)
  - [canvas를 120FPS로 내보내는 원리](https://codepen.io/uyeong/full/PwmLRZy)
  - 탭 바 단계별 데모: [구조](https://codepen.io/uyeong/full/emWXMgz), [컨트롤러](https://codepen.io/uyeong/full/wBdOmdZ), [상태 기계](https://codepen.io/uyeong/full/WbjmzjV), [셰이더](https://codepen.io/uyeong/full/pvPYLwJ)
- union-player: 환경마다 구현을 고르는 구조의 참고 사례
