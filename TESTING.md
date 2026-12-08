# 테스트 작성 규칙

테스트를 쓸 때 지킬 규칙과 그 이유를 적는다. 테스트의 목표는 사용자가 기대하는 동작이 깨졌을 때 알려 주는 것이다. 이 목표에 보탬이 되지 않는 테스트는 유지 비용만 늘리므로 쓰지 않는다.

## 테스트가 곧 명세다

명세 문서(`SPEC.md` 등)는 따로 쓰지 않는다. 모듈이 무엇을 약속하는지는 테스트 코드가 설명한다. 문서와 테스트를 따로 두면 둘 중 하나가 낡기 때문이다. 테스트는 실행되므로 낡으면 실패로 드러난다.

- **명세 커버리지는 100%다.** 공개 API의 약속마다 그 약속을 보여 주는 테스트가 있어야 한다. 여기서 약속은 `Driver.ts`의 인터페이스 주석, 데모 API 페이지(`demo/src/pages/api.ts`)의 설정표와 기본값, 사용처의 요구다.
- **약속을 바꾸면 테스트부터 바꾼다.** 약속을 새로 만들거나 고칠 때는 테스트를 함께 고친다. 테스트로 보여 줄 수 없는 약속은 주석과 문서에서도 지운다.
- **테스트만 읽어도 사용법을 알 수 있게 쓴다.** `describe`는 사용처를, `it`은 약속 한 문장을 쓴다. 테스트 본문은 사용자 코드가 모듈을 쓰는 방식 그대로 쓴다.
- **선언과 메서드를 모두 보여 준다.** [API 설계 원칙](./CLAUDE.md#api-설계-원칙)에 따라 같은 일을 초기 설정과 메서드로 모두 할 수 있다. 설정 항목마다 선언으로 쓰는 테스트를 두고, 메서드로 추가하거나 바꾸는 경우는 실행 중 변경의 약속(적용 시점, 거부)을 보여 주는 테스트로 둔다.
- **기본값도 동작으로 보여 준다.** 기본값 객체를 비교하지 않는다. 기본 `tapSlop`이면 9px은 탭이고 11px은 탭이 아니라는 식으로, 기본값이 만드는 동작을 확인한다.
- **기기에서만 보이는 약속은 예외다.** 120Hz로 읽고 그리는지처럼 단위 테스트가 닿지 않는 약속은 데모와 기기 확인으로 보여 주고, 그 사실을 [TODO.md](./TODO.md)에 적는다.

명세 커버리지와 코드 커버리지는 다르다. 명세 커버리지는 약속을 빠짐없이 테스트했는지 보고, 코드 커버리지(목표 70%)는 코드가 실행됐는지 본다.

## 공개 API에서 사용처 시나리오로 테스트한다

테스트는 대부분 `Fullrate` 파사드에서 시작한다. 탭 바, 바텀 시트, 카드 스와이프처럼 실제 사용처를 `describe`로 두고, 사용자 코드가 쓰는 방식 그대로 컨트롤러를 붙이고 입력을 보낸다. 그리고 `onFrame`이 받은 값을 확인한다.

같은 자리에서 갈래를 넓혀 의미를 높인다.

- 사용처마다 다른 설정: `axis`, `tapSlop`, `idleMs`
- 경계: 슬롭 바로 안과 밖, 요소 크기를 넘는 끌기, 멈췄다 떼기
- 실패 경로: 잘못된 설정, `pointercancel`, 떼어 낸 컨트롤러, 없앤 그룹
- 환경: `GestureEvent`가 있는 환경과 없는 환경

높은 층의 테스트 하나는 설정, 규칙, 드라이버를 함께 지난다. 그래서 내부 구조를 바꿔도 깨지지 않고, 동작이 바뀌면 깨진다. Kent C. Dodds도 테스트가 소프트웨어를 쓰는 방식과 닮을수록 확신을 더 준다고 말한다.

## 아래 층은 복잡한 규칙만 직접 테스트한다

`src/core`의 함수를 직접 테스트하는 경우는 두 가지뿐이다.

- 공개 API로는 닿지 않는 규칙이다. 예를 들어 jsdom에는 실제 스크롤이 없어서, `scroll` 드라이버의 터치 슬롭과 끝단 바운스 보정은 파사드에서 검증할 수 없다.
- 분기가 많아 파사드에서 모든 경우를 만들기 어려운 알고리즘이다. vsync에 맞춘 읽기 시각 계산(`leadMs`, `samplesPerFrame`, `performance.now`의 1ms 반올림)이 여기에 해당한다.

설정 병합, 환경 판별, 값을 옮기기만 하는 코드는 직접 테스트하지 않는다. 이런 코드는 파사드 테스트가 지나가면서 함께 검증한다.

## 가치 없는 테스트는 쓰지 않는다

다음 테스트는 동작이 깨져도 알려 주지 못하거나, 다른 테스트가 이미 알려 주는 내용을 되풀이한다.

- 기본값 객체를 그대로 비교하는 테스트
- 타입 검사기가 이미 보장하는 내용을 확인하는 테스트
- 다시 내보내기만 하는 진입점, 타입만 선언한 파일의 테스트
- 브라우저나 라이브러리의 동작을 확인하는 테스트
- 새 경계나 실패 경로를 더하지 않고 같은 동작을 다시 확인하는 테스트
- `toBeDefined()`, `toBeTruthy()`처럼 틀린 값도 통과시키는 약한 단언

## 기댓값은 약속에서 가져온다

기댓값은 인터페이스 주석, 데모 API 페이지, 사용처의 요구에서 정한다. 구현을 읽고 기댓값을 정하지 않는다. 구현이 틀렸다면 테스트도 같이 틀리기 때문이다. 같은 이유로 구현과 같은 공식을 테스트 안에서 다시 계산하지 않는다.

손으로 계산한 기댓값에는 근거를 주석으로 남긴다.

```ts
// 48ms 동안 30px을 움직였으므로 초당 약 625px이다.
expect(released?.velocity.x).toBeGreaterThan(500);
```

## 구현이 아니라 동작을 검증한다

검증하는 것은 사용자 코드가 볼 수 있는 결과다. 이벤트의 종류와 값, `pointer`, 프레임이 오는지, click이 가는지가 여기에 해당한다. 내부 함수를 호출했는지, 어떤 순서로 호출했는지, 내부 상태가 어떤지는 검증하지 않는다. 이런 테스트는 동작이 같아도 구조를 바꿀 때마다 깨진다. 리팩터링에 테스트가 깨지면 구현보다 테스트를 먼저 의심한다.

## 가짜는 경계에만 둔다

가짜로 바꾸는 것은 테스트 밖에서 오는 값뿐이다.

- 시계: `vi.useFakeTimers`로 타이머, rAF, `performance`를 바꾼다.
- jsdom이 주지 않는 값: `getBoundingClientRect` 같은 레이아웃 값
- 환경 전역: `vi.stubGlobal('GestureEvent', ...)`

이 프로젝트의 모듈은 `vi.mock`으로 바꾸지 않는다. 바꾼 모듈은 테스트가 검증하지 않으므로, 그 모듈이 깨져도 테스트는 통과한다.

## 테스트 하나는 동작 하나를 말한다

테스트 이름은 사용처의 말로 무엇이 일어나는지 쓴다. 단언이 여러 개여도 한 동작을 설명하면 테스트 하나로 둔다. 값만 바꾸어 같은 동작을 확인할 때는 `it.each`로 묶는다.

## 본문만 읽어도 이해되게 쓴다

테스트 본문에는 이해에 필요한 것을 모두 두고, 관계없는 것은 두지 않는다. 헬퍼는 입력을 보내고 결과를 모으는 일만 맡는다. 확인하는 값과 단언은 본문에 둔다. 중복을 조금 남기더라도 본문이 읽히는 쪽을 고른다.

## 실패를 확인한 뒤 통과시킨다

테스트와 구현 가운데 어느 쪽을 먼저 써도 된다. 다만 테스트마다 실패하는 것을 한 번 보고 나서 통과시킨다. 구현을 먼저 썼다면 구현의 일부를 일부러 망가뜨린다. 부호를 바꾸거나 경계 조건을 뒤집거나 줄 하나를 지워 보고, 테스트가 실패하는지 확인한다. 망가뜨려도 통과하는 테스트는 아무것도 검증하지 않으므로 고치거나 지운다.

## 커버리지는 결과로 본다

커버리지 목표는 70%다. 커버리지는 코드가 실행됐는지만 재고, 결과를 검증했는지는 재지 않는다. 그래서 70%에 못 미쳐도 아래 층 테스트로 숫자를 채우지 않는다. 먼저 덮이지 않은 코드가 정말 필요한지 확인하고, 필요 없으면 지운다. 필요하면 그 코드를 지나는 사용처 시나리오를 파사드 테스트에 더한다.

## 결과가 매번 같게 만든다

실제 시간, 무작위 값, 테스트 사이에 공유하는 상태를 쓰지 않는다. 테스트가 만든 요소와 바꾼 전역은 `afterEach`에서 되돌린다.

## 참고 자료

- Kent C. Dodds, [Write tests. Not too many. Mostly integration.](https://kentcdodds.com/blog/write-tests), [The Testing Trophy and Testing Classifications](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications)
- Vladimir Khorikov, Unit Testing: Principles, Practices, and Patterns, [7장: 코드의 네 가지 유형](https://livebook.manning.com/book/unit-testing/chapter-7)
- Google Testing Blog, [Test Behavior, Not Implementation](https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html), [Change-Detector Tests Considered Harmful](https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html), [Prefer Testing Public APIs Over Implementation-Detail Classes](https://testing.googleblog.com/2015/01/testing-on-toilet-prefer-testing-public.html), [Tests Too DRY? Make Them DAMP!](https://testing.googleblog.com/2019/12/testing-on-toilet-tests-too-dry-make.html)
- Martin Fowler, [Unit Test](https://martinfowler.com/bliki/UnitTest.html)
- Thoughtworks Technology Radar, [Mutation testing](https://www.thoughtworks.com/en-ca/radar/techniques/mutation-testing)
- Jordy van Vorselen, [Mutation testing for AI-written unit tests](https://jordyvanvorselen.substack.com/p/kill-slop-tests)
- [AI-Generated Unit Tests: Coverage Is Not Test Quality](https://topdevz.com/blog/test-coverage-is-not-test-quality-auditing-ai-generated-tests/)
