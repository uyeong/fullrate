# 코딩 컨벤션

코드를 쓸 때 지킬 규칙과 그 이유를 적는다. lint가 잡을 수 있는 규칙은 lint에 맡기고, 나머지는 쓰는 사람이 직접 지킨다.

## export는 파일 하단에 모은다

선언에는 `export`를 붙이지 않고, 파일 맨 아래에서 한 번에 내보낸다. 그러면 파일이 무엇을 내보내는지 한눈에 보이고, 코드 중간에 흩어진 export 때문에 읽는 흐름이 끊기지 않는다.

```ts
function resolveConfig(config: FullrateConfig = {}): ResolvedConfig {
  // ...
}

export { resolveConfig };
```

- default export 대신 named export를 쓴다. 가져오는 파일마다 이름이 달라지지 않고, 이름을 바꾸거나 찾기도 쉽다.
- lint 규칙 `import/exports-last`, `import/group-exports`, `import/no-default-export`로 검사한다.
- 타입은 `export type { ... }`으로 따로 모은다.
- 예외: 도구가 default export를 요구하는 설정 파일(`*.config.*`)에만 default export를 쓴다.

## import type은 분리해서 맨 아래 그룹에 둔다

타입으로만 쓰는 import는 `import type` 문으로 따로 쓴다. `import { type X }` 같은 인라인 표기는 쓰지 않는다. import는 다음 그룹 순서로 둔다. 그룹 사이는 한 줄 띄우고, 그룹 안은 알파벳순으로 정렬한다.

1. Node 내장 모듈
2. 외부 패키지
3. 상대 경로
4. `import type`

경로 별칭(`~/`)은 쓰지 않는다. 라이브러리의 타입 선언(`.d.ts`)에 별칭이 그대로 남아, 가져다 쓰는 쪽에서 경로를 찾지 못하기 때문이다.

```ts
import { chooseDriver } from '../core/environment';

import type { ResolvedConfig } from '../config/config';
```

다음 lint 규칙으로 검사한다. 모두 `eslint --fix`가 고친다.

- `@typescript-eslint/consistent-type-imports`
- `import/consistent-type-specifier-style`
- `import/order`

## 블록문은 한 줄이어도 중괄호를 쓴다

`if`, `for`, `while` 같은 블록문은 본문이 한 줄이어도 중괄호로 감싼다.

```ts
if (preferred !== 'auto') {
  return preferred;
}
```

한 줄을 축약하기 시작하면 두 줄짜리도 축약하고 싶어져 기준이 흐려진다. lint 규칙 `curly: ['error', 'all']`로 검사한다.

## 함수 본문 안에는 빈 줄을 넣지 않는다

함수와 메서드 블록 안의 로직은 빈 줄 없이 이어 쓴다.

```ts
function readEnvironment(scope: object = globalThis): EnvironmentFacts {
  const hasGestureEvent = 'GestureEvent' in scope;
  return { hasGestureEvent };
}
```

빈 줄은 의미 단위를 나눈다. 그런데 어디서 나눌지는 사람마다 다르고, 한 사람도 늘 같은 기준으로 나누기 어렵다. 이 규칙을 잡는 lint 규칙은 없으니 쓰는 사람이 직접 지킨다. 모듈 최상위의 선언 사이나 import 그룹 사이의 빈 줄은 그대로 둔다. 다만 이어지는 변수 선언 사이는 다음 규칙을 따른다.

## 이어지는 변수 선언 사이에는 빈 줄을 넣지 않는다

`const`, `let`, `var` 선언이 이어지면 모듈 최상위에서도 그 사이에 빈 줄을 넣지 않는다. 선언 사이에 주석을 둘 때도 주석 앞에 빈 줄을 넣지 않는다.

```ts
const SLOT_MS = 1000 / 120 / 2;
// iOS는 performance.now()를 1ms 단위로 반올림하므로, 측정값 대신 주사율로 간격을 정한다.
const MIN_GAP_MS = SLOT_MS / 2;
const IDLE_MS = 400;

function nextReadAt(now: number, vsync: number): number {
  // ...
}
```

변수 선언 사이의 빈 줄도 어디서 나눌지가 사람마다 다르다. 그래서 함수 본문과 같은 이유로 넣지 않는다. 변수와 함수, 타입 같은 다른 선언 사이의 빈 줄은 그대로 둔다. lint 규칙 `padding-line-between-statements`로 검사하고, `eslint --fix`가 고친다.

## 주석에는 코드가 말하지 못하는 것만 쓴다

주석에는 코드만 봐서는 알 수 없는 것만 쓴다. 왜 이렇게 했는지, 어떤 제약이나 외부 사정이 있는지, 나중에 바꿀 임시 결정인지가 여기에 해당한다. 코드가 무엇을 하는지 되풀이하는 주석은 쓰지 않는다. 코드만 고치고 주석을 그대로 두면 주석이 틀린 설명으로 남기 때문이다.

```ts
// Apple의 WebKit은 렌더링 업데이트를 60FPS로 묶는다. GestureEvent는 이 WebKit에만 있어, 이 값으로 WebKit을 가린다.
```

- 쓰는 것: 이유, 제약, 외부 시스템의 동작, 임시 결정(관련 이슈 번호를 함께 적는다)
- 쓰지 않는 것: 함수 이름과 코드로 알 수 있는 동작 설명
- 한국어 주석은 [writing 스킬](./.claude/skills/writing/SKILL.md)로 쓴다.
- 공개 API의 타입, 필드, 메서드에 다는 설명은 JSDoc(`/** */`)으로 쓴다. 하나로 합친 타입 선언(`dist/index.d.ts`)에는 JSDoc만 남고, 쓰는 쪽 편집기도 JSDoc을 툴팁으로 보여 준다. 함수 본문 안이나 비공개 코드의 주석은 `//`로 쓴다.
- 공개 API의 JSDoc과 사용자에게 보이는 오류 메시지는 영어로 쓴다. 영어 사용자도 편집기 툴팁과 콘솔에서 읽어야 하기 때문이다. 비공개 코드의 `//` 주석은 한국어로 쓴다.

이 규칙을 잡는 lint 규칙은 없으니 쓰는 사람이 직접 지킨다.
