import { catalog, menu } from './catalog';
import { highlight } from './highlight';
import { createMeter } from './meter';
import { createModeSwitch, savedMode } from './modes';
import { home } from './pages/home';
import { usage } from './pages/usage';

import type { Mode } from './modes';
import type { MenuItem, Page, Showcase } from './types';

const sources = import.meta.glob<string>('./showcase/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const pages: Record<string, Page> = { '/': home, '/usage': usage };
const shell = document.querySelector<HTMLElement>('.shell');
const nav = document.querySelector<HTMLElement>('.menu');
const main = document.querySelector<HTMLElement>('.page');
const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle');
let cleanup = () => {};

function renderMenu(items: MenuItem[], depth = 0): HTMLElement {
  const list = document.createElement('ul');
  list.className = `menu-list depth-${depth}`;
  for (const item of items) {
    const entry = document.createElement('li');
    if (item.path !== undefined) {
      const link = document.createElement('a');
      link.href = `#${item.path}`;
      link.textContent = item.title;
      link.dataset.path = item.path;
      entry.append(link);
    } else {
      const heading = document.createElement('span');
      heading.className = 'menu-heading';
      heading.textContent = item.title;
      entry.append(heading);
    }
    if (item.children) {
      entry.append(renderMenu(item.children, depth + 1));
    }
    list.append(entry);
  }
  return list;
}

function sourceOf(file: string) {
  return [`./showcase/${file}.ts`, `./showcase/${file}.draw.ts`]
    .filter((path) => sources[path])
    .map((path) => ({ name: path.slice(2), code: sources[path] ?? '' }));
}

// 쇼케이스 화면: 설명, 조작할 무대, 계기판, 그 쇼케이스의 코드
function showcasePage(showcase: Showcase): Page {
  return {
    title: showcase.title,
    mount(root) {
      const header = document.createElement('header');
      const title = document.createElement('h1');
      const summary = document.createElement('p');
      const stage = document.createElement('div');
      const code = document.createElement('section');
      title.textContent = showcase.title;
      summary.textContent = showcase.summary;
      summary.className = 'lead';
      header.append(title, summary);
      stage.className = 'stage';
      code.className = 'code';
      for (const { name, code: text } of sourceOf(showcase.file)) {
        const details = document.createElement('details');
        const label = document.createElement('summary');
        const pre = document.createElement('pre');
        const block = document.createElement('code');
        label.textContent = name;
        block.className = 'hljs';
        block.innerHTML = highlight(text);
        pre.append(block);
        details.append(label, pre);
        code.append(details);
      }
      // 모드를 바꾸면 쇼케이스를 정리하고 고른 드라이버로 다시 띄운다.
      const start = (driver: Mode) => {
        unmount();
        stage.replaceChildren();
        unmount = showcase.mount(stage, meter, driver);
      };
      const modes = createModeSwitch(start);
      root.append(header, modes, stage, code);
      const meter = createMeter(header);
      let unmount = showcase.mount(stage, meter, savedMode());
      return () => {
        unmount();
        meter.destroy();
      };
    },
  };
}

function route() {
  const path = location.hash.replace(/^#/, '') || '/';
  const showcase = catalog[path];
  const page = showcase ? showcasePage(showcase) : (pages[path] ?? home);
  if (!main || !nav) {
    return;
  }
  cleanup();
  main.replaceChildren();
  main.scrollTo(0, 0);
  document.title = page === home ? 'fullrate' : `${page.title} - fullrate`;
  cleanup = page.mount(main);
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a')) {
    link.toggleAttribute('aria-current', link.dataset.path === path);
  }
  shell?.classList.remove('menu-open');
}

nav?.append(renderMenu(menu));
toggle?.addEventListener('click', () => shell?.classList.toggle('menu-open'));
window.addEventListener('hashchange', route);
route();
