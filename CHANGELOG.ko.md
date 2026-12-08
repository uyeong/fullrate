# 변경 기록

영어판은 [CHANGELOG.md](./CHANGELOG.md)를 참고한다.

이 프로젝트의 버전은 [유의적 버전](https://semver.org/lang/ko/)을 따른다. 1.0.0 전에는 가운데 자리가 올라갈 때(0.1.0에서 0.2.0으로) 공개 API가 바뀔 수 있다.

## 0.1.3 - 2026-12-08

### 수정

- 그룹과 요소의 `axis`에 `'x'`, `'y'`, `'both'`, `'either'`가 아닌 값을 주면 `RangeError`를 던진다. 전에는 오류 없이 입력이 막혔다.
- `view.load`가 실패하면 무엇이 실패했는지 콘솔에 오류로 남긴다.
- 설정 값 오류 메시지에서 문자열 값을 따옴표로 감싸 숫자와 구별한다(예: `'120'`).

### 문서

- 그룹의 `configure()`가 `pinch`도 바꾼다고 적는다.
- 설명이 없던 공개 타입과 필드(`Lock`, `Point`, `Controller`, `DriverKind`, `ViewContext.dpr` 등)에 설명을 더한다.
- 패키지가 ESM 전용이라고 README와 스킬에 적는다.
- 스킬의 `isolation: isolate` 설명을 터치 기기의 경우로 좁히고, 예제의 2D 컨텍스트 타입을 바로잡는다.
- README에 `skills-lock.json` 설명을 더하고, 개발과 배포 안내는 CONTRIBUTING.md로 옮긴다.
- 변경 기록을 영어(`CHANGELOG.md`)와 한국어(`CHANGELOG.ko.md`)로 함께 둔다.

## 0.1.2 - 2026-12-08

### 변경

- 오류 메시지와 타입 선언의 설명(JSDoc)을 영어로 바꾼다. 설명이 없던 `Fullrate`의 메서드와 설정 필드에도 설명을 더한다.
- 패키지 설명(`description`)을 영어로 바꾼다.
- 에이전트 스킬 `SKILL.md`를 영어로 옮기고, 한국어판 `SKILL.ko.md`를 함께 넣는다.

### 문서

- README와 스킬에 TypeScript 5.4 이상이 필요하다고 적는다.
- 스킬에 `event.id`를 다루는 방법과, 여러 요소 가운데 가장 가까운 요소를 고르는 방법을 더한다.
- README 예제에 빠진 `import`와 변수 정의를 채우고, 저장소 문서 링크를 GitHub 주소로 바꾼다.

## 0.1.1 - 2026-12-08

### 문서

- README의 설치 절에 `npx skills sync`로 스킬을 코딩 에이전트에 연결하는 방법을 더한다.

## 0.1.0 - 2026-12-08

첫 공개 버전이다.

### 추가

- 그룹과 이벤트: 끌 요소를 그룹에 등록하면 누르는 동안 fullrate가 화면 주사율에 맞춰 `onFrame`을 호출한다. 이벤트는 `pressed`, `moved`, `released`, `cancelled`이고, 위치, 움직인 거리, 속도, 탭인지 여부, 누른 시점의 요소 영역을 제공한다.
- 두 가지 입력 방식: Apple의 WebKit에서는 스크롤 영역으로 입력을 읽는다. iOS 16.4 이상에서는 1초에 최대 120번 읽는다. 그 밖의 브라우저에서는 포인터 이벤트를 쓴다. `driver` 설정으로 한쪽을 고를 수 있다.
- 핀치: 그룹에 `pinch: true`를 주면 두 포인터의 가운데와 배율을 `Frame.pinch`로 제공한다.
- 그리기 모듈: `view` 설정과 `defineView`, `serveView`로 캔버스를 그린다. Apple의 WebKit에서는 워커의 `OffscreenCanvas`에서 그리고, 그 밖의 브라우저와 iOS 16.0부터 16.3까지는 메인 스레드에서 그린다. 어느 쪽이든 그리기 코드는 같다.
- 스크롤 위치 읽기: `scrolls` 설정으로 브라우저가 움직이는 스크롤의 위치를 읽는다.
- 에이전트 스킬: 패키지에 `skills/fullrate/SKILL.md`를 함께 넣는다. `npx skills sync`로 스킬을 코딩 에이전트에 연결한다.
