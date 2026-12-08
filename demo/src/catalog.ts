import { t } from './i18n';

import type { MenuItem, Showcase, ShowcaseGroup } from './types';

// 그리기 모듈은 쇼케이스를 열 때 따로 가져오고 규칙 모듈은 쇼케이스 파일이 가져오므로, 둘 다 뺀다.
const modules = import.meta.glob<{ showcase?: Showcase }>(
  ['./showcase/*.ts', '!./showcase/*.draw.ts', '!./showcase/*.rules.ts'],
  { eager: true },
);
const GROUPS: ShowcaseGroup[] = ['drag', 'adjust', 'draw'];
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
  { title: t('nav.home'), path: '/' },
  { title: t('nav.usage'), path: '/usage' },
  { title: t('nav.api'), path: '/api' },
  {
    title: t('nav.showcase'),
    children: GROUPS.map((group) => ({
      title: t(`groups.${group}`),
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
