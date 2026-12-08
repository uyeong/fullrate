# CLAUDE.md

프로젝트 소개는 [README.md](./README.md), 개발 명령어와 배포 순서는 [CONTRIBUTING.md](./CONTRIBUTING.md), 기기에서 확인할 것은 [TODO.md](./TODO.md)에 있다.

## 설계 원칙

- **단순하고 명료하게 쓴다.** 구조와 논리는 보편타당해야 한다. 지나치거나 어설픈 추상화, 섣부른 공통화보다 코드의 단순함을 고른다. 그렇다고 장황하게 쓰지 않는다.
- **파사드 하나, 드라이버 둘.** 사용자 코드는 `Fullrate`만 쓴다. 파사드는 만들 때 환경을 보고 드라이버 하나를 고른다.
  - `scroll`: 렌더링을 60FPS로 묶는 Apple의 WebKit용이다. 투명한 스크롤 오버레이로 입력을 1초에 최대 120번 읽고, 워커의 `OffscreenCanvas`로 그린다.
  - `pointer`: 그 밖의 브라우저용이다. 포인터 이벤트와 rAF를 쓰고, 메인 스레드에서 그린다.
- **의존 방향.** 판정 규칙은 DOM 없이 `src/core`에 두고, DOM과 타이머는 `src/drivers`에 둔다. 드라이버끼리는 서로 가져오지 않는다. 두 드라이버가 함께 쓰는 DOM 코드는 `src/drivers/shared`에 둔다.
- **공개 API.** 쓰는 데 필요한 것은 모두 `new Fullrate(config)` 하나로 선언할 수 있게 한다. 메서드는 같은 모양의 값을 받아 실행 중에 더하거나 바꿀 때만 쓴다. 판정에 쓰는 값(축, 슬롭)은 다음 누르기부터 적용한다. 바꿀 수 없는 값과 모호한 요청은 오류로 거부한다.
- **데모와 스킬은 공개 API만 쓴다.** 내부 모듈이 필요하다면 공개 API를 먼저 고친다.

## 글쓰기

- 저장소에 남는 한국어 글(문서, 주석, 커밋 메시지, PR)은 [writing 스킬](./.claude/skills/writing/SKILL.md)로 쓴다. 문체는 ~다 체다. 데모 화면 문구만 존댓말이다.
- 영어판과 한국어판이 짝인 문서는 같은 커밋에서 함께 고친다. 스킬(`skills/fullrate/SKILL.md`, `SKILL.ko.md`)과 변경 기록(`CHANGELOG.md`, `CHANGELOG.ko.md`)이 해당한다.
- 데모 화면 문구는 영어(기본)와 한국어로 쓴다. 문구는 `demo/src/locales/{en,ko}`의 JSON 키로 두고 `t()`로 가져온다. 워커의 그리기 모듈은 언어 설정을 읽지 못하므로, 캔버스에 그릴 글자는 메인 스레드가 `data`로 보낸다.

## 코드와 테스트

- 코드는 [코딩 컨벤션](./CONVENTIONS.md), 테스트는 [테스트 작성 규칙](./TESTING.md)을 따른다. lint가 잡지 못하는 규칙도 있으니 쓰기 전에 읽는다.
- 테스트는 대부분 `Fullrate` 파사드에서 사용처 시나리오로 쓰고, 두 드라이버로 모두 돌린다. 120Hz로 읽고 그리는지는 단위 테스트로 알 수 없으므로 기기에서 확인하고 TODO.md에 적는다.
- 빌드한 패키지의 검수는 [qa 스킬](./.claude/skills/qa/SKILL.md)로 한다.

## 브라우저 호환성

지원 범위는 [README.md](./README.md#지원-환경)에 있다. iOS는 16.0 이상이다. 빌드는 Web API를 폴리필로 채우지 않으므로, 새 Web API는 iOS Safari 16에서 동작하는지 확인하고 쓴다. 지원하지 않는 환경에서는 오류를 내지 않고 60FPS 방식으로 돌아간다. 예를 들어 `transferControlToOffscreen()`이 없는 iOS 16.0~16.3에서는 메인 스레드에서 그린다.

## 마무리 점검

커밋하기 전에 다음을 확인한다.

1. `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test:coverage`
2. 바뀐 코드가 이 문서의 원칙과 코딩 컨벤션, 테스트 작성 규칙에 맞는지. 주석은 코드가 말하지 못하는 것만 남았는지.
3. 새로 쓴 한국어 글이 writing 스킬의 검증 루틴을 통과하는지
