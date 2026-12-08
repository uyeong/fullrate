# 기여 안내

fullrate를 개발하고 새 버전을 내는 방법을 적는다. 작업 방식과 설계 원칙은 [CLAUDE.md](./CLAUDE.md)를, 남은 일은 [TODO.md](./TODO.md)를 참고한다.

## 개발

Node 버전은 `.nvmrc`를 따른다.

```bash
pnpm install
pnpm test           # 단위 테스트
pnpm test:coverage  # 커버리지 포함
pnpm lint
pnpm typecheck
pnpm build          # dist에 번들과 타입 선언을 만든다
pnpm demo           # 데모 개발 서버
```

데모 개발 서버는 같은 네트워크에도 열린다. 그래서 같은 와이파이에 연결한 휴대폰에서 데모를 열어 기기에서 확인할 수 있다. `main`에 데모와 관련된 변경이 들어오면 GitHub Actions가 데모를 다시 빌드해 GitHub Pages에 배포한다.

## PR

`main`에는 PR로만 기여할 수 있다. PR을 올리면 GitHub Actions가 형식, lint, 타입, 테스트, 빌드를 검사한다.

## 새 버전 내기

1. 바뀐 점을 [CHANGELOG.md](./CHANGELOG.md)(영어)와 [CHANGELOG.ko.md](./CHANGELOG.ko.md)(한국어)에 적고 커밋한다.
2. `npm version patch -m "%s 버전을 낸다"`로 버전을 올린다. `patch` 대신 `minor`나 `major`를 쓸 수 있다. 이 명령이 버전 커밋과 태그를 만든다.
3. `git push --follow-tags`로 커밋과 태그를 함께 올린다.
4. GitHub Actions가 태그를 보고 검사와 빌드를 돌린 뒤 npm에 배포한다. 배포는 npm의 Trusted Publisher(OIDC)로 하므로 토큰이 필요 없다.

태그는 저장소 관리자만 만들 수 있다.
