import type { MenuItem, Showcase, ShowcaseGroup } from './types';

// 쇼케이스 파일(showcase/*.ts)마다 showcase를 내보낸다. 메뉴와 라우트는 그 값으로 만든다.
// 그래서 쇼케이스를 더할 때 이 파일은 고치지 않는다.
// 그리기 모듈(*.draw.ts)은 쇼케이스를 열 때 따로 가져오고 규칙 모듈(*.rules.ts)은 쇼케이스 파일이 가져오므로, 여기서는 둘 다 가져오지 않는다.
const modules = import.meta.glob<{ showcase?: Showcase }>(
  ['./showcase/*.ts', '!./showcase/*.draw.ts', '!./showcase/*.rules.ts'],
  { eager: true },
);
const GROUPS: ShowcaseGroup[] = ['끌기 UI', '값 조절', '그리기'];
const entries = Object.entries(modules)
  .flatMap(([path, module]) =>
    module.showcase
      ? [
          {
            slug: path.replace(/^.*\/(.+)\.ts$/, '$1'),
            showcase: module.showcase,
          },
        ]
      : [],
  )
  .sort((a, b) => a.showcase.order - b.showcase.order);
const catalog: Record<string, Showcase> = Object.fromEntries(
  entries.map(({ slug, showcase }) => [`/showcase/${slug}`, showcase]),
);
const menu: MenuItem[] = [
  { title: '홈', path: '/' },
  { title: '사용법', path: '/usage' },
  {
    title: '쇼케이스',
    children: GROUPS.map((group) => ({
      title: group,
      children: entries
        .filter(({ showcase }) => showcase.group === group)
        .map(({ slug, showcase }) => ({
          title: showcase.title,
          path: `/showcase/${slug}`,
        })),
    })),
  },
];

export { catalog, menu };
