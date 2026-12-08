# TODO

작업 순서와 진행 상황을 적는다. 끝난 항목은 체크하고, 계획이 바뀌면 이 문서를 먼저 고친다.

## 작업 원칙

- 한국어 글은 모두 [writing 스킬](./.claude/skills/writing/SKILL.md)의 절차를 밟아 쓴다. 코드 주석, 데모 페이지 문구, 스킬 문서도 포함한다.
- 테스트는 [테스트 작성 규칙](./TESTING.md)을 따른다. 테스트가 곧 명세이므로 명세 커버리지는 100%, 코드 커버리지는 70%가 목표다. 실패를 확인한 뒤 통과시킨다.
- 단계마다 [마무리 점검](./CLAUDE.md#마무리-점검)을 거친다.

## 역할 분담

| 담당                    | 범위                                                                    | 이유                                                       |
| ----------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| 현재 에이전트           | 공통 규칙, 파사드, `ScrollDriver`, 워커 그리기, 통합, 데모 페이지, 스킬 | 블로그 번역과 데모 구현에서 쌓은 맥락과 경험이 필요한 부분 |
| 서브에이전트(`pointer`) | `PointerDriver`, 메인 스레드 그리기                                     | 표준 API만으로 동작하는 독립 구현                          |

서브에이전트는 `src/drivers/pointer`와 그 테스트만 고친다. `src/core`나 인터페이스를 바꿔야 하면 직접 고치지 않고 현재 에이전트에게 알린다. 두 드라이버가 같은 규칙을 따로 구현하지 않게 하기 위해서다.

## 0. 준비

- [x] artifactory 토큰 갱신(사용자)
- [x] devDependencies 추가와 설치: typescript, vite, vitest, jsdom, @vitest/coverage-v8, eslint 관련 패키지, prettier, husky, lint-staged
- [x] `pnpm test`에서 `Fullrate.test.ts`가 `Fullrate`가 없다는 이유로 실패하는지 확인
- [x] 설치 후 첫 커밋(요청이 있을 때)

## 1. 인터페이스 확정과 공통 규칙 (현재 에이전트)

- [x] [API 설계 원칙](./CLAUDE.md#api-설계-원칙)에 맞춘 공개 API 개편과 명세 테스트
  - 초기 설정에 `groups`(그룹별 `axis`, `elements`, `onFrame`) 와 `view` 추가
  - 메서드: `addGroup`, `removeGroup`, `group(name)`, `configure`, `setView`, `post`, `destroy`
  - 그룹 메서드: `add`, `remove`, `configure`, `onFrame`. `attach`와 `detach`는 `add`와 `remove`로 바꿈
  - 적용 시점과 거부: 판정 값은 다음 누르기부터, `configure({ driver })`와 같은 이름의 `addGroup`은 오류
- [x] 그리기 API 인터페이스와 사용처 관점의 테스트
  - 정한 모양: 설정의 `view`(`canvas`, `load`, `worker`), `setView()`, `post()`, 그리기 모듈의 `defineView({ setup, frame })`, 워커 파일의 `serveView()`
  - `frame`이 true를 돌려주면 손을 뗀 뒤에도 그리기 루프 유지
  - WebKit은 워커의 `OffscreenCanvas`, 그 밖은 메인 스레드 rAF로 같은 모듈 실행
- [x] 캔버스 크기가 바뀔 때 대응(ResizeObserver와 그리기 모듈의 크기 변경 알림)
- [x] `src/core` 공통 규칙. 검증은 파사드 테스트로 하고, 공개 API로 닿지 않는 규칙만 직접 테스트
  - 샘플 기록과 속도: `history.capacity`, `history.velocityWindowMs`
  - 제스처 판정: 축 제한, `either` 잠금, `tapSlop` 탭 판정
  - 프레임 큐: 이벤트 쌓기, `at <= now`, `idleMs` 뒤 멈춤, `Fullrate`당 시계 하나(rAF 주입)
- [x] `Fullrate` 파사드: 설정 검증, 드라이버 선택, 그룹 생성과 정리

## 2. 드라이버 구현 (병렬)

### 2-1. `PointerDriver` (서브에이전트)

- [x] 포인터 이벤트, `setPointerCapture`, `getCoalescedEvents()`(없으면 이벤트 위치 하나)
- [x] `axis`에 맞는 `touch-action` 설정
- [x] 끈 뒤 click 차단, 탭이면 click 통과
- [x] `pointercancel`과 포인터 캡처 해제를 `cancelled`로 연결
- [x] 메인 스레드 rAF 그리기
- [ ] 기기 확인: 끈 뒤 click을 막는 300ms가 Android Chrome에서 충분한지, `event.timeStamp`를 쓰지 않아 생기는 시각 오차가 문제없는지
- [x] `Fullrate.test.ts` 전체 통과. 드라이버만의 동작(`touch-action`, `getCoalescedEvents()` 없는 환경)은 파사드 테스트의 갈래로 추가

### 2-2. `ScrollDriver` (현재 에이전트)

- [x] 투명 스크롤 영역 오버레이(`aria-hidden`, `tabindex="-1"`)와 다시 가운데 맞추기
- [x] vsync에 맞춘 읽기 루프: rAF 타임스탬프, `MessageChannel`과 `setTimeout`, `leadMs`, `samplesPerFrame`
- [x] 빈 rAF 루프와 화면 주사율 유지용 숨긴 스크롤러(`boost`)
- [x] 기기 픽셀 비율에 맞춘 스크롤 영역 확대로 소수 단위 읽기
- [x] 터치 슬롭과 끝단 바운스 보정: offset을 `PointerDriver`와 같은 값으로 맞춤
- [x] 탭이면 원래 요소에 click 전달
- [x] 명세 테스트: 소수 단위 offset, 터치 슬롭과 끝단 바운스 보정, README 설정표의 `displayHz`, `samplesPerFrame`, `leadMs`, `boost`
- [x] macOS Safari의 마우스와 트랙패드 입력: 터치가 없는 기기는 오버레이 없이 요소에서 포인터 입력을 받음. 터치 화면 기기의 마우스와 펜은 오버레이에서 받음. 포인터 입력은 `src/drivers/shared`로 옮겨 함께 씀
- [x] 워커 `OffscreenCanvas` 그리기, Safari 16.4 미만은 메인 스레드로 대체
- [x] `scroll` 드라이버 명세 테스트: 가짜 스크롤로 파사드에서 검증(`ScrollDriver.test.ts`). 읽기 시각 계산은 `src/core/vsync.test.ts`로 직접 테스트
- [x] 파사드 테스트(`Fullrate.test.ts`)를 `scroll` 드라이버로도 실행(3. 통합)
- [ ] ProMotion 화면의 iPhone에서 읽기 횟수와 그리기 횟수 확인
- [ ] 기기 확인: macOS Safari에서 마우스 입력과 120Hz 프레임, iPad 트랙패드 입력

## 3. 통합 (현재 에이전트)

- [x] 두 드라이버 대조: 같은 입력에 같은 이벤트를 내는지 확인
- [x] 두 드라이버에 겹친 코드를 `src/core`로 이동(DOM 코드인 포인터 입력은 `src/drivers/shared`로)
- [x] `Fullrate.test.ts`를 두 드라이버에 모두 실행(가능한 범위)
- [x] 명세 커버리지 100% 확인: `Driver.ts`, `view/spec.ts`, `config.ts`, `Fullrate.ts` 주석과 README 설정표의 약속마다 테스트가 있는지 대조. 빠진 약속 하나(`data`는 마지막으로 post한 값)를 더함
- [x] 코드 커버리지 70% 확인
- [x] README 구조 설명과 사용법 갱신

## 4. 데모 페이지 (현재 에이전트)

- [x] 페이지 틀: Vite와 TypeScript(프레임워크 없음)로 `demo`에 만듦. 여러 단계로 나눈 왼쪽 메뉴, 메뉴 하나에 예제 하나
- [x] 홈: 모듈을 한눈에 보여 주는 소개와 60FPS, 120FPS 비교
- [x] 사용법: 설치, 그룹과 컨트롤러, 이벤트 계약, 설정, 그리기 API
- [x] 쇼케이스: 조사한 사용처마다 예제 하나(14개, 메뉴는 아래 세 단계)
  - 끌기 UI: 탭 바, 바텀 시트, 카드 스와이프, 캐러셀, 이미지 전체 보기
  - 값 조절: 슬라이더, 노치 다이얼, 휠 피커, 스크러버, 색 선택기, 세그먼트, 토글 스위치, 범위 슬라이더(스킬 검증에서 만듦)
  - 그리기: 드로잉 캔버스, 게임
- [x] 화면마다 현재 드라이버와 읽기, 그리기 횟수 표시
- [ ] 개발 서버를 같은 네트워크에 열어 iPhone과 고주사율 Android 기기에서 확인

## 4-1. 쇼케이스 피드백 반영

쇼케이스 13개를 맡은 서브에이전트의 보고를 모아, 우선순위 높음 항목을 반영했다.

- [x] 버그: 그리기 전에 같은 그룹 프레임이 여러 번 오면 이벤트를 이어 붙임, 처음 한 번 그림, `post()` 값 복제, 자식을 그리지 않는 요소 거부, 키보드 click을 막지 않음, 오버레이가 형제 요소를 덮지 않게 함
- [x] 그리기 모듈이 받는 위치를 캔버스 기준으로, `ViewFrame.layout`으로 그룹 요소의 영역 제공
- [x] 그리기 모듈에서 메인 스레드로: `context.emit()`과 `view.onMessage`
- [x] 입력 없는 프레임에도 모든 그룹을 담고 `pointer`는 마지막 값
- [x] 쇼케이스를 새 API로 정리: 요소 위치를 재어 `post()`하던 코드를 `layout`으로, BroadcastChannel과 닫힌 꼴 스프링 우회를 `emit()`으로. 그룹 요소가 아닌 색 선택기의 견본만 계속 잰다
- [x] 중간: 모든 이벤트와 `pointer`에 `rect`, `view.data`(초기값) 선언, `ViewSpec.destroy`
- [x] 낮음: `moved`의 `delta`, `post()`와 `view.data`의 타입 연결, 쇼케이스가 무대 클래스를 정하는 `Showcase.stage`
  - 그룹 이름의 타입 연결은 하지 않는다. `addGroup()`으로 실행 중에 이름을 더하는 사용법과 부딪치기 때문이다.
  - 역할 분담 패턴(메인 스레드는 판정과 보조 기술, 그리기 모듈은 움직임과 모양)은 5. 스킬 문서에 쓴다.
- [ ] 기기 확인: 쇼케이스 13개를 iPhone(scroll 드라이버, 워커)과 Android에서 확인

## 5. 에이전트용 스킬 (현재 에이전트)

- [x] `skills/fullrate/SKILL.md`: 이 모듈로 비슷한 기능을 구현할 에이전트를 위한 스킬
  - 언제 쓰는지: 60FPS로 묶인 WebKit에서 손가락을 따라 움직이는 UI
  - 기본 형태: 그룹, 컨트롤러, `onFrame`, 이벤트 계약
  - 사용처별 구현 방법: 쇼케이스 예제와 연결
  - 모듈이 맡지 않는 것: 물리, 다중 터치, 키보드와 보조 기술
  - 기기 확인 방법
- [x] 스킬 안의 링크는 패키지에 든 파일만 가리킴(설치한 쪽에는 `demo`와 `src`가 없음)
- [x] 스킬 검증: 스킬만 준 서브에이전트에게 쇼케이스에 없는 예제 하나를 구현하게 하고 결과 확인. 범위 슬라이더를 만들었고, 막힌 곳 13가지(손잡이 여럿, 겹친 요소의 입력 가로채기, 역할 분담과 값 조절 절의 어긋남, 프레임 사이 시간 등)를 스킬에 반영했다. 만든 예제는 값 조절의 쇼케이스로 둔다

## 열린 질문

한 번에 하나씩 사용자에게 묻고, 답을 받으면 해당 단계에 반영한다.

- [x] 데모 페이지의 기술 구성: Vite와 TypeScript, 프레임워크 없음. 쇼케이스 코드가 곧 공개 API 사용 예시가 되게 함
- [x] 데모 페이지 배포 위치: 일단 로컬만. 개발 서버를 같은 네트워크에 열어 기기에서 확인하고, 배포는 저장소 원격을 정한 뒤 정함
- [x] 스킬 배포 방식: npm 패키지에 포함. 설치한 버전과 스킬 내용이 맞고, `node_modules/fullrate/skills`에서 복사함
- [x] 쇼케이스 목록 확정: 4. 데모 페이지에 적은 14개 그대로. 메뉴는 끌기 UI, 값 조절, 그리기 세 단계
