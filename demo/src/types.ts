import type { Mode } from './modes';

interface Meter {
  // 입력 프레임을 받을 때마다 부른다. 1초마다 받은 횟수를 보여 준다.
  frame(): void;
  // 지금 쓰는 드라이버를 보여 준다.
  driver(kind: string): void;
}

interface Page {
  title: string;
  // 화면을 그리고, 떠날 때 부를 정리 함수를 돌려준다.
  mount(root: HTMLElement): () => void;
}

type ShowcaseGroup = '끌기 UI' | '값 조절' | '그리기';

interface Showcase {
  group: ShowcaseGroup;
  // 같은 갈래 안에서 메뉴에 놓일 순서
  order: number;
  title: string;
  summary: string;
  // 쇼케이스 파일 이름(확장자 제외). 코드 보기에서 원본을 찾을 때 쓴다.
  file: string;
  // 무대에 더할 클래스다. 쇼케이스가 무대 높이나 배치를 정할 때 쓴다.
  stage?: string;
  // driver는 데모에서 고른 모드다. new Fullrate()에 그대로 넘긴다.
  mount(stage: HTMLElement, meter: Meter, driver: Mode): () => void;
}

interface MenuItem {
  title: string;
  path?: string;
  children?: MenuItem[];
}

export type { MenuItem, Meter, Page, Showcase, ShowcaseGroup };
