# fullrate

터치, 마우스, 펜 입력을 화면 주사율 그대로 읽고 그린다.

iOS Safari는 JavaScript로 움직이는 화면을 1초에 60번만 그린다. fullrate는 120Hz 화면에서도 포인터를 따라가는 UI를 화면 주사율 그대로 그릴 수 있도록 도와준다. 다른 브라우저에서는 표준 방식을 따라 호환성을 지킨다.

- **입력을 화면 주사율만큼**: 끄는 포인터의 위치와 속도를 화면이 바뀔 때마다 받는다. 탭인지 끌기인지도 fullrate가 구분해 준다.
- **그린 만큼 화면에 빠짐없이**: 캔버스에 그리면 120Hz 화면의 iPhone에서도 1초에 120번까지 화면이 바뀐다.
- **코드 하나로 어느 브라우저든**: 브라우저마다 코드를 나누지 않아도 된다. 어떤 방식을 사용할지는 fullrate가 환경에 따라 결정한다.

## 설치

```bash
npm i fullrate
```

pnpm(`pnpm add fullrate`)과 Yarn(`yarn add fullrate`)으로도 설치한다.

## 선언

끌 요소를 그룹에 등록해 선언하면, 누르는 동안 fullrate가 프레임마다 `onFrame`을 호출한다.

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

이벤트는 `pressed`, `moved`, `released`, `cancelled` 네 가지다. 모든 이벤트는 위치(`point`), 누른 뒤로 움직인 거리(`offset`), 시각(`at`), 누른 시점의 요소 영역(`rect`)을 제공한다. `released`는 속도(`velocity`)와 탭인지 여부(`tap`)도 제공한다. 끌고 난 뒤에는 요소에 `click`이 발생하지 않고, 탭일 때에만 발생한다. 그룹에 `pinch: true`를 주면 두 포인터의 핀치(가운데와 배율)도 프레임으로 제공한다.

## 그리기

DOM을 고쳐 그리면 iOS Safari에서는 여전히 60FPS다. 그래서 움직이는 부분은 캔버스에 그린다. fullrate는 같은 그리기 모듈을 Apple의 WebKit에서는 워커에서, 그 밖의 브라우저에서는 메인 스레드에서 실행한다.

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

`frame`이 `true`를 반환하면 fullrate는 손을 뗀 뒤에도 다음 프레임에 `frame`을 다시 호출한다. 그리기 모듈이 받는 위치는 모두 캔버스 기준이다.

## 스크롤 위치 읽기

scroll snap으로 만든 바텀 시트처럼 브라우저가 움직이는 스크롤은 그대로 두고, 그 위치만 읽을 수도 있다. 스크롤 이벤트가 1초에 60번 발생해도 fullrate는 위치를 1초에 120번 읽는다.

```ts
const fullrate = new Fullrate({
  scrolls: {
    sheet: { element: scroller, onFrame: ({ position, max }) => {} },
  },
});
```

## 설정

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

## 데모

