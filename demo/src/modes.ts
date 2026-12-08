import type { FullrateConfig } from 'fullrate';

type Mode = NonNullable<FullrateConfig['driver']>;

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'auto', label: '자동' },
  { mode: 'scroll', label: '120Hz 기법' },
  { mode: 'pointer', label: '표준 방식' },
];
const STORAGE_KEY = 'fullrate-demo-driver';

// 고른 모드는 화면을 옮기거나 다시 열어도 남긴다. 저장된 값이 없거나 알 수 없으면 자동이다.
function savedMode(): Mode {
  const saved = localStorage.getItem(STORAGE_KEY);
  return MODES.some(({ mode }) => mode === saved) ? (saved as Mode) : 'auto';
}

// 드라이버를 고르는 버튼 묶음을 만든다. driver는 실행 중에 바꿀 수 없으므로, 고르면 onChange가 Fullrate를 새로 만든다.
function createModeSwitch(onChange: (mode: Mode) => void) {
  const view = document.createElement('div');
  const buttons = MODES.map(({ mode, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.mode = mode;
    return button;
  });
  const show = (mode: Mode) => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
  };
  const label = document.createElement('span');
  const group = document.createElement('div');
  label.className = 'modes-label';
  label.id = `modes-label-${Math.random().toString(36).slice(2)}`;
  label.textContent = '동작 방식';
  group.className = 'modes';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', label.id);
  group.append(...buttons);
  view.className = 'modes-field';
  view.append(label, group);
  view.addEventListener('click', (event) => {
    const mode = (event.target as HTMLElement).closest('button')?.dataset.mode;
    if (!mode) {
      return;
    }
    localStorage.setItem(STORAGE_KEY, mode);
    show(mode as Mode);
    onChange(mode as Mode);
  });
  show(savedMode());
  return view;
}

export { createModeSwitch, savedMode };
export type { Mode };
