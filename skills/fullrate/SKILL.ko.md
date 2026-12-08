# fullrate

이 문서는 에이전트 스킬 [SKILL.md](./SKILL.md)의 한국어판이다. 에이전트는 SKILL.md를 읽는다.

fullrate는 터치, 마우스, 펜 입력과 캔버스 그리기를 기기의 화면 주사율 그대로 처리하는 모듈이다. Apple의 WebKit은 rAF와 렌더링 업데이트를 1초에 60번으로 묶는다. fullrate는 이 환경에서 투명한 스크롤 영역으로 입력을 1초에 최대 120번 읽고, 워커의 `OffscreenCanvas`로 그린다. 다른 브라우저에서는 포인터 이벤트와 rAF를 그대로 쓴다. 코드는 환경과 상관없이 하나다.

공개 API의 약속은 타입 선언(`node_modules/fullrate/dist/index.d.ts`)의 주석에 있고, 설정과 메서드는 이 문서의 [API 요약](#api-요약)에 모았다. 소개와 예제는 `node_modules/fullrate/README.md`에, 데모와 API 페이지는 https://uyeong.github.io/fullrate/ 에 있다.

## 언제 쓰는가

- 포인터를 따라 움직이는 UI가 iPhone에서 60FPS로 끊겨 보일 때 쓴다. 탭 바의 선택 표시, 슬라이더 손잡이, 카드 끌기, 그리기 캔버스가 해당한다.
- 네이티브 스크롤(scroll snap 시트, 서랍, 목록)은 끌기, 관성, 스냅을 브라우저가 처리하므로 그대로 둔다. 그 스크롤 위치에 맞춰 다른 것을 움직일 때만 `scrolls`로 위치를 읽는다.
- CSS 전환이나 Web Animations로 끝나는 움직임에는 쓰지 않는다. 컴포지터가 이미 화면 주사율로 돌리기 때문이다.

## 무엇으로 받고 무엇으로 그릴지 고른다

| 상황                                               | 입력      | 그리기                                       |
| -------------------------------------------------- | --------- | -------------------------------------------- |
| 포인터를 따라가는 표시(선택 표시, 손잡이, 카드)    | `groups`  | `view`(캔버스)                               |
| 네이티브 스크롤에 맞춰 움직이는 배경, 딤드, 머리글 | `scrolls` | `view`(캔버스)                               |
| 판정만 필요하고 그리는 것은 DOM이면 되는 UI        | `groups`  | 없음. `onFrame`에서 DOM을 고친다             |
| 선을 쌓아 가는 그림판, 게임                        | `groups`  | `view`. 상태와 움직임을 그리기 모듈이 갖는다 |

DOM을 고쳐 그리면 Apple의 WebKit에서는 60FPS에 머문다. 120FPS가 필요하면 움직이는 부분을 캔버스로 그린다. 글자, 버튼, 보조 기술용 정보는 DOM에 남긴다.

## 기본 형태

필요한 것은 모두 `new Fullrate(config)`에서 선언한다. 메서드는 나중에 더하거나 실행 중에 바꿀 때만 쓴다. 메서드에는 처음 선언할 때와 같은 형태의 값을 넘긴다. 예를 들어 `addGroup(name, groupConfig)`의 `groupConfig`는 `groups[name]`에 쓰는 값과 같다.

```ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: buttons.map((element, i) => ({ element, id: TABS[i] })),
      onFrame: ({ events, pointer }) => {
        for (const event of events) {
          if (event.kind === 'released') {
            select(event.tap ? event.id : nearest(event));
          }
        }
      },
    },
  },
  view: {
    canvas,
    load: async () => (await import('./tabs.draw')).view,
    worker: () =>
      new Worker(new URL('./tabs.worker.ts', import.meta.url), {
        type: 'module',
      }),
    data: { selected: 'home' },
  },
});
fullrate.post({ selected: 'search' }); // 앱 상태가 바뀔 때
fullrate.destroy(); // 화면을 떠날 때
```

- 그룹 하나는 포인터 하나를 받고, `pinch: true`를 주면 두 번째 포인터를 핀치로 받는다. 탭 바처럼 버튼마다 요소를 두는 UI도, 슬라이더처럼 요소 하나만 쓰는 UI도 그룹 하나로 만든다.
- `axis`는 `'x'`, `'y'`, `'both'`, `'either'` 가운데 고른다. `'either'`는 `tapSlop`을 처음 넘는 순간 더 많이 움직인 축으로 잠근다. 카드처럼 가로로 넘기면서 세로 스크롤도 살려야 할 때 쓴다.
- 요소의 `id`를 주지 않으면 넣은 순서(0부터)를 쓴다. 그리기 모듈의 `layout`은 이 값을 키로 쓰고, 이벤트의 `id`도 이 값이다.
- `driver`는 실행 중에 바꿀 수 없다. 바꾸려면 Fullrate를 없애고 새로 만든다.

## 이벤트 계약

fullrate는 누르는 동안 화면 주사율에 맞춰 `onFrame`을 호출하고, 손을 뗀 뒤에도 `idleMs`(기본 400ms) 동안 더 호출한다. 프레임은 `{ now, events, pointer, pinch }`다. `pinch`는 그룹에 `pinch: true`를 준 경우에만 값이 있다.

| 이벤트      | 뜻                                                       | 더 담는 값                               |
| ----------- | -------------------------------------------------------- | ---------------------------------------- |
| `pressed`   | 누름                                                     |                                          |
| `moved`     | 포인터 위치가 바뀔 때마다 발생. 한 프레임에 여러 개 가능 | `delta`: 직전 이벤트 뒤로 움직인 거리    |
| `released`  | 손을 뗌                                                  | `velocity`(초당 CSS 픽셀), `lock`, `tap` |
| `cancelled` | 브라우저나 다른 제스처가 입력을 가져감                   | `velocity`, `lock`                       |

- 모든 이벤트는 `id`, `point`(뷰포트 기준), `offset`(누른 뒤로 움직인 거리), `at`(performance.now 기준 시각), `rect`(누를 때 잰 요소 영역)를 제공한다. `pointer`도 `at`을 뺀 같은 값과 `velocity`, `lock`을 제공한다. 그래서 누를 때의 값을 따로 기억하지 않는다.
- `id`를 주지 않은 요소는 그룹에 넣은 순서(0부터)가 `id`다. `id`의 타입은 `string | number`이므로, 순서로 배열을 찾을 때는 `Number(event.id)`로 바꾼다. 이름으로 가리키고 싶으면 `{ element, id: 'home' }`처럼 문자열 `id`를 준다.
- `offset`은 두 드라이버가 같은 값을 낸다. 막힌 축의 값은 0이다.
- `tapSlop` 안의 작은 움직임에도 `moved`가 발생한다. 탭인지는 `released`의 `tap`으로 마지막에 안다. 그래서 끄는 동안 값을 바꾸는 UI는 `tap`이면 탭한 자리의 값으로 덮어쓴다. `axis: 'either'`에서만 축을 잠그기 전까지 `offset`이 0이다.
- `cancelled`가 오면 끄던 값을 확정하지 않고 누르기 전 값으로 되돌린다.
- 끌고 난 뒤에는 요소에 click이 발생하지 않고, 탭일 때에만 발생한다. 키보드로 발생한 click은 막지 않는다. 그래서 버튼의 click 처리기는 키보드 입력용으로 그대로 둘 수 있다. 탭을 click과 `released`의 `tap`에서 함께 처리하면 같은 탭을 두 번 처리하므로, 한쪽만 고르거나 같은 값이면 무시하게 만든다.

## 그리기 모듈

그리기 모듈은 Apple의 WebKit에서는 워커에서, 그 밖에서는 메인 스레드에서 돈다. 두 곳에서 같은 코드가 돌기 때문에 DOM, `window`, `document`를 쓰지 않는다.

```ts
// tabs.draw.ts
import { defineView } from 'fullrate';

interface TabsData {
  selected: string;
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const view = defineView<{ ctx: Context2D; x: number | null }, TabsData>({
  setup: ({ canvas, dpr }) => {
    const ctx = canvas.getContext('2d') as Context2D;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, x: null };
  },
  frame: (state, { now, frames, layout, data }) => {
    const target = data && layout.tabs?.[data.selected];
    if (!target) {
      return false; // 처음 몇 프레임에는 영역이 아직 없다
    }
    // ...frames.tabs.pointer를 따라가거나 target으로 스프링처럼 돌아간다
    const animating = false; // 돌아가는 중이면 true
    return animating; // true면 입력이 없어도 다음 프레임에 다시 호출한다
  },
  resize: (state, { canvas, dpr }) => {
    // 캔버스 픽셀 크기가 바뀌면 변환이 초기화되므로 다시 건다
  },
  destroy: (state) => {},
});

export { view };
export type { TabsData };
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';

import { view } from './tabs.draw';

serveView(view);
```

- `frames`는 그룹 이름을 키로 모든 그룹을 늘 담는다. 입력이 없는 프레임에는 `events`가 비고 `pointer`는 마지막 값이다.
- `layout[group][id]`는 그룹 요소의 영역이다. 요소 크기가 바뀌거나, 화면을 스크롤하거나, 누를 때 다시 잰다. 그래서 요소 위치를 직접 재어 `post()`하지 않는다.
- 그리기 모듈이 받는 위치(`point`, `rect`, `layout`)는 모두 캔버스 기준이다. 캔버스를 무대 전체에 겹쳐 두면 계산이 단순하다.
- 그리기 모듈은 만들자마자 한 번 그린다. `onFrame` 안에서 `post()`한 값은 같은 프레임의 그리기에 함께 들어간다.
- 시각은 `ViewFrame.now`를 쓴다. 워커의 `performance.now()`는 기준이 메인 스레드와 다르다.
- `post()`와 `view.data`는 그리기 모듈의 `Data` 타입으로 검사한다. 보낼 때 복제하므로 구조화 복제할 수 있는 값만 보낸다.
- 그리기 모듈에서 메인 스레드로 값을 보낼 때는 `setup`이 받은 `emit()`을 쓰고, 메인 스레드는 `view.onMessage`로 받는다. 메시지 타입을 `defineView`의 세 번째 타입 매개변수로 주면(예: `defineView<State, Data, { score: number }>`), `emit()`과 `onMessage`가 그 타입을 쓴다.
- `frame`이 false를 돌려주면 fullrate는 다음 입력, `post()`, 캔버스 크기 변화가 있을 때까지 `frame`을 호출하지 않는다. 그래서 다음 프레임의 `now - 이전 now`가 아주 클 수 있다. 스프링과 관성은 프레임 사이 시간을 1/30초 정도로 자르고, 멈출 때 이전 시각을 지운다.
- 포인터를 따라가는 중인지는 `frames[group].pointer`가 있는지로 안다. 있으면 `pointer.offset`으로 따라가고, 없으면 `data`의 값으로 스프링처럼 다가간다. 탭으로 값이 건너뛰어도 손을 뗀 뒤라 `pointer`가 없으므로, 따로 표시를 보내지 않아도 부드럽게 옮겨 간다.
- 매 프레임 캔버스를 지우는 그리기 모듈은 그릴 영역이 없어 일찍 끝날 때도 먼저 지운다.
- 워커의 캔버스는 문서의 웹 글꼴을 쓰지 못한다. 글자를 캔버스에 그리면 시스템 글꼴로 바뀌므로, 글자는 되도록 DOM에 둔다.
- `frames[group].events`에는 지난 그리기 뒤의 이벤트가 모두 들어 있고, `moved`도 빠짐없이 들어 있다. 그래서 끝 위치만이 아니라 지나온 경로에 따라 정해지는 값은 이벤트마다 `delta`를 더해 계산한다.
- 짧게 탭하면 `pressed`와 `released`가 한 프레임에 함께 올 수 있다. 그 프레임의 이벤트를 차례로 먼저 처리하고, `data`는 그다음에 반영한다. 순서를 바꾸면 `released`에서 `post()`한 값을 같은 프레임의 `pressed` 처리가 되돌린다.
- `scrolls[name]`에는 스크롤 영역마다 `position`, `velocity`, `max`가 들어 있고, 스크롤하지 않을 때도 지금 값이 있다. 시트 뒤 화면을 어둡게 하는 것처럼 네이티브 스크롤로 움직이는 효과에 쓴다.
- `post()`는 값을 통째로 바꾸므로, 그리기 모듈은 마지막 값만 받는다. 두 번 탭 확대 지점처럼 한 번만 보내는 명령에는 명령마다 늘어나는 번호를 함께 담고(예: `{ zoom: { at, seq } }`), 그리기 모듈은 번호가 바뀔 때 실행한다. 휠 확대처럼 잇따라 오는 값은 단계마다 보내지 않고 누적한 값을 보낸다.
- 그리기 모듈만 위치를 아는 대상(예: 이동과 확대를 적용한 지도의 마커)을 탭했는지 판정하려면, 탭한 위치를 번호와 함께 `post()`하고 그리기 모듈에서 판정한 뒤 결과를 `emit()`으로 돌려보낸다.
- `setView()`는 `Fullrate`를 만들 때 정한 `Data` 타입만 받는다. 그래서 실행 중에 바꿔 끼우는 그리기 모듈들은 같은 `Data` 타입을 쓴다. 새 캔버스는 `setView()`를 호출하기 전에 DOM에 넣어 크기를 잴 수 있게 하고, 이전 캔버스는 그다음에 뺀다.

## 역할을 나눈다

메인 스레드와 그리기 모듈이 같은 상태를 따로 계산하면 둘이 어긋난다. 상태 하나는 한쪽만 갖는다.

| 메인 스레드                                          | 그리기 모듈                          |
| ---------------------------------------------------- | ------------------------------------ |
| 무엇을 골랐는지 판정(손을 뗀 위치와 속도, 탭한 요소) | 포인터를 따라가는 위치, 스프링, 관성 |
| 고른 값과 `aria-*`, DOM 글자                         | 모양, 색, 그림자                     |
| 키보드 입력                                          | 끝을 넘을 때의 고무줄                |
| `post()`로 고른 값 보내기                            | `emit()`으로 움직임이 정한 값 알리기 |

- 포인터를 따라가는 값(슬라이더 값, 선택 표시 위치)은 그리기 모듈이 `pointer.offset`으로 계산해 그린다. 메인 스레드는 같은 식으로 `released`에서 값을 확정해 `post()`한다. 끄는 동안 매 프레임 `post()`하지 않는다. 보낼 때마다 복제하고, 워커로 메시지를 보내기 때문이다.
- 판정에 필요한 크기는 이벤트의 `rect`로 계산한다. `rect`는 누른 요소 하나의 영역이다. 여러 요소 가운데 가장 가까운 것을 골라야 하면, 요소 폭이 모두 같을 때는 `rect.width`로 칸 수를 계산한다. 폭이 서로 다르면 손을 뗄 때 각 요소의 `getBoundingClientRect()`를 잰다. 그리기 모듈과 같은 식을 써야 하면 그 식을 별도 파일(예: `tabs.rules.ts`)에 두고 두 쪽이 가져온다. 메인 스레드 파일이 그리기 모듈을 직접 가져오면, 따로 가져와야 할 그리기 모듈이 메인 번들에 들어간다.
- 두 쪽의 좌표 기준은 다르다. 메인 스레드는 `event.point`와 `event.rect`(뷰포트 기준)를, 그리기 모듈은 `pointer.point`와 `layout`(캔버스 기준)을 쓴다. 그래서 함께 쓰는 식은 영역과 위치를 같은 기준으로 받게 만든다. `offset`과 `delta`는 거리라서 기준과 상관없다.
- 움직임이 결과를 정하는 UI(휠 피커처럼 관성으로 멈춘 자리가 값이 되는 UI)는 움직임과 판정을 모두 그리기 모듈에 두고, 정해진 값만 `emit()`한다. 메인 스레드는 그 값으로 글자와 `aria-valuenow`만 바꾼다.

## API 요약

전체 타입은 `node_modules/fullrate/dist/index.d.ts`에 있다. 패키지가 내보내는 값은 `Fullrate`, `defineView`, `serveView` 셋이고, 나머지는 타입이다.

### 설정(`new Fullrate(config)`)

| 이름              | 기본값                                   | 뜻                                                                                            |
| ----------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `driver`          | `'auto'`                                 | `'scroll'`(Apple의 WebKit) 또는 `'pointer'`. 실행 중 변경 불가. 고른 값은 `fullrate.driver`   |
| `tapSlop`         | `10`                                     | 탭으로 보는 거리(CSS 픽셀). `axis: 'either'`의 축 잠금 거리                                   |
| `idleMs`          | `400`                                    | 손을 뗀 뒤 프레임을 더 보내는 시간(ms)                                                        |
| `displayHz`       | `120`                                    | 목표 주사율(`scroll` 드라이버의 읽기 간격)                                                    |
| `samplesPerFrame` | `2`                                      | 한 프레임에 읽는 횟수(`scroll` 드라이버)                                                      |
| `leadMs`          | `1`                                      | vsync보다 먼저 읽는 여유(ms, `scroll` 드라이버)                                               |
| `boost`           | `true`                                   | 누르는 동안 주사율을 120Hz로 유지하는 숨긴 스크롤(`scroll` 드라이버)                          |
| `history`         | `{ capacity: 32, velocityWindowMs: 80 }` | 속도 계산의 샘플 수와 시간 범위                                                               |
| `groups`          | `{}`                                     | 이름마다 `{ axis, pinch, elements, onFrame }`. `axis` 기본값 `'both'`, `pinch` 기본값 `false` |
| `scrolls`         | `{}`                                     | 이름마다 `{ element, onFrame }`                                                               |
| `view`            | 없음                                     | `{ canvas, load, worker?, onMessage?, data? }`                                                |

`elements`의 항목은 요소를 그대로 넣거나 `{ element, id?, axis? }`로 넣는다. `id`를 주지 않으면 넣은 순서(0부터)를 쓴다.

### 메서드

| 메서드                                                                | 하는 일                                                                                            |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `group(name)`                                                         | 그룹 찾기. 반환값으로 아래 그룹 메서드를 호출                                                      |
| `addGroup(name, groupConfig)`                                         | 그룹 더하기. `groupConfig`는 `groups[name]`과 같은 모양                                            |
| `removeGroup(name)`                                                   | 그룹 없애기                                                                                        |
| `scroll(name)`, `addScroll(name, scrollConfig)`, `removeScroll(name)` | 스크롤 영역 찾기, 더하기, 없애기                                                                   |
| `configure(settings)`                                                 | 설정 바꾸기. 판정 값은 다음 `pressed` 이벤트부터                                                   |
| `setView(viewConfig \| null)`                                         | 그리기 대상 정하기, 바꾸기, 끄기. 워커에서 그린 캔버스는 다시 쓸 수 없으므로 새 캔버스 요소를 넘김 |
| `post(data)`                                                          | 그리기 모듈에 앱 상태 보내기. 보낼 때 복제                                                         |
| `destroy()`                                                           | 모두 정리. 화면을 떠날 때 호출. 그 뒤 다른 메서드는 오류를 던짐                                    |
| 그룹의 `add(entry)`, `remove(element)`                                | 요소 더하기, 빼기. 누르는 중에 빼면 `cancelled`                                                    |
| 그룹의 `configure({ axis, pinch })`                                   | 축이나 핀치 바꾸기. 다음 `pressed` 이벤트부터                                                      |
| 그룹과 스크롤 영역의 `onFrame(listener)`                              | 리스너 더하기. 반환값인 함수를 호출하면 그만 받기                                                  |

### 오류

fullrate는 잘못된 요청을 조용히 무시하지 않고 오류를 던진다. `idleMS` 같은 오타처럼 알 수 없는 설정 키는 콘솔 경고를 남기고 무시한다. 그래야 다음 버전의 설정을 쓰는 코드도 계속 동작한다.

- `RangeError`: 설정 값이 범위를 벗어나거나 유한한 수가 아님(`'auto'`, `'scroll'`, `'pointer'`가 아닌 `driver`, `'x'`, `'y'`, `'both'`, `'either'`가 아닌 `axis`, 0 이하의 `displayHz`, `samplesPerFrame`, `idleMs`, `history.capacity`, `history.velocityWindowMs`, 음수 `tapSlop`, `leadMs`, 정수가 아닌 `samplesPerFrame`이나 `history.capacity`). 값이 `undefined`인 설정은 지정하지 않은 것으로 본다.
- `TypeError`: `configure()`에 `driver`를 넣음, boolean이 아닌 `boost`나 `pinch`, 배열이 아닌 `elements`, 자식을 그리지 않는 요소를 그룹에 넣음, 그룹 요소나 스크롤 영역, `view.canvas`에 요소가 아닌 값(`querySelector()`가 돌려준 `null` 등)을 넘김, `post()`, `view.data`, `emit()`에 구조화 복제할 수 없는 값(함수 등)을 넘김
- `Error`: 같은 이름의 그룹이나 스크롤 영역을 다시 더함, 같은 요소를 다시 넣음, 한 그룹 안의 두 요소에 같은 `id`를 줌, 없는 이름이나 요소를 찾거나 뺌, 그리기 대상 없이 `post()`를 호출함, 워커로 넘긴 캔버스를 다시 그리기 대상으로 정함, 없앤 `Fullrate`, 또는 뺀 그룹이나 스크롤 영역 핸들의 메서드를 호출함(`destroy()`는 다시 호출해도 됨)

예외는 `view.load`가 실패하거나 메인 스레드에서 `setup()`이 오류를 던질 때다. 비동기로 일어나므로, fullrate는 오류를 던지지 않고 어느 쪽이 실패했는지 콘솔에 남긴 뒤 그리지 않는다. 워커 안에서 그리기 모듈이 던진 오류도 `fullrate:`로 시작하는 메시지로 콘솔에 남긴다. 그리기 모듈의 `destroy()`가 오류를 던지면 콘솔에 남기고, 워커 종료까지 나머지 정리를 마친다.

## 사용처별 구현

### 버튼 묶음의 선택 표시(탭 바, 세그먼트, 모드 선택기)

- 버튼마다 요소를 넣은 그룹 하나를 만들고 `axis: 'x'`를 준다. 버튼은 DOM에 남겨 글자와 포커스, 키보드를 맡긴다.
- 탭이면 `released.id`의 버튼을 고른다. 끌었으면 선택 표시의 가운데에서 가장 가까운 버튼을 고른다. 이때 `velocity.x`에 작은 시간(0.06~0.08초)을 곱해 더하면 빠르게 밀 때 한 칸 더 간다.
- 그리기 모듈은 누를 때의 표시 위치에 `pointer.offset.x`를 더해 따라가고, 손을 떼면 고른 버튼의 `layout` 영역으로 스프링처럼 돌아간다.
- 끝을 넘으면 표시를 묶음 밖으로 내보내지 말고, 바깥 끝을 묶음 끝에 붙인 채 넘은 거리만큼 줄인다.
- 버튼 폭이 서로 다르면 칸 수로 나누지 말고, 버튼 사이에서 양옆 버튼의 폭을 섞는다.

### 값 조절(슬라이더, 다이얼, 스크러버, 색 선택기)

- 트랙이나 다이얼 요소 하나를 그룹에 넣는다. 값은 `offset`을 `rect` 크기로 나눠 계산하고, 누를 때의 값에서 시작한다.
- 트랙을 탭하면 그 자리로 값을 옮긴다. 손잡이가 순간이동하지 않게, 그리기 모듈이 차이를 남겨 두었다가 줄여 간다.
- 키보드 입력(방향키, Home, End, PageUp)은 DOM 요소에서 받아 같은 값 함수를 호출한다.
- 손잡이가 여럿이면(범위 슬라이더) 트랙 요소 하나를 그룹에 넣고, 누를 때 가장 가까운 손잡이를 고른다. 손잡이마다 요소를 넣으면 손잡이가 움직일 때마다 요소 영역이 바뀌고, 겹친 손잡이 가운데 무엇을 눌렀는지도 정하기 어렵다.
- 포커스와 `aria-*`를 맡는 DOM 손잡이는 트랙의 형제로 겹치고 `pointer-events: none`을 준다. 위치는 값이 정해질 때(손을 뗄 때, 키를 누를 때)만 고쳐 값 자리에 둔다. 그러면 키보드 포커스 표시를 DOM의 `outline`이 그린다.
- 트랙에서 포인터가 멀어질수록 세밀해지는 스크러버는 값이 지나온 경로에 따라 정해진다. `offset`을 `rect`로 나누지 않고, `moved` 이벤트마다 `delta.x`에 그때의 배율을 곱해 더한다.
- 회전 다이얼은 그룹에 `axis: 'both'`를 주고, 다이얼 가운데를 기준으로 `point`의 각도를 계산한다. `moved`마다 직전 위치는 `point - delta`이므로, 각도 차이를 더해 가면 한 바퀴를 넘어서도 계속 돌릴 수 있다.

### 넘기기(카드 스와이프, 캐러셀)

- 카드처럼 세로 스크롤과 함께 쓰는 UI는 `axis: 'either'`로 축을 잠근다.
- 손을 뗄 때 `offset`과 `velocity`로 넘길지 정한다. 기준 거리는 `rect.width`의 일부로 잡고, 이 식은 그리기 모듈과 같이 쓴다.

### 확대와 축소(이미지 크게 보기, 지도)

- 그룹에 `pinch: true`를 준다. 두 번째 포인터가 닿으면 프레임의 `pinch`가 `{ id, origin, center, scale }`이 된다. fullrate는 `pinch` 설정과 상관없이 그룹 요소에서 브라우저의 화면 확대를 막는다.
- 그리기 모듈은 `pinch.id`가 바뀌면 새 핀치로 보고, `origin` 자리의 그림 좌표와 그때의 배율을 기억한다. 그 뒤로는 배율에 `scale`을 곱하고, 기억한 그림 좌표가 `center` 아래에 오게 그린다.
- 핀치하는 동안에는 `pointer.offset`으로 끌지 않는다. 두 번째 포인터 때문에 첫 포인터의 거리가 튀기 때문이다. 핀치가 끝났는데 포인터가 남아 있으면, 지금 위치에서 `pointer.offset`을 뺀 값을 새 기준점으로 잡아 이어 끈다.
- 손을 떼면 배율을 허용 범위 안으로 되돌린다. 범위를 조금 넘게 키우거나 줄이게 두면 고무줄처럼 느껴진다.
- 누르는 동안 그룹의 어느 요소에든 두 번째 포인터가 닿으면, `pinch` 설정과 상관없이 탭으로 보지 않는다. 그래서 두 번 탭 확대와 겹치지 않는다.
- 120Hz 기법에서는 스크롤 위치로 두 포인터 사이 거리를 알 수 없어 터치 이벤트로 읽는다. 그래서 iOS에서는 핀치가 1초에 60번 갱신된다.
- 트랙패드의 핀치는 포인터 입력이 아니라 `ctrlKey`가 켜진 `wheel` 이벤트로 온다. 이 이벤트는 앱이 받아 막고, 배율을 누적한 값을 `post()`로 보낸다. `post()`는 마지막 값만 남기므로, 단계마다 보내면 한 프레임에 온 단계가 사라진다.

### 시트와 서랍

- 시트와 서랍의 끌기는 fullrate로 만들지 않는다. 화면을 덮은 스크롤 영역에 scroll snap을 걸고, 끌기, 관성, 스냅, 바운스를 브라우저에 맡긴다.
- 시트의 스크롤 영역이 화면을 덮으면, 스크롤 영역에는 `pointer-events: none`을, 시트 본문에는 `pointer-events: auto`를 준다. 그래야 시트 바깥을 누를 때 아래 화면이 입력을 받는다.
- 시트를 따라 뒤 화면이 물러나는 효과처럼 스크롤 위치에 맞춰 그려야 하는 것만 `scrolls`로 읽어 그린다. 스크롤 이벤트가 60Hz로 와도 위치는 그룹과 같은 시계로 읽는다.
- 끝까지 펼친 뒤 더 당기면 바운스가 내용을 밀어 올려 시트 아래가 빈다. 시트를 창 밖으로 여백만큼 더 늘리고 스크롤 영역도 같은 만큼 길게 만들면, 스크롤 거리는 그대로 두고 빈자리를 채울 수 있다.

### 그리기 캔버스와 게임

- 그림판에서는 그리기 모듈이 캔버스를 지우지 않고 선을 덧그린다. 한 프레임에 온 `moved`를 모두 이어 그려야 빠르게 그린 선이 끊기지 않는다.
- 게임처럼 상태가 그리기 모듈에 있는 UI는 점수 같은 값을 `emit()`으로 메인 스레드에 보내고, 메인 스레드는 DOM 글자만 바꾼다.
- 펜 색 같은 도구 막대는 그룹 요소의 형제로 둔다. 아래 함정을 본다.

## 함정

- **요소 안의 버튼이 눌리지 않는다.** 터치 기기에서 `scroll` 드라이버는 그룹 요소 안에 투명한 스크롤 영역을 가장 위에 겹친다. 요소 안의 자식은 입력을 받지 못하므로, 따로 눌러야 하는 버튼은 요소의 형제로 둔다. 이때 fullrate가 요소에 `isolation: isolate`를 함께 걸어 두므로, 겹친 영역이 형제를 덮지 않는다.
- **겹친 캔버스나 DOM이 입력을 가로챈다.** 그룹 요소 위에 겹친 캔버스와 DOM 요소는 포인터를 먼저 받는다. 그러면 입력이 fullrate를 거치지 않는다. 캔버스와 보조용 DOM에는 `pointer-events: none`을 준다.
- **자식을 그리지 않는 요소는 넣을 수 없다.** `canvas`, `img`, `input` 같은 요소는 그룹에 넣으면 오류가 난다. `div`로 감싸서 넣는다.
- **캔버스는 보조 기술에서 뺀다.** 캔버스에 `aria-hidden="true"`를 주고, 같은 정보를 DOM 요소의 `aria-*`로 알린다.
- **누르는 동안 hover가 남는다.** 포인터 캡처 때문에 누른 요소에 `:hover`가 남는다. 끄는 동안에는 hover 스타일을 적용하지 않는다.
- **`touch-action`은 fullrate에 맡긴다.** `pointer` 드라이버는 그룹 요소에 `axis`에 맞는 `touch-action`을 건다. `scroll` 드라이버는 터치 기기에서는 `touch-action`을 건드리지 않고 스크롤 영역으로 입력을 받고, 터치가 없는 기기에서는 `pointer` 드라이버처럼 `touch-action`을 건다. 그래서 그룹 요소에는 `touch-action`을 따로 걸지 않는다.
- **화면 갱신 횟수는 60에 머문다.** Apple의 WebKit에서 메인 스레드의 rAF는 1초에 60번이다. 120FPS인지는 그리기 모듈이 그린 횟수로 확인한다. 웹에는 화면에 실제로 나온 프레임을 알려 주는 API가 없다.
- **iOS 16.0~16.3에는 `transferControlToOffscreen()`이 없다.** 이때는 메인 스레드에서 그리고 60FPS에 머문다. 오류는 나지 않는다.
- **워커에서 그린 캔버스는 다시 쓸 수 없다.** Apple의 WebKit에서는 캔버스를 `OffscreenCanvas`로 워커에 넘기는데, 브라우저는 넘긴 캔버스의 크기를 바꾸거나 다시 넘기지 못하게 한다. 그리기 대상을 바꾸거나 `Fullrate`를 다시 만들 때는 새 캔버스 요소를 만든다. Apple의 WebKit에서만 일어나므로, 그리기 대상을 바꾸는 코드는 iPhone에서 확인한다.
- **패키지는 ESM 전용이다.** CommonJS 빌드가 없어 `require('fullrate')`는 실패한다. `import`로 가져오고, CommonJS로 도는 테스트 도구는 ESM을 쓰도록 설정한다.
- **타입 선언은 TypeScript 5.4 이상이 필요하다.** 타입 선언이 `NoInfer`를 쓰므로, 5.3 이하에서는 타입 검사가 실패한다.

## 모듈이 맡지 않는 것

- 물리: 스프링, 관성, 고무줄은 앱이 그리기 모듈에 쓴다. fullrate는 위치, 거리, 속도, 시각만 준다.
- 다중 터치: 그룹 하나는 포인터 하나와, `pinch`를 켜면 두 포인터의 핀치까지 받는다. 회전이나 세 손가락 이상의 제스처는 직접 처리한다.
- 키보드와 보조 기술: 포커스, 방향키, `aria-*`는 DOM 요소에 직접 만든다.
- 네이티브 스크롤의 끌기: 시트와 서랍은 scroll snap에 맡기고, fullrate는 위치를 읽기만 한다.

## 기기에서 확인한다

- 단위 테스트로는 주사율을 확인할 수 없다. ProMotion 화면의 iPhone과 고주사율 Android 기기에서 직접 확인한다.
- 개발 서버를 같은 네트워크에 열고(Vite는 `--host`), 휴대폰에서 그 주소를 연다.
- 확인할 것:
  - `onFrame`이 1초에 몇 번 호출되는지(120Hz 화면의 iPhone에서 120 가까이)
  - 그리기 모듈이 1초에 몇 번 그리는지(같은 기기에서 120 가까이)
  - 탭하면 요소에 click이 발생하고, 끌고 난 뒤에는 발생하지 않는지
  - 끄는 도중 세로 스크롤이나 뒤로 가기 제스처가 끼어들 때 `cancelled`가 오는지
- 비교하려면 `driver: 'pointer'`로 강제해 같은 화면을 표준 방식으로 띄운다. `driver`의 기본값은 `'auto'`다.
