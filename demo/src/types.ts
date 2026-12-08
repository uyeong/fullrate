import type { Mode } from './modes';

interface Meter {
  frame(): void;
  driver(kind: string): void;
}

interface Page {
  title: string;
  mount(root: HTMLElement): () => void;
}

type ShowcaseGroup = '끌기 UI' | '값 조절' | '그리기';

interface Showcase {
  group: ShowcaseGroup;
  order: number;
  title: string;
  summary: string;
  file: string;
  stage?: string;
  mount(stage: HTMLElement, meter: Meter, driver: Mode): () => void;
}

interface MenuItem {
  title: string;
  path?: string;
  children?: MenuItem[];
}

export type { MenuItem, Meter, Page, Showcase, ShowcaseGroup };
