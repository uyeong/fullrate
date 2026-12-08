import type { Mode } from './modes';
import type { Fullrate } from 'fullrate';

interface Meter {
  frame(): void;
  driver(kind: Fullrate['driver']): void;
}

interface Page {
  title: string;
  mount(root: HTMLElement): () => void;
}

type ShowcaseGroup = 'drag' | 'adjust' | 'draw';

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
