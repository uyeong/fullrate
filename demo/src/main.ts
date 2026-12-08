import { startBackdrop } from './backdrop';
import { catalog, menu } from './catalog';
import { createCommandPalette } from './command';
import { createDrawer } from './drawer';
import { highlight } from './highlight';
import { NAMES, language, setLanguage, t } from './i18n';
import { createMeter } from './meter';
import { createModeSwitch, savedMode } from './modes';
import { api } from './pages/api';
import { home } from './pages/home';
import { usage } from './pages/usage';

import type { Mode } from './modes';
import type { MenuItem, Page, Showcase } from './types';

const sources = import.meta.glob<string>('./showcase/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const pages: Record<string, Page> = { '/': home, '/usage': usage, '/api': api };
const shell = document.querySelector<HTMLElement>('.shell');
const nav = document.querySelector<HTMLElement>('.menu');
const main = document.querySelector<HTMLElement>('.page');
const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle');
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

function copyButton(text: string) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.textContent = t('code.copy');
  button.addEventListener('click', () => {
    void navigator.clipboard?.writeText(text).then(() => {
      button.textContent = t('code.copied');
      setTimeout(() => (button.textContent = t('code.copy')), 1500);
    });
  });
  return button;
}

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
  nav.setAttribute('aria-label', t('pager.label'));
  nav.append(
    link(order[index - 1], t('pager.previous'), 'pager-prev'),
    link(order[index + 1], t('pager.next'), 'pager-next'),
  );
  return nav;
}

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
  return [
    `./showcase/${file}.ts`,
    `./showcase/${file}.rules.ts`,
    `./showcase/${file}.draw.ts`,
  ]
    .filter((path) => sources[path])
    .map((path) => ({ name: path.slice(2), code: sources[path] ?? '' }));
}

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
      stage.className = ['stage', showcase.stage].filter(Boolean).join(' ');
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
      // 캔버스는 DOM 컨트롤을 그려 보이기만 하므로, 보조 기술은 DOM 쪽만 읽는다.
      const mount = (driver: Mode) => {
        const cleanup = showcase.mount(stage, meter, driver);
        for (const canvas of stage.querySelectorAll('canvas')) {
          canvas.setAttribute('aria-hidden', 'true');
        }
        return cleanup;
      };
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
  shell?.setAttribute('data-layout', page === home ? 'landing' : 'docs');
  cleanup = page.mount(main);
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a')) {
    link.toggleAttribute('aria-current', link.dataset.path === path);
  }
  const section =
    page === home ? 'home' : showcase ? 'showcase' : path.slice(1);
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '.topnav a',
  )) {
    link.toggleAttribute('aria-current', link.dataset.section === section);
  }
  drawer?.close();
}

function translateShell() {
  const other = language === 'en' ? 'ko' : 'en';
  const switcher = document.querySelector('.language-button');
  const search = t('search.button');
  const field = t('search.placeholder');
  document.querySelector('.topnav')?.setAttribute('aria-label', t('nav.main'));
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '.topnav a',
  )) {
    const section = link.dataset.section;
    if (section === 'home' || section === 'usage' || section === 'showcase') {
      link.textContent = t(`nav.${section}`);
    }
  }
  nav?.setAttribute('aria-label', t('nav.demo'));
  toggle?.setAttribute('aria-label', t('nav.openMenu'));
  document.querySelector('.search-button span')?.replaceChildren(search);
  document.querySelector('.palette')?.setAttribute('aria-label', search);
  const input = document.querySelector('.palette-input');
  input?.setAttribute('placeholder', field);
  input?.setAttribute('aria-label', field);
  if (switcher) {
    switcher.textContent = NAMES[other];
    switcher.setAttribute('lang', other);
    switcher.addEventListener('click', () => setLanguage(other));
  }
}

translateShell();
nav?.append(renderMenu(menu));
const drawer =
  nav && toggle && main
    ? createDrawer({ nav, toggle, page: main, narrow })
    : null;
const palette = createCommandPalette(menu);
document
  .querySelector('.search-button')
  ?.addEventListener('click', () => palette.open());
startBackdrop(document.querySelector<HTMLCanvasElement>('.backdrop'));
window.addEventListener('hashchange', route);
route();
