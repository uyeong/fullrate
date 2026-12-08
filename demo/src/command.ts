import { t } from './i18n';

import type { MenuItem } from './types';

interface Entry {
  title: string;
  path: string;
  group: string;
}

// 쇼케이스는 그 아래 갈래(끌기 UI 등)로 다시 나뉘므로, 항목의 갈래는 가장 가까운 상위 메뉴 이름으로 정한다.
function flatten(items: MenuItem[], group = t('search.pages')): Entry[] {
  return items.flatMap((item) => {
    if (item.children) {
      return flatten(
        item.children,
        item.title === t('nav.showcase') ? group : item.title,
      );
    }
    return item.path === undefined
      ? []
      : [{ title: item.title, path: item.path, group }];
  });
}

function createCommandPalette(menu: MenuItem[]) {
  const dialog = document.querySelector<HTMLDialogElement>('.palette');
  const input = dialog?.querySelector<HTMLInputElement>('.palette-input');
  const list = dialog?.querySelector<HTMLUListElement>('.palette-list');
  const entries = flatten(menu);
  let matches: Entry[] = [];
  let active = 0;
  const go = (entry: Entry | undefined) => {
    if (!entry) {
      return;
    }
    dialog?.close();
    location.hash = entry.path;
  };
  const render = () => {
    if (!list) {
      return;
    }
    const query = (input?.value ?? '').trim().toLowerCase();
    matches = entries.filter(
      ({ title, group }) =>
        !query || `${title} ${group}`.toLowerCase().includes(query),
    );
    active = Math.min(active, Math.max(0, matches.length - 1));
    list.replaceChildren();
    let group = '';
    matches.forEach((entry, index) => {
      if (entry.group !== group) {
        group = entry.group;
        const heading = document.createElement('li');
        heading.className = 'palette-group';
        heading.setAttribute('role', 'presentation');
        heading.textContent = group;
        list.append(heading);
      }
      const item = document.createElement('li');
      const label = document.createElement('span');
      const hint = document.createElement('small');
      item.className = 'palette-item';
      item.id = `palette-item-${index}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(index === active));
      label.textContent = entry.title;
      hint.textContent = index === active ? t('search.open') : '';
      item.append(label, hint);
      item.addEventListener('click', () => go(entry));
      item.addEventListener('pointermove', () => {
        if (active !== index) {
          active = index;
          render();
        }
      });
      list.append(item);
    });
    if (matches.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'palette-empty';
      empty.textContent = t('search.empty');
      list.append(empty);
    }
    input?.setAttribute('aria-activedescendant', `palette-item-${active}`);
    list
      .querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  };
  const open = () => {
    if (!dialog || dialog.open) {
      return;
    }
    if (input) {
      input.value = '';
    }
    active = 0;
    render();
    dialog.showModal();
    input?.focus();
  };
  input?.addEventListener('input', () => {
    active = 0;
    render();
  });
  input?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + matches.length) % Math.max(matches.length, 1);
      render();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(matches[active]);
    }
  });
  // 모달 dialog의 배경(::backdrop)을 누르면 click의 target이 dialog 자신이 된다.
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open();
    }
  });
  return { open };
}

export { createCommandPalette };
