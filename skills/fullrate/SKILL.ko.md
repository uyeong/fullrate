# fullrate

이 문서는 에이전트 스킬 [SKILL.md](./SKILL.md)의 한국어판이다. 에이전트는 SKILL.md를 읽는다.

## 제공하는 것

- **화면 주사율대로 받는 입력.** 그룹에 넣은 요소는 누르기, 움직이기, 떼기를 프레임마다 위치, 거리, 속도와 함께 알린다. Apple의 WebKit에서는 투명한 스크롤 오버레이로 입력을 1초에 최대 120번 읽고, 다른 브라우저에서는 포인터 이벤트를 쓴다.
- **화면 주사율대로 그리는 캔버스.** 직접 쓴 그리기 모듈이 캔버스에 그린다. Apple의 WebKit에서는 워커의 `OffscreenCanvas`에서, 다른 브라우저에서는 메인 스레드에서 돈다. 두 곳에서 같은 코드가 돈다.
- **화면 주사율대로 읽는 스크롤 위치.** 브라우저 스크롤 영역의 위치를 같은 시계로 읽는다. 그래서 다른 요소를 스크롤에 맞춰 움직일 수 있다.

코드는 브라우저와 상관없이 같다. Apple의 WebKit에서 DOM 갱신은 60FPS에 머물므로, 120FPS로 움직여야 하는 것은 캔버스에 그린다.

## 사용법

```ts
// main.ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: buttons.map((element, i) => ({ element, id: TABS[i] })),
      onFrame: ({ events }) => {
        for (const event of events) {
          if (event.kind === 'released' && event.tap) {
            fullrate.post({ selected: String(event.id) });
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
fullrate.destroy(); // 화면을 떠날 때
```

```ts
// tabs.draw.ts: 워커나 메인 스레드에서 돌므로 DOM을 쓰지 않는다
import { defineView } from 'fullrate';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const view = defineView<{ ctx: Context2D }, { selected: string }>({
  setup: ({ canvas, dpr }) => {
    const ctx = canvas.getContext('2d') as Context2D;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx };
  },
  frame: (state, { frames, layout, data }) => {
    const pointer = frames.tabs?.pointer; // 누르는 동안 있다
    const target = data && layout.tabs?.[data.selected];
    // 그린다. true를 돌려주면 입력이 없어도 다음 프레임에 다시 호출한다
    return false;
  },
});

export { view };
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';

import { view } from './tabs.draw';

serveView(view);
```

- 모든 것은 `new Fullrate(config)`에 선언한다. 메서드는 같은 모양의 값을 받아, 실행 중에 더하거나 바꿀 때 쓴다.
- 그룹은 한 번에 포인터 하나를 따라간다. 동시에 누르는 컨트롤은 그룹을 나눈다.
- `post()`는 앱 상태를 그리기 모듈에 보낸다. 그리기 모듈은 `setup`이 받은 `emit()`으로 값을 돌려보내고, 앱은 `view.onMessage`로 받는다.
- 그리기 모듈이 받는 위치는 모두 캔버스 기준이다. `layout[group][id]`는 fullrate가 잰 요소의 영역이다.

## API

전체 타입과 설명은 `node_modules/fullrate/dist/index.d.ts`에 있다.

| 설정      | 뜻                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------- |
| `groups`  | 이름마다 `{ axis, pinch, elements, onFrame }`. `axis`는 `'x'`, `'y'`, `'both'`(기본값), `'either'` |
| `scrolls` | 이름마다 `{ element, onFrame }`                                                                    |
| `view`    | `{ canvas, load, worker?, onMessage?, data? }`                                                     |
| `tapSlop` | 탭으로 보는 거리. 기본값 `10`                                                                      |
| `idleMs`  | 손을 뗀 뒤에도 프레임이 오는 시간. 기본값 `400`                                                    |
| `driver`  | `'auto'`(기본값), `'scroll'`, `'pointer'`. 만들 때 정함                                            |

| 메서드                                                                                            | 하는 일                                 |
| ------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `group(name)`, `addGroup(name, config)`, `removeGroup(name)`                                      | 그룹 찾기, 더하기, 빼기                 |
| `group(name).add(entry)`, `.remove(element)`, `.configure({ axis, pinch })`, `.onFrame(listener)` | 그룹 바꾸기                             |
| `scroll(name)`, `addScroll(name, config)`, `removeScroll(name)`                                   | 스크롤 영역 찾기, 더하기, 빼기          |
| `configure(settings)`, `setView(view \| null)`, `post(data)`, `destroy()`                         | 설정과 그리기 바꾸기, 상태 보내기, 정리 |

**프레임**(`onFrame`): `{ now, events, pointer, pinch }`

- `events`: `pressed`, `moved`(`delta` 포함), `released`(`velocity`, `tap` 포함), `cancelled`. 모두 `id`, `point`, `offset`(누른 뒤 움직인 거리), `at`, `rect`를 담는다.
- `pointer`: 누르고 있는 요소의 최신 `point`, `offset`, `velocity`. 누르지 않으면 `null`이다.
- `pinch`: `pinch: true`인 그룹에 두 포인터가 닿아 있을 때의 `{ id, origin, center, scale }`.

**그리기 모듈**(`defineView`): `setup(context) → state`, `frame(state, viewFrame) → boolean`, 그리고 선택 사항인 `resize`와 `destroy`. `context`는 `{ canvas, width, height, dpr, emit }`이고, `viewFrame`은 `{ now, frames, layout, scrolls, data }`다.

## 알아 둘 것

- 터치 기기에서는 fullrate가 그룹 요소마다 스크롤 오버레이를 덮으므로, 요소 안의 자식은 포인터 이벤트를 받지 못한다. 따로 눌러야 하는 버튼은 요소 안이 아니라 옆에 둔다. 그룹 요소 위에 겹친 캔버스에는 `pointer-events: none`을 준다.
- 워커로 넘긴 캔버스는 다시 쓸 수 없다. `setView()`나 새 `Fullrate`에는 새 캔버스 요소를 넘긴다.
- 오류는 무엇이 잘못됐는지 알려 준다. 잘못된 설정은 오류를 던진다. 리스너나 그리기 모듈이 던진 오류는 `fullrate:`로 시작하는 메시지로 콘솔에 남기고, fullrate는 계속 동작한다.

## 예제

데모(https://uyeong.github.io/fullrate/)는 예제마다 소스 코드를 함께 보여 준다. 만들려는 것과 가장 가까운 예제를 연다.

- 버튼과 선택: `#/showcase/tab-bar`, `#/showcase/segmented`, `#/showcase/toggle`
- 값 조절: `#/showcase/slider`, `#/showcase/range-slider`, `#/showcase/notch-dial`, `#/showcase/scrubber`, `#/showcase/color-picker`, `#/showcase/wheel-picker`
- 넘기기와 확대: `#/showcase/card-swipe`, `#/showcase/carousel`, `#/showcase/image-viewer`
- 스크롤 연동과 그리기: `#/showcase/bottom-sheet`, `#/showcase/drawing-canvas`, `#/showcase/game`

사용법 페이지(`#/usage`)와 API 페이지(`#/api`)에 같은 내용이 더 자세히 있다.
