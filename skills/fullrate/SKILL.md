---
name: fullrate
description: 'Use when building UI that follows touch, mouse, or pen input (tab bars, sliders, cards, drawing canvases) and should run at 120Hz on iOS Safari and other Apple WebKit browsers, which cap JavaScript rendering at 60FPS. Korean keywords: 탭 바, 슬라이더, 캐러셀, 그리기 캔버스, 120Hz, 60FPS, 주사율.'
---

# fullrate

A Korean version of this document is in [SKILL.ko.md](./SKILL.ko.md).

## What it provides

- **Input at the display refresh rate.** Elements you put in a group report press, move, and release every frame, with position, distance, and velocity. On Apple's WebKit, fullrate reads input up to 120 times per second through a transparent scroll overlay. Elsewhere it uses pointer events.
- **Drawing at the display refresh rate.** A drawing module you write draws to a canvas. On Apple's WebKit it runs in a worker on `OffscreenCanvas`; elsewhere it runs on the main thread. The same code runs in both places.
- **Scroll position at the display refresh rate.** fullrate reads the position of native scroll areas on the same clock, so other things can move in step with them.

Your code is the same in every browser. DOM updates stay at 60FPS on Apple's WebKit, so draw anything that must move at 120FPS to a canvas.

## Usage

```ts
// main.ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: buttons.map((element, i) => ({ element, id: TABS[i] })),
      onFrame: ({ events }) => {
        for (const event of events) {
          if (event.kind === 'released' && event.tap) {
            fullrate.post({ selected: String(event.id) });
          }
        }
      },
    },
  },
  view: {
    canvas,
    load: async () => (await import('./tabs.draw')).view,
    worker: () =>
      new Worker(new URL('./tabs.worker.ts', import.meta.url), {
        type: 'module',
      }),
    data: { selected: 'home' },
  },
});
fullrate.destroy(); // when leaving the screen
```

```ts
// tabs.draw.ts: runs in a worker or on the main thread, so don't use the DOM
import { defineView } from 'fullrate';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const view = defineView<{ ctx: Context2D }, { selected: string }>({
  setup: ({ canvas, dpr }) => {
    const ctx = canvas.getContext('2d') as Context2D;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx };
  },
  frame: (state, { frames, layout, data }) => {
    const pointer = frames.tabs?.pointer; // present while pressed
    const target = data && layout.tabs?.[data.selected];
    // draw; return true to be called again on the next frame without input
    return false;
  },
});

export { view };
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';

import { view } from './tabs.draw';

serveView(view);
```

- Declare everything in `new Fullrate(config)`. Methods take values of the same shape, for adding or changing things at runtime.
- A group follows one pointer at a time. Use separate groups for controls pressed at the same time.
- `post()` sends app state to the drawing module. The drawing module sends values back with `emit()` from `setup`'s context, and the app receives them in `view.onMessage`.
- All positions the drawing module receives are relative to the canvas. `layout[group][id]` is each element's area, measured for you.

## API

The full types and their descriptions are in `node_modules/fullrate/dist/index.d.ts`.

| Config    | Meaning                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `groups`  | Per name, `{ axis, pinch, elements, onFrame }`. `axis`: `'x'`, `'y'`, `'both'` (default), `'either'` |
| `scrolls` | Per name, `{ element, onFrame }`                                                                     |
| `view`    | `{ canvas, load, worker?, onMessage?, data? }`                                                       |
| `tapSlop` | Distance that still counts as a tap. Default `10`                                                    |
| `idleMs`  | How long frames keep coming after release. Default `400`                                             |
| `driver`  | `'auto'` (default), `'scroll'`, or `'pointer'`. Fixed at creation                                    |

| Method                                                                                            | What it does                                     |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `group(name)`, `addGroup(name, config)`, `removeGroup(name)`                                      | Find, add, remove a group                        |
| `group(name).add(entry)`, `.remove(element)`, `.configure({ axis, pinch })`, `.onFrame(listener)` | Change a group                                   |
| `scroll(name)`, `addScroll(name, config)`, `removeScroll(name)`                                   | Find, add, remove a scroll area                  |
| `configure(settings)`, `setView(view \| null)`, `post(data)`, `destroy()`                         | Change settings or drawing, send state, clean up |

**Frame** (`onFrame`): `{ now, events, pointer, pinch }`

- `events`: `pressed`, `moved` (with `delta`), `released` (with `velocity`, `tap`), `cancelled`. Each has `id`, `point`, `offset` (distance since press), `at`, and `rect`.
- `pointer`: the element being pressed, with the latest `point`, `offset`, and `velocity`. `null` when nothing is pressed.
- `pinch`: `{ id, origin, center, scale }` while two pointers touch a group with `pinch: true`.

**Drawing module** (`defineView`): `setup(context) → state`, `frame(state, viewFrame) → boolean`, optional `resize` and `destroy`. `context` is `{ canvas, width, height, dpr, emit }`. `viewFrame` is `{ now, frames, layout, scrolls, data }`.

## Things to know

- On touch devices, a scroll overlay covers each group element, so children don't receive pointer events. Put buttons that need their own presses next to the element, not inside it. Give canvases on top of group elements `pointer-events: none`.
- A canvas handed to a worker can't be reused. Pass a new canvas element to `setView()` or a new `Fullrate`.
- Errors explain what is wrong. Invalid settings throw, and errors thrown by your listeners or drawing module are logged with a `fullrate:` prefix without stopping fullrate.

## Examples

The demo at https://uyeong.github.io/fullrate/ shows each example with its source code. Open the one closest to what you build:

- Buttons and selection: `#/showcase/tab-bar`, `#/showcase/segmented`, `#/showcase/toggle`
- Values: `#/showcase/slider`, `#/showcase/range-slider`, `#/showcase/notch-dial`, `#/showcase/scrubber`, `#/showcase/color-picker`, `#/showcase/wheel-picker`
- Swiping and zooming: `#/showcase/card-swipe`, `#/showcase/carousel`, `#/showcase/image-viewer`
- Scroll-linked and drawing: `#/showcase/bottom-sheet`, `#/showcase/drawing-canvas`, `#/showcase/game`

The usage page (`#/usage`) and API page (`#/api`) cover the same material in more detail.
