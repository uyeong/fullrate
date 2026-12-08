import { startBackdrop } from './backdrop';
import { catalog, menu } from './catalog';
import { createCommandPalette } from './command';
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
const scrim = document.querySelector<HTMLElement>('.scrim');
const narrow = window.matchMedia('(max-width: 860px)');
const order = Object.keys(catalog);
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

// 좁은 화면에서 메뉴는 서랍이다. 닫혀 있으면 inert로 탭 순서와 보조 기술에서 뺀다.
function setMenu(open: boolean) {
  const drawer = narrow.matches;
  shell?.classList.toggle('menu-open', open && drawer);
  nav?.toggleAttribute('inert', drawer && !open);
  if (scrim) {
    scrim.hidden = !(open && drawer);
  }
  toggle?.setAttribute('aria-expanded', String(open && drawer));
  toggle?.setAttribute(
    'aria-label',
    open && drawer ? '메뉴 닫기' : '메뉴 열기',
  );
  if (open && drawer) {
    const current = nav?.querySelector<HTMLElement>('a[aria-current]');
    (current ?? nav?.querySelector<HTMLElement>('a'))?.focus();
  }
}

// 코드 상자마다 복사 버튼을 둔다.
function copyButton(text: string) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.textContent = '복사';
  button.addEventListener('click', () => {
    void navigator.clipboard?.writeText(text).then(() => {
      button.textContent = '복사했다';
      setTimeout(() => (button.textContent = '복사'), 1500);
    });
  });
  return button;
}

// 쇼케이스 끝에 이전, 다음 쇼케이스로 가는 링크를 둔다.
function pager(path: string) {
  const nav = document.createElement('nav');
  const index = order.indexOf(path);
  const link = (
    target: string | undefined,
    label: string,
    className: string,
  ) => {
    const showcase = target ? catalog[target] : undefined;
    if (!target || !showcase) {
      return document.createElement('span');
    }
    const anchor = document.createElement('a');
    anchor.href = `#${target}`;
    anchor.className = className;
    anchor.innerHTML = `<small>${label}</small>${showcase.title}`;
    return anchor;
  };
  nav.className = 'pager';
  nav.setAttribute('aria-label', '쇼케이스 이동');
  nav.append(
    link(order[index - 1], '이전', 'pager-prev'),
    link(order[index + 1], '다음', 'pager-next'),
  );
  return nav;
}

// 무대를 macOS 창 틀 안에 둔다. 제목 줄에는 쇼케이스 이름을 쓴다.
function windowFrame(stage: HTMLElement, title: string) {
  const frame = document.createElement('div');
  const bar = document.createElement('div');
  bar.className = 'window-bar';
  bar.innerHTML =
    '<span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="window-title"></span><span></span>';
  const label = bar.querySelector('.window-title');
  if (label) {
    label.textContent = title;
  }
  frame.className = 'window';
  frame.append(bar, stage);
  return frame;
}

function sourceOf(file: string) {
  return [`./showcase/${file}.ts`, `./showcase/${file}.draw.ts`]
    .filter((path) => sources[path])
    .map((path) => ({ name: path.slice(2), code: sources[path] ?? '' }));
}

// 쇼케이스 화면: 설명, 조작할 무대, 계기판, 그 쇼케이스의 코드
function showcasePage(showcase: Showcase, path: string): Page {
  return {
    title: showcase.title,
    mount(root) {
      const header = document.createElement('header');
      const title = document.createElement('h1');
      const summary = document.createElement('p');
      const stage = document.createElement('div');
      const frame = windowFrame(stage, showcase.title);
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
        pre.append(block, copyButton(text));
        details.append(label, pre);
        code.append(details);
      }
      // 캔버스는 DOM 컨트롤을 그려 보이는 것이므로, 보조 기술에는 DOM 쪽만 읽힌다.
      const mount = (driver: Mode) => {
        const cleanup = showcase.mount(stage, meter, driver);
        for (const canvas of stage.querySelectorAll('canvas')) {
          canvas.setAttribute('aria-hidden', 'true');
        }
        return cleanup;
      };
      // 모드를 바꾸면 쇼케이스를 정리하고 고른 드라이버로 다시 띄운다.
      const start = (driver: Mode) => {
        unmount();
        stage.replaceChildren();
        unmount = mount(driver);
      };
      const controls = document.createElement('div');
      controls.className = 'controls';
      const modes = createModeSwitch(start);
      controls.append(modes.element);
      root.append(header, controls, frame, code, pager(path));
      const meter = createMeter(controls);
      let unmount = mount(savedMode());
      return () => {
        unmount();
        modes.destroy();
        meter.destroy();
      };
    },
  };
}

function route() {
  const path = location.hash.replace(/^#/, '') || '/';
  const showcase = catalog[path];
  const page = showcase ? showcasePage(showcase, path) : (pages[path] ?? home);
  if (!main || !nav) {
    return;
  }
  cleanup();
  main.replaceChildren();
  main.scrollTo(0, 0);
  document.title = page === home ? 'fullrate' : `${page.title} - fullrate`;
  // 홈은 사이드바 없이 가운데로 펼치고, 사용법과 쇼케이스는 문서처럼 왼쪽 메뉴를 둔다.
  shell?.setAttribute('data-layout', page === home ? 'landing' : 'docs');
  cleanup = page.mount(main);
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a')) {
    link.toggleAttribute('aria-current', link.dataset.path === path);
  }
  const section = page === home ? 'home' : showcase ? 'showcase' : 'usage';
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '.topnav a',
  )) {
    link.toggleAttribute('aria-current', link.dataset.section === section);
  }
  setMenu(false);
}

nav?.append(renderMenu(menu));
const palette = createCommandPalette(menu);
document
  .querySelector('.search-button')
  ?.addEventListener('click', () => palette.open());
startBackdrop(document.querySelector<HTMLCanvasElement>('.backdrop'));
toggle?.addEventListener('click', () =>
  setMenu(!shell?.classList.contains('menu-open')),
);
scrim?.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && shell?.classList.contains('menu-open')) {
    setMenu(false);
    toggle?.focus();
  }
});
narrow.addEventListener('change', () => setMenu(false));
window.addEventListener('hashchange', route);
route();