데모는 [uyeong.github.io/fullrate](https://uyeong.github.io/fullrate/)에서 볼 수 있다. 로컬에서는 `pnpm demo`로 띄운다. 홈에서는 두 방식을 나란히 비교한다. 쇼케이스에서는 탭 바, 바텀 시트, 슬라이더, 그리기 캔버스 같은 예제 15개를 써 볼 수 있다. 사용법과 API 페이지도 데모에 있다. iPhone에서 열면 차이가 보인다. `main`에 데모와 관련된 변경이 들어오면 GitHub Actions가 데모를 다시 빌드해 배포한다.

## 에이전트와 함께 쓰기

패키지의 `skills/fullrate`에 코딩 에이전트용 스킬이 들어 있다. 이 스킬을 받은 에이전트는 사용처에 맞는 구현 방법과 함정을 참고해 코드를 쓴다.

스킬은 에이전트 스킬 설치 도구인 `skills` CLI로 프로젝트에 연결한다. 이 CLI는 Node.js 22.20 이상에서 동작한다.

```bash
npx skills sync
```

`skills sync`는 `node_modules`에 든 패키지의 스킬을 찾아, `.agents/skills`와 쓰고 있는 에이전트(Claude Code, Cursor, Codex 등)의 스킬 폴더에 링크로 연결한다. 링크는 `node_modules` 안의 스킬을 가리키므로, fullrate를 업데이트하면 스킬도 그 버전으로 바뀐다.

Yarn의 Plug'n'Play처럼 `node_modules`가 없는 환경에서는 `skills sync`가 스킬을 찾지 못한다. 이때는 `.yarnrc.yml`에 `nodeLinker: node-modules`를 두거나, 저장소의 `skills/fullrate` 폴더를 에이전트의 스킬 폴더(예: `.claude/skills/fullrate`)에 복사한다.

## 지원 환경

120Hz 기법은 iOS 16.4 이상부터, 표준 방식은 다음 환경을 지원한다.

| 환경     | 지원 범위     |
| -------- | ------------- |
| 데스크톱 | 최신 브라우저 |
| iOS      | 16.0 이상     |
| Android  | 9.0 이상      |

iOS 16.0~16.3에서는 입력만 120Hz로 읽고, `transferControlToOffscreen`이 없어 그리기는 메인 스레드에서 60FPS로 한다.

## 설계

사용자 코드는 `Fullrate` 하나만 쓴다. `Fullrate`는 만들 때 환경을 판별해 드라이버 하나를 고른다. Apple의 WebKit에서는 스크롤 영역으로 입력을 읽는 드라이버를, 그 밖의 브라우저에서는 포인터 이벤트를 쓰는 드라이버를 고른다. 두 드라이버는 같은 인터페이스를 구현하므로, 환경이 달라도 사용자 코드는 바뀌지 않는다. 하나의 진입점 뒤에서 구현을 갈아 끼우는 파사드(facade)와 전략(strategy) 패턴의 구조다.

탭 판정, 속도 계산, 읽기 시각 계산처럼 두 드라이버가 함께 쓰는 규칙은 DOM과 떼어 순수 함수로 둔다. 그래서 규칙은 브라우저 없이 테스트하고, 드라이버는 DOM과 타이머를 규칙에 잇는 일만 맡는다.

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

새 버전은 `npm version patch`(또는 `minor`, `major`)로 버전을 올린 뒤 `git push --follow-tags`로 태그와 함께 올린다. GitHub Actions가 태그를 보고 검사와 빌드를 돌린 뒤 npm에 배포한다.

Node 버전은 `.nvmrc`를 따른다. 작업 방식과 설계 원칙은 [CLAUDE.md](./CLAUDE.md)를, 남은 일은 [TODO.md](./TODO.md)를 참고한다.

## 고마운 분

fullrate는 Rida F'kih의 글 [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)에서 출발했다. 스크롤 영역으로 입력을 120Hz로 읽는 방법과 워커의 `OffscreenCanvas`로 120FPS로 그리는 방법을 모두 이 글에서 배웠다. 이 방법을 찾아 자세히 공개해 준 Rida에게 고마움을 전한다.

Rida의 다른 글은 [rida.dev](https://rida.dev/blog)에서 볼 수 있다. X에서는 [@ridafkih](https://x.com/ridafkih)로 새 글과 작업 소식을 전하니, 이 주제에 관심이 있다면 팔로우해 보기를 권한다.

## 참고 문서

- [Bypassing iOS Safari's 60 FPS Limit to Build Web Applications That Feel Native](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit): fullrate가 따르는 방법의 원문
- 원리를 단계별로 살펴보는 데모
  - [스크롤 위치를 120Hz로 읽는 원리](https://codepen.io/uyeong/full/XJRGRRv)
  - [canvas를 120FPS로 내보내는 원리](https://codepen.io/uyeong/full/PwmLRZy)
  - 탭 바 단계별 데모: [구조](https://codepen.io/uyeong/full/emWXMgz), [컨트롤러](https://codepen.io/uyeong/full/wBdOmdZ), [상태 기계](https://codepen.io/uyeong/full/WbjmzjV), [셰이더](https://codepen.io/uyeong/full/pvPYLwJ)
