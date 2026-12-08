import type { MenuItem } from './types';

interface Entry {
  title: string;
  path: string;
  group: string;
}

// 메뉴 표를 팔레트 항목으로 편다. 가장 가까운 상위 메뉴 이름을 그 항목의 갈래로 쓴다.
function flatten(items: MenuItem[], group = '페이지'): Entry[] {
  return items.flatMap((item) => {
    if (item.children) {
      return flatten(
        item.children,
        item.title === '쇼케이스' ? group : item.title,
      );
    }
    return item.path === undefined
      ? []
      : [{ title: item.title, path: item.path, group }];
  });
}

// ⌘K로 여는 명령 팔레트다. 이름을 입력해 거르고, 화살표로 고르고, Enter로 연다.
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
      hint.textContent = index === active ? '열기 ↵' : '';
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
      empty.textContent = '맞는 쇼케이스가 없다';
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
  // 바깥(배경)을 누르면 닫는다. dialog 자체를 누른 경우만 바깥이다.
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
