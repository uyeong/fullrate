# fullrate

[English](#en) | [한국어](#ko)

<a id="en"></a>

Read and draw touch, mouse, and pen input at the full refresh rate of the display.

iOS Safari renders JavaScript-driven motion only 60 times a second. fullrate helps you draw UI that follows the pointer at the full refresh rate, even on 120Hz displays. In other browsers, it follows the standard approach to stay compatible.

- **Input at the full refresh rate**: Get the position and velocity of a dragging pointer every time the screen updates. fullrate also tells taps apart from drags.
- **Every frame you draw reaches the screen**: Draw to a canvas, and the screen updates up to 120 times a second, even on an iPhone with a 120Hz display.
- **One codebase for every browser**: No need to split your code by browser. fullrate picks the approach that fits the environment.

### Install

```bash
npm i fullrate
```

You can also install it with pnpm (`pnpm add fullrate`) or Yarn (`yarn add fullrate`).

To link the bundled skill to your coding agent, run `npx skills sync` after installing. See [Use with agents](#use-with-agents).

### Declare

Register the elements to drag in a group, and fullrate calls `onFrame` every frame while the pointer is down.

```ts
import { Fullrate } from 'fullrate';

const tabButtons = [...document.querySelectorAll<HTMLElement>('.tab')];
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

// When leaving the screen
fullrate.destroy();
```

There are four events: `pressed`, `moved`, `released`, and `cancelled`. Every event provides the position (`point`), the distance moved since the press (`offset`), the time (`at`), and the element's rect at the time of the press (`rect`). `released` also provides the velocity (`velocity`) and whether it was a tap (`tap`). After a drag, the element doesn't receive a `click`; it fires only on a tap. Set `pinch: true` on a group, and each frame also provides the pinch of two pointers (center and scale).

### Draw

Updating the DOM still runs at 60FPS in iOS Safari, so draw the moving parts to a canvas. fullrate runs the same drawing module in a worker on Apple's WebKit and on the main thread in other browsers.

```ts
// main.ts
import { Fullrate } from 'fullrate';

const tabButtons = [...document.querySelectorAll<HTMLElement>('.tab')];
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
    // Follow frames.tabs.pointer, or ease back to layout.tabs[data.selected]
    const animating = false; // true while still easing back
    return animating; // true calls frame again on the next frame
  },
});
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';
import { view } from './tabs.draw';

serveView(view);
```

If `frame` returns `true`, fullrate calls `frame` again on the next frame, even after the pointer is released. All positions the drawing module receives are relative to the canvas.

### Read scroll position

You can also leave the scrolling to the browser, as in a bottom sheet built with scroll snap, and read only its position. Even when scroll events fire 60 times a second, fullrate reads the position 120 times a second.

```ts
const fullrate = new Fullrate({
  scrolls: {
    sheet: { element: scroller, onFrame: ({ position, max }) => {} },
  },
});
```

### Configuration

These are the settings you change most often. For all settings and methods, see the [API page](https://uyeong.github.io/fullrate/#/api), in the demo.

| Name      | Default  | Description                                                |
| --------- | -------- | ---------------------------------------------------------- |
| `driver`  | `'auto'` | Set to `'pointer'` to use the standard approach on iOS too |
| `tapSlop` | `10`     | Maximum distance that still counts as a tap (CSS pixels)   |
| `idleMs`  | `400`    | How long `onFrame` keeps being called after release (ms)   |

You can add or change things with methods after the declaration. The arguments take the same types as the config.

```ts
fullrate.addGroup('sheet', { axis: 'y', elements: [sheetEl], onFrame });
fullrate.group('tabs').configure({ axis: 'both' });
fullrate.configure({ tapSlop: 20 });
```

### Demo

The demo is at [uyeong.github.io/fullrate](https://uyeong.github.io/fullrate/), in English and Korean. Run it locally with `pnpm demo`. The home page compares the two approaches side by side. The showcase has 15 examples to try, such as a tab bar, a bottom sheet, a slider, and a drawing canvas. The demo also has usage and API pages. Open it on an iPhone to see the difference. When a demo-related change lands on `main`, GitHub Actions rebuilds and deploys the demo.

### Use with agents

The package ships a skill for coding agents in `skills/fullrate`. Agents read `SKILL.md`, written in English; a Korean version is in [SKILL.ko.md](./skills/fullrate/SKILL.ko.md). With this skill, an agent writes code by referring to implementation approaches and pitfalls for each use case.

Link the skill to your project with the `skills` CLI, an installer for agent skills. The CLI requires Node.js 22.20 or later.

```bash
npx skills sync
```

`skills sync` finds the skills of packages in `node_modules` and links them into `.agents/skills` and the skill folders of the agents you use (Claude Code, Cursor, Codex, and others). The links point to the skill inside `node_modules`, so when you update fullrate, the skill moves to that version too.

In environments without `node_modules`, such as Yarn Plug'n'Play, `skills sync` can't find the skill. In that case, set `nodeLinker: node-modules` in `.yarnrc.yml`, or copy the `skills/fullrate` folder of the repository into your agent's skill folder (for example, `.claude/skills/fullrate`).

### Support

The 120Hz technique requires iOS 16.4 or later. The standard approach supports the following environments.

| Environment | Support         |
| ----------- | --------------- |
| Desktop     | Latest browsers |
| iOS         | 16.0 or later   |
| Android     | 9.0 or later    |

On iOS 16.0 to 16.3, only input is read at 120Hz. These versions lack `transferControlToOffscreen`, so drawing runs on the main thread at 60FPS.

The type declarations require TypeScript 5.4 or later.

### Design

Your code uses only `Fullrate`. When created, `Fullrate` detects the environment and picks one driver. On Apple's WebKit, it picks the driver that reads input through a scroll area; in other browsers, the driver that uses pointer events. Both drivers implement the same interface, so your code stays the same across environments. This is the facade and strategy pattern: one entry point with swappable implementations behind it.

Rules shared by both drivers, such as tap detection, velocity calculation, and read timing, live apart from the DOM as pure functions. So the rules are tested without a browser, and the drivers only connect the DOM and timers to the rules.

### Development

```bash
pnpm install
pnpm test           # unit tests
pnpm test:coverage  # with coverage
pnpm lint
pnpm typecheck
pnpm build          # builds the bundle and type declarations into dist
pnpm demo           # demo dev server
```

Before releasing a new version, record the changes in [CHANGELOG.md](./CHANGELOG.md). Then bump the version with `npm version patch` (or `minor`, `major`) and push it with its tag using `git push --follow-tags`. GitHub Actions picks up the tag, runs the checks and the build, and publishes to npm.

The Node version follows `.nvmrc`. For the workflow and design principles, see [CLAUDE.md](https://github.com/uyeong/fullrate/blob/main/CLAUDE.md); for remaining work, see [TODO.md](https://github.com/uyeong/fullrate/blob/main/TODO.md). These documents are in Korean.

### Thanks

fullrate started from Rida F'kih's post [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit). Both techniques, reading input at 120Hz through a scroll area and drawing at 120FPS with `OffscreenCanvas` in a worker, came from this post. Thanks to Rida for finding these techniques and sharing them in such detail.

You can find more of Rida's writing at [rida.dev](https://rida.dev/blog). Rida shares new posts and work on X as [@ridafkih](https://x.com/ridafkih). If this topic interests you, give Rida a follow.

### References

- [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit): the original post behind fullrate's technique
- Step-by-step demos of the principles
  - [Reading scroll position at 120Hz](https://codepen.io/uyeong/full/XJRGRRv)
  - [Drawing a canvas at 120FPS](https://codepen.io/uyeong/full/PwmLRZy)
  - Tab bar step by step: [Structure](https://codepen.io/uyeong/full/emWXMgz), [Controller](https://codepen.io/uyeong/full/wBdOmdZ), [State machine](https://codepen.io/uyeong/full/WbjmzjV), [Shader](https://codepen.io/uyeong/full/pvPYLwJ)

<a id="ko"></a>

## fullrate

터치, 마우스, 펜 입력을 화면 주사율 그대로 읽고 그린다.

iOS Safari는 JavaScript로 움직이는 화면을 1초에 60번만 그린다. fullrate는 120Hz 화면에서도 포인터를 따라가는 UI를 화면 주사율 그대로 그릴 수 있도록 도와준다. 다른 브라우저에서는 표준 방식을 따라 호환성을 지킨다.

- **입력을 화면 주사율만큼**: 끄는 포인터의 위치와 속도를 화면이 바뀔 때마다 받는다. 탭인지 끌기인지도 fullrate가 구분해 준다.
- **그린 만큼 화면에 빠짐없이**: 캔버스에 그리면 120Hz 화면의 iPhone에서도 1초에 120번까지 화면이 바뀐다.
- **코드 하나로 어느 브라우저든**: 브라우저마다 코드를 나누지 않아도 된다. 어떤 방식을 사용할지는 fullrate가 환경에 따라 결정한다.

### 설치

```bash
npm i fullrate
```

pnpm(`pnpm add fullrate`)과 Yarn(`yarn add fullrate`)으로도 설치한다.

코딩 에이전트에 fullrate 스킬을 연결하려면, 설치한 뒤 `npx skills sync`를 실행한다. 자세한 내용은 [에이전트와 함께 쓰기](#에이전트와-함께-쓰기)를 참고한다.

### 선언

끌 요소를 그룹에 등록해 선언하면, 누르는 동안 fullrate가 프레임마다 `onFrame`을 호출한다.

```ts
import { Fullrate } from 'fullrate';

const tabButtons = [...document.querySelectorAll<HTMLElement>('.tab')];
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

이벤트는 `pressed`, `moved`, `released`, `cancelled` 네 가지다. 모든 이벤트는 위치(`point`), 누른 뒤로 움직인 거리(`offset`), 시각(`at`), 누른 시점의 요소 영역(`rect`)을 제공한다. `released`는 속도(`velocity`)와 탭인지 여부(`tap`)도 제공한다. 끌고 난 뒤에는 요소에 `click`이 발생하지 않고, 탭일 때에만 발생한다. 그룹에 `pinch: true`를 주면 두 포인터의 핀치(가운데와 배율)도 프레임으로 제공한다.

### 그리기

DOM을 고쳐 그리면 iOS Safari에서는 여전히 60FPS다. 그래서 움직이는 부분은 캔버스에 그린다. fullrate는 같은 그리기 모듈을 Apple의 WebKit에서는 워커에서, 그 밖의 브라우저에서는 메인 스레드에서 실행한다.

```ts
// main.ts
import { Fullrate } from 'fullrate';

const tabButtons = [...document.querySelectorAll<HTMLElement>('.tab')];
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
    const animating = false; // 돌아가는 중이면 true
    return animating; // true면 다음 프레임에 다시 호출한다
  },
});
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';
import { view } from './tabs.draw';

serveView(view);
```

`frame`이 `true`를 반환하면 fullrate는 손을 뗀 뒤에도 다음 프레임에 `frame`을 다시 호출한다. 그리기 모듈이 받는 위치는 모두 캔버스 기준이다.

### 스크롤 위치 읽기

scroll snap으로 만든 바텀 시트처럼 브라우저가 움직이는 스크롤은 그대로 두고, 그 위치만 읽을 수도 있다. 스크롤 이벤트가 1초에 60번 발생해도 fullrate는 위치를 1초에 120번 읽는다.

```ts
const fullrate = new Fullrate({
  scrolls: {
    sheet: { element: scroller, onFrame: ({ position, max }) => {} },
  },
});
```

### 설정

자주 바꾸는 설정은 다음과 같다. 모든 설정과 메서드는 데모의 [API 페이지](https://uyeong.github.io/fullrate/#/api)를 참고한다.

| 이름      | 기본값   | 설명                                              |
| --------- | -------- | ------------------------------------------------- |
| `driver`  | `'auto'` | `'pointer'`로 지정하면 iOS에서도 표준 방식 사용   |
| `tapSlop` | `10`     | 탭으로 판정하는 최대 이동 거리(CSS 픽셀)          |
| `idleMs`  | `400`    | 손을 뗀 뒤에도 `onFrame`을 계속 호출하는 시간(ms) |

선언한 뒤에도 메서드로 추가하거나 바꿀 수 있다. 인자 타입은 설정 시의 타입과 같다.

```ts
fullrate.addGroup('sheet', { axis: 'y', elements: [sheetEl], onFrame });
fullrate.group('tabs').configure({ axis: 'both' });
fullrate.configure({ tapSlop: 20 });
```

### 데모

데모는 [uyeong.github.io/fullrate](https://uyeong.github.io/fullrate/)에서 볼 수 있다. 로컬에서는 `pnpm demo`로 띄운다. 홈에서는 두 방식을 나란히 비교한다. 쇼케이스에서는 탭 바, 바텀 시트, 슬라이더, 그리기 캔버스 같은 예제 15개를 써 볼 수 있다. 사용법과 API 페이지도 데모에 있다. iPhone에서 열면 차이가 보인다. `main`에 데모와 관련된 변경이 들어오면 GitHub Actions가 데모를 다시 빌드해 배포한다.

### 에이전트와 함께 쓰기

패키지의 `skills/fullrate`에 코딩 에이전트용 스킬이 들어 있다. `SKILL.md`는 에이전트가 읽는 영어판이다. 한국어판은 같은 폴더의 [SKILL.ko.md](./skills/fullrate/SKILL.ko.md)를 참고한다. 이 스킬을 받은 에이전트는 사용처에 맞는 구현 방법과 함정을 참고해 코드를 쓴다.

스킬은 에이전트 스킬 설치 도구인 `skills` CLI로 프로젝트에 연결한다. 이 CLI는 Node.js 22.20 이상에서 동작한다.

```bash
npx skills sync
```

`skills sync`는 `node_modules`에 든 패키지의 스킬을 찾아, `.agents/skills`와 쓰고 있는 에이전트(Claude Code, Cursor, Codex 등)의 스킬 폴더에 링크로 연결한다. 링크는 `node_modules` 안의 스킬을 가리키므로, fullrate를 업데이트하면 스킬도 그 버전으로 바뀐다.

Yarn의 Plug'n'Play처럼 `node_modules`가 없는 환경에서는 `skills sync`가 스킬을 찾지 못한다. 이때는 `.yarnrc.yml`에 `nodeLinker: node-modules`를 두거나, 저장소의 `skills/fullrate` 폴더를 에이전트의 스킬 폴더(예: `.claude/skills/fullrate`)에 복사한다.

### 지원 환경

120Hz 기법은 iOS 16.4 이상부터, 표준 방식은 다음 환경을 지원한다.

| 환경     | 지원 범위     |
| -------- | ------------- |
| 데스크톱 | 최신 브라우저 |
| iOS      | 16.0 이상     |
| Android  | 9.0 이상      |

iOS 16.0~16.3에서는 입력만 120Hz로 읽고, `transferControlToOffscreen`이 없어 그리기는 메인 스레드에서 60FPS로 한다.

타입 선언은 TypeScript 5.4 이상에서 동작한다.

### 설계

사용자 코드는 `Fullrate` 하나만 쓴다. `Fullrate`는 만들 때 환경을 판별해 드라이버 하나를 고른다. Apple의 WebKit에서는 스크롤 영역으로 입력을 읽는 드라이버를, 그 밖의 브라우저에서는 포인터 이벤트를 쓰는 드라이버를 고른다. 두 드라이버는 같은 인터페이스를 구현하므로, 환경이 달라도 사용자 코드는 바뀌지 않는다. 하나의 진입점 뒤에서 구현을 갈아 끼우는 파사드(facade)와 전략(strategy) 패턴의 구조다.

탭 판정, 속도 계산, 읽기 시각 계산처럼 두 드라이버가 함께 쓰는 규칙은 DOM과 떼어 순수 함수로 둔다. 그래서 규칙은 브라우저 없이 테스트하고, 드라이버는 DOM과 타이머를 규칙에 잇는 일만 맡는다.

### 개발

```bash
pnpm install
pnpm test           # 단위 테스트
pnpm test:coverage  # 커버리지 포함
pnpm lint
pnpm typecheck
pnpm build          # dist에 번들과 타입 선언을 만든다
pnpm demo           # 데모 개발 서버
```

새 버전을 내기 전에 [CHANGELOG.md](./CHANGELOG.md)에 바뀐 점을 적는다. 그다음 `npm version patch`(또는 `minor`, `major`)로 버전을 올리고, `git push --follow-tags`로 태그와 함께 올린다. GitHub Actions가 태그를 보고 검사와 빌드를 돌린 뒤 npm에 배포한다.

Node 버전은 `.nvmrc`를 따른다. 작업 방식과 설계 원칙은 [CLAUDE.md](https://github.com/uyeong/fullrate/blob/main/CLAUDE.md)를, 남은 일은 [TODO.md](https://github.com/uyeong/fullrate/blob/main/TODO.md)를 참고한다.

### 고마운 분

fullrate는 Rida F'kih의 글 [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)에서 출발했다. 스크롤 영역으로 입력을 120Hz로 읽는 방법과 워커의 `OffscreenCanvas`로 120FPS로 그리는 방법을 모두 이 글에서 배웠다. 이 방법을 찾아 자세히 공개해 준 Rida에게 고마움을 전한다.

Rida의 다른 글은 [rida.dev](https://rida.dev/blog)에서 볼 수 있다. X에서는 [@ridafkih](https://x.com/ridafkih)로 새 글과 작업 소식을 전하니, 이 주제에 관심이 있다면 팔로우해 보기를 권한다.

### 참고 문서

- [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit): fullrate가 따르는 방법의 원문
- 원리를 단계별로 살펴보는 데모
  - [스크롤 위치를 120Hz로 읽는 원리](https://codepen.io/uyeong/full/XJRGRRv)
  - [canvas를 120FPS로 내보내는 원리](https://codepen.io/uyeong/full/PwmLRZy)
  - 탭 바 단계별 데모: [구조](https://codepen.io/uyeong/full/emWXMgz), [컨트롤러](https://codepen.io/uyeong/full/wBdOmdZ), [상태 기계](https://codepen.io/uyeong/full/WbjmzjV), [셰이더](https://codepen.io/uyeong/full/pvPYLwJ)
