import { Fullrate } from 'fullrate';

import type { ModesData } from './modes.draw';
import type { Frame, FullrateConfig } from 'fullrate';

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

// 손을 뗀 자리에 속도를 조금 더해, 빠르게 밀면 한 칸 더 가게 한다.
const THROW_S = 0.08;

// 드라이버를 고르는 버튼 묶음을 만든다. driver는 실행 중에 바꿀 수 없으므로, 고르면 onChange가 Fullrate를 새로 만든다.
// 선택 표시는 fullrate로 그린다. 탭하면 그 버튼을 고르고, 끌면 손가락을 따라가다가 손을 뗀 자리에서 가장 가까운 버튼에 멈춘다.
// 선택기 자신은 늘 자동으로 돈다. 고른 모드는 데모에만 쓴다.
function createModeSwitch(onChange: (mode: Mode) => void) {
  const element = document.createElement('div');
  const canvas = document.createElement('canvas');
  const buttons = MODES.map(({ mode, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.mode = mode;
    return button;
  });
  let current = savedMode();
  const data: ModesData = {
    selected: current,
    order: MODES.map(({ mode }) => mode),
  };
  // 글자색은 선택 표시 아래에 있는 버튼을 따른다. 끄는 동안에는 가장 가까운 버튼이 밝아진다.
  const highlight = (index: number) =>
    buttons.forEach((button, i) =>
      button.toggleAttribute('data-active', i === index),
    );
  const show = (mode: Mode) => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    highlight(MODES.findIndex((entry) => entry.mode === mode));
  };
  // 선택 표시의 가운데 x에서 가장 가까운 버튼을 찾는다. 버튼 폭이 서로 달라 칸 수로 나누지 않는다.
  const nearest = (center: number) => {
    const distances = buttons.map((button) => {
      const rect = button.getBoundingClientRect();
      return Math.abs(rect.left + rect.width / 2 - center);
    });
    return distances.indexOf(Math.min(...distances));
  };
  const centerFrom = (offset: number) => {
    const rect =
      buttons[
        MODES.findIndex(({ mode }) => mode === data.selected)
      ]?.getBoundingClientRect();
    return rect ? rect.left + rect.width / 2 + offset : 0;
  };
  const choose = (mode: Mode) => {
    show(mode);
    if (mode !== current) {
      current = mode;
      data.selected = mode;
      localStorage.setItem(STORAGE_KEY, mode);
      onChange(mode);
    }
    fullrate.post(data);
  };
  const onFrame = ({ events, pointer }: Frame) => {
    // 끄는 동안에는 포인터 캡처 때문에 누른 버튼에 hover가 남는다. 그동안은 hover 색을 끈다.
    group.toggleAttribute('data-dragging', Boolean(pointer));
    if (pointer) {
      highlight(nearest(centerFrom(pointer.offset.x)));
    }
    for (const event of events) {
      if (event.kind === 'cancelled') {
        show(current);
      }
      if (event.kind !== 'released') {
        continue;
      }
      const index = event.tap
        ? MODES.findIndex(({ mode }) => mode === event.id)
        : nearest(centerFrom(event.offset.x + event.velocity.x * THROW_S));
      choose(MODES[index]?.mode ?? current);
    }
  };
  const label = document.createElement('span');
  const group = document.createElement('div');
  label.className = 'modes-label';
  label.id = `modes-label-${Math.random().toString(36).slice(2)}`;
  label.textContent = '동작 방식';
  canvas.setAttribute('aria-hidden', 'true');
  group.className = 'modes';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', label.id);
  group.append(canvas, ...buttons);
  element.className = 'modes-field';
  element.append(label, group);
  const fullrate = new Fullrate({
    groups: {
      modes: {
        axis: 'x',
        elements: buttons.map((button, i) => ({
          element: button,
          id: MODES[i]?.mode,
        })),
        onFrame,
      },
    },
    view: {
      canvas,
      load: async () => (await import('./modes.draw')).view,
      worker: () =>
        new Worker(new URL('./workers/modes.worker.ts', import.meta.url), {
          type: 'module',
        }),
    },
  });
  // 키보드로 누른 버튼은 click으로만 온다. 손가락이나 마우스로 누른 것과 겹쳐 와도 choose가 같은 모드는 다시 알리지 않는다.
  group.addEventListener('click', (event) => {
    const mode = (event.target as HTMLElement).closest('button')?.dataset.mode;
    if (mode) {
      choose(mode as Mode);
    }
  });
  show(current);
  fullrate.post(data);
  return { element, destroy: () => fullrate.destroy() };
}

export { createModeSwitch, savedMode };
export type { Mode };
