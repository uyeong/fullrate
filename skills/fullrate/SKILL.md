---
name: fullrate
description: "Use when building UI that follows the pointer (touch, mouse, pen), such as tab bars, sliders, sheets, cards, and drawing canvases, at 120Hz on Apple's WebKit, which caps rendering at 60FPS (iOS Safari, WKWebView). Covers how to choose between groups, the drawing module, and scroll reading, plus the event contract, API, per-use-case recipes, and pitfalls. Korean keywords: 탭 바, 바텀 시트, 슬라이더, 캐러셀, 카드 스와이프, 그리기 캔버스, 120Hz, 60FPS, 주사율."
---

# fullrate

A Korean version of this document is in [SKILL.ko.md](./SKILL.ko.md).

fullrate is a module that handles touch, mouse, and pen input and canvas drawing at the device's full display refresh rate. Apple's WebKit caps rAF and rendering updates at 60 per second. In that environment, fullrate reads input up to 120 times per second through a transparent scroll area and draws with `OffscreenCanvas` in a worker. In other browsers, it uses pointer events and rAF as is. Your code is the same regardless of environment.

The contracts of the public API live in the comments of the type declarations (`node_modules/fullrate/dist/index.d.ts`); settings and methods are collected in this document's [API summary](#api-summary). The introduction and examples are in `node_modules/fullrate/README.md`, and the demo and API pages are at https://uyeong.github.io/fullrate/ .

## When to use

- Use it when UI that follows the pointer looks choppy at 60FPS on iPhone. This covers a tab bar's selection indicator, slider thumbs, card dragging, and drawing canvases.
- Leave native scrolling (scroll snap sheets, drawers, lists) alone, because the browser handles its drag, momentum, and snapping. Read its position with `scrolls` only when you move something else in sync with that scroll position.
- Do not use it for motion that finishes as a CSS transition or Web Animation. The compositor already runs those at the display refresh rate.

## Choose how to read input and how to draw

| Situation                                                         | Input     | Drawing                                                  |
| ----------------------------------------------------------------- | --------- | -------------------------------------------------------- |
| Indicators that follow the pointer (selection, thumb, card)       | `groups`  | `view` (canvas)                                          |
| Backgrounds, dimming, headers that move with native scroll        | `scrolls` | `view` (canvas)                                          |
| UI that only needs to decide a result and can render with the DOM | `groups`  | None. Update the DOM in `onFrame`                        |
| Paint apps that accumulate strokes, games                         | `groups`  | `view`. The drawing module owns the state and the motion |

Drawing by updating the DOM stays at 60FPS on Apple's WebKit. If you need 120FPS, draw the moving parts to a canvas. Keep text, buttons, and assistive technology information in the DOM.

One `Fullrate` draws to one canvas. Put parts that move together on one canvas in one instance, and share one `Data` type among them. Use separate instances for parts that need their own canvas, such as a fixed sheet above a scrolling panel. Each instance that draws in a worker uses its own worker.

## Basic shape

Declare everything you need in `new Fullrate(config)`. Use methods only to add things later or change them at runtime. Pass methods values of the same shape as the initial declaration. For example, `groupConfig` in `addGroup(name, groupConfig)` is the same value you would write in `groups[name]`.

```ts
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: buttons.map((element, i) => ({ element, id: TABS[i] })),
      onFrame: ({ events, pointer }) => {
        for (const event of events) {
          if (event.kind === 'released') {
            select(event.tap ? event.id : nearest(event));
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
fullrate.post({ selected: 'search' }); // when app state changes
fullrate.destroy(); // when leaving the screen
```

- A group receives one pointer; with `pinch: true`, it receives a second pointer as a pinch. Build both UI with one element per button (like a tab bar) and UI with a single element (like a slider) as a single group.
- Choose `axis` from `'x'`, `'y'`, `'both'`, and `'either'`. `'either'` locks to the axis with more movement the moment movement first exceeds `tapSlop`, and the events report only that axis. It does not hand the other axis to the page, so the page doesn't scroll while the pointer is on the element. Use it when the UI itself moves in both directions, like a card that lifts when dragged vertically. For UI inside a vertically scrolling page, use `axis: 'x'`, which leaves vertical scrolling to the browser.
- If you omit an element's `id`, its insertion order (from 0) is used. The drawing module's `layout` uses this value as the key, and the event's `id` is also this value.
- `driver` cannot change at runtime. To change it, destroy the Fullrate instance and create a new one.

## Event contract

While the pointer is pressed, `onFrame` is called in step with the display refresh rate, and it keeps being called for `idleMs` (default 400ms) after release. A frame is `{ now, events, pointer, pinch }`. `pinch` has a value only when the group has `pinch: true`.

| Event       | Meaning                                                                        | Extra values                                      |
| ----------- | ------------------------------------------------------------------------------ | ------------------------------------------------- |
| `pressed`   | Press                                                                          |                                                   |
| `moved`     | Fired whenever the pointer position changes. May occur several times per frame | `delta`: distance moved since the previous event  |
| `released`  | Release                                                                        | `velocity` (CSS pixels per second), `lock`, `tap` |
| `cancelled` | The browser or another gesture took over the input                             | `velocity`, `lock`                                |

- Every event provides `id`, `point` (viewport-relative), `offset` (distance moved since press), `at` (time on the performance.now clock), and `rect` (element area measured at press). `pointer` provides the same values except `at`, plus `velocity` and `lock`. So do not store press-time values yourself.
- An element without an `id` gets its insertion order in the group (from 0) as its `id`. The type of `id` is `string | number`, so convert with `Number(event.id)` when indexing an array by order. To refer to elements by name, give a string `id`, as in `{ element, id: 'home' }`.
- `offset` has the same value under both drivers. The value on a blocked axis is 0.
- `moved` fires even for small movements within `tapSlop`. Whether it was a tap is known only at the end, from `released`'s `tap`. So UI that changes a value while dragging must overwrite it with the value at the tapped spot when `tap` is set. Only with `axis: 'either'` is `offset` 0 until the axis locks.
- When `cancelled` arrives, do not commit the dragged value; restore the value from before the press.
- After a drag, no click fires on the element; click fires only on a tap. Clicks fired by the keyboard are not blocked, so you can keep a button's click handler for keyboard input. If you handle taps in both click and `released`'s `tap`, the same tap is handled twice, so pick one or ignore repeats of the same value.

## Drawing module

The drawing module runs in a worker on Apple's WebKit and on the main thread elsewhere. Because the same code runs in both places, do not use the DOM, `window`, or `document`.

```ts
// tabs.draw.ts
import { defineView } from 'fullrate';

interface TabsData {
  selected: string;
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const view = defineView<{ ctx: Context2D; x: number | null }, TabsData>({
  setup: ({ canvas, dpr }) => {
    const ctx = canvas.getContext('2d') as Context2D;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, x: null };
  },
  frame: (state, { now, frames, layout, data }) => {
    const target = data && layout.tabs?.[data.selected];
    if (!target) {
      return false; // there is no area yet for the first few frames
    }
    // ...follow frames.tabs.pointer or spring back to target
    const animating = false; // true while still springing back
    return animating; // if true, called again on the next frame even without input
  },
  resize: (state, { canvas, dpr }) => {
    // the transform resets when the canvas pixel size changes, so set it again
  },
  destroy: (state) => {},
});

export { view };
export type { TabsData };
```

```ts
// tabs.worker.ts
import { serveView } from 'fullrate';

import { view } from './tabs.draw';

serveView(view);
```

- `frames` always contains every group, keyed by group name. On frames without input, `events` is empty and `pointer` is the last value.
- `layout[group][id]` is the area of a group element. It is re-measured when the element's size changes, when the page scrolls, on press, and when elements are added or removed. So do not measure element positions yourself and `post()` them. Moving an element with `transform` alone triggers none of these, so `layout` keeps its old position until the next press; compute such moving positions in the drawing module.
- All positions the drawing module receives (`point`, `rect`, `layout`) are relative to the canvas. Overlaying the canvas across the whole stage keeps the math simple.
- The drawing module draws once as soon as it is created. Values you `post()` inside `onFrame` are included in that same frame's drawing.
- Use `ViewFrame.now` for time. `performance.now()` in the worker has a different origin from the main thread.
- `post()` and `view.data` are type-checked against the drawing module's `Data` type. Values are cloned when sent, so send only structured-cloneable values.
- To send values from the drawing module to the main thread, use the `emit()` received by `setup`; the main thread receives them via `view.onMessage`. Give the message type as the third type parameter of `defineView` (for example `defineView<State, Data, { score: number }>`), and `emit()` and `onMessage` use that type.
- If `frame` returns false, fullrate does not call `frame` again until the next input, `post()`, or canvas size change. So `now - previous now` on the next frame can be very large. Clamp the time between frames to about 1/30 second for springs and momentum, and clear the previous timestamp when stopping.
- Whether the pointer is being followed is known from whether `frames[group].pointer` exists. If it exists, follow it with `pointer.offset`; if not, spring toward the value in `data`. Even when a tap makes the value jump, `pointer` is absent because the pointer has been released, so the indicator moves smoothly without sending any extra signal.
- A drawing module that clears the canvas every frame must clear it first, even when it exits early because there is no area to draw.
- A worker's canvas cannot use the document's web fonts. Text drawn to the canvas falls back to system fonts, so keep text in the DOM where possible.
- `frames[group].events` holds every event since the previous drawing, including every `moved`. So values that depend on the path, not just the end point, can be accumulated from each event's `delta`.
- A quick tap can deliver `pressed` and `released` in the same frame. Handle the frame's events in order first, then apply `data`. Otherwise the `pressed` handling in the same frame can undo a value posted on `released`.
- `scrolls[name]` holds each scroll area's `position`, `velocity`, and `max`, even when it isn't scrolling. Use it for effects driven by native scrolling, such as dimming the screen behind a sheet.
- `post()` replaces the value, so the drawing module sees only the latest one. For one-off commands such as a double-tap zoom point, include a counter that increases with each command (for example `{ zoom: { at, seq } }`) and act when the counter changes. For streams such as wheel zoom, send the running total instead of each step. A new drawing module (a new `Fullrate` or `setView()`) sees the counter already in `data` on its first frame, so record it there without acting; otherwise it repeats the last command.
- To hit-test things whose positions only the drawing module knows (for example markers under a pan and zoom transform), `post()` the tap point with a counter, test it in the drawing module, and `emit()` the result back.
- `setView()` takes the `Data` type the `Fullrate` was created with, so drawing modules you swap at runtime must share one `Data` type and one `Message` type (use a union for messages). Insert the new canvas into the DOM before calling `setView()` so its size can be measured, then remove the old canvas.
- `setView()` starts the new drawing module from `setup` and calls the old one's `destroy`, so state kept in the drawing module (positions, springs, strokes) is lost. Keep what must survive the swap on the main thread and send it again with `view.data`.
- Adding or removing an element, group, or scroll area redraws right away. An element removed from a group disappears from `layout` in that drawing. To keep animating it after removal, such as a card flying off, keep its last area in the drawing module's state.
- On a long page, put a canvas inside each component that needs one, so it scrolls with the page. A canvas as tall as the page can exceed the canvas size iOS allows. A `position: fixed` canvas doesn't follow native page scrolling, because the drawing module draws only on input, `post()`, or when `frame` returns true. One `Fullrate` has one drawing target, so use one `Fullrate` per canvas.

## Split responsibilities

If the main thread and the drawing module compute the same state separately, the two drift apart. Each piece of state belongs to one side only.

| Main thread                                                                | Drawing module                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------ |
| Deciding what was selected (release position and velocity, tapped element) | Pointer-following position, springs, momentum    |
| The selected value, `aria-*`, DOM text                                     | Shape, color, shadow                             |
| Keyboard input                                                             | Rubber band when going past the ends             |
| Sending the selected value with `post()`                                   | Reporting values decided by motion with `emit()` |

- The drawing module computes pointer-following values (slider value, selection indicator position) from `pointer.offset` and draws them. The main thread commits the value with the same formula on `released` and `post()`s it. Do not `post()` every frame while dragging, because each send clones the value and messages the worker.
- Compute the sizes you need to decide the result from the event's `rect`. `rect` is the area of the single pressed element. When you must pick the nearest of several elements and all elements have the same width, compute the slot count from `rect.width`. If widths differ, measure each element's `getBoundingClientRect()` on release. If you need the same formula as the drawing module, put it in a separate file (for example `tabs.rules.ts`) and import it from both sides. If a main-thread file imports the drawing module directly, the drawing module, which should be loaded separately, ends up in the main bundle.
- The two sides use different coordinate spaces. The main thread uses `event.point` and `event.rect` (viewport-relative); the drawing module uses `pointer.point` and `layout` (canvas-relative). So make shared formulas take areas and positions in the same space. `offset` and `delta` are distances, so they are independent of the coordinate space.
- For UI where motion determines the result (like a wheel picker, where the spot momentum stops at becomes the value), keep both the motion and the decision in the drawing module and `emit()` only the decided value. The main thread changes only the text and `aria-valuenow` with that value.

## API summary

The full types are in `node_modules/fullrate/dist/index.d.ts`. The package exports three values, `Fullrate`, `defineView`, and `serveView`; everything else is a type.

### Config (`new Fullrate(config)`)

| Name              | Default                                  | Meaning                                                                                                     |
| ----------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `driver`          | `'auto'`                                 | `'scroll'` (Apple's WebKit) or `'pointer'`. Cannot change at runtime. The chosen value is `fullrate.driver` |
| `tapSlop`         | `10`                                     | Distance treated as a tap (CSS pixels). Also the axis-lock distance for `axis: 'either'`                    |
| `idleMs`          | `400`                                    | How long frames keep coming after release (ms)                                                              |
| `displayHz`       | `120`                                    | Target refresh rate (read interval of the `scroll` driver)                                                  |
| `samplesPerFrame` | `2`                                      | Reads per frame (`scroll` driver)                                                                           |
| `leadMs`          | `1`                                      | Margin for reading ahead of vsync (ms, `scroll` driver)                                                     |
| `boost`           | `true`                                   | Hidden scroll that keeps the refresh rate at 120Hz while pressed (`scroll` driver)                          |
| `history`         | `{ capacity: 32, velocityWindowMs: 80 }` | Sample count and time window for velocity calculation                                                       |
| `groups`          | `{}`                                     | Per name, `{ axis, pinch, elements, onFrame }`. `axis` defaults to `'both'`, `pinch` defaults to `false`    |
| `scrolls`         | `{}`                                     | Per name, `{ element, onFrame }`                                                                            |
| `view`            | None                                     | `{ canvas, load, worker?, onMessage?, data? }`                                                              |

Each `elements` entry is either the element itself or `{ element, id?, axis? }`. If you omit `id`, the insertion order (from 0) is used.

### Methods

| Method                                                                | What it does                                                                                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `group(name)`                                                         | Find a group. Call the group methods below on the return value                                                     |
| `addGroup(name, groupConfig)`                                         | Add a group. `groupConfig` has the same shape as `groups[name]`                                                    |
| `removeGroup(name)`                                                   | Remove a group. A press in progress yields `cancelled` right away                                                  |
| `scroll(name)`, `addScroll(name, scrollConfig)`, `removeScroll(name)` | Find, add, remove a scroll area                                                                                    |
| `configure(settings)`                                                 | Change settings. Gesture thresholds apply from the next `pressed` event                                            |
| `setView(viewConfig \| null)`                                         | Set, change, or turn off the drawing target. A canvas drawn in a worker can't be reused; pass a new canvas element |
| `post(data)`                                                          | Send app state to the drawing module. Cloned when sent                                                             |
| `destroy()`                                                           | Clean up everything. Call when leaving the screen. Other methods throw afterwards                                  |
| Group `add(entry)`, `remove(element)`                                 | Add or remove an element. Removing while pressed yields `cancelled`                                                |
| Group `configure({ axis, pinch })`                                    | Change the axis or pinch. Applies from the next `pressed` event                                                    |
| Group and scroll area `onFrame(listener)`                             | Add a listener. Call the returned function to stop receiving                                                       |

### Errors

fullrate throws on invalid requests instead of silently ignoring them. Unknown setting keys, such as a typo like `idleMS`, are ignored with a console warning, so code written for later versions keeps working.

- `RangeError`: a setting is out of range or not a finite number (`driver` other than `'auto'`, `'scroll'`, `'pointer'`; `axis` other than `'x'`, `'y'`, `'both'`, `'either'`; `displayHz`, `samplesPerFrame`, `idleMs`, `history.capacity`, `history.velocityWindowMs` of 0 or less; negative `tapSlop`, `leadMs`; `samplesPerFrame` or `history.capacity` that isn't a whole number). A setting whose value is `undefined` counts as not given.
- `TypeError`: passing `driver` to `configure()`; a `boost` or `pinch` that isn't a boolean; `elements` that isn't an array (convert a `NodeList` with `Array.from()`); `null` or another non-object where settings go (the config, `groups`, `scrolls`, `history`, a group's or scroll area's settings, `configure()`, and `view`, where `null` means no drawing as in `setView(null)`); an `onFrame`, `view.load`, `view.worker`, or `view.onMessage` that isn't a function; an `id` that isn't a string or a finite number; a group or scroll area name that isn't a string; adding an element that does not render children to a group; passing something that is not an element (such as `null` from `querySelector()`) as a group element, scroll area, or `view.canvas`; passing a value that can't be structured-cloned (such as a function) to `post()`, `view.data`, or `emit()`
- `Error`: adding a group or scroll area with an existing name again; adding the same element again, or an element that is already in another group (in any `Fullrate`); giving two elements in a group the same `id` (`0` and `'0'` are the same `id`); finding or removing a nonexistent name or element; calling `post()` without a drawing target; setting a canvas that was handed to a worker as a drawing target again; calling a method on a destroyed `Fullrate` or on a group or scroll area handle that was removed (calling `destroy()` again is fine)

The exceptions are a failed `view.load`, a `view.load` that resolves to something other than a drawing module, and a `setup()` that throws: they happen asynchronously, so fullrate logs which one failed to the console and draws nothing instead of throwing. If `frame()` throws, fullrate logs it with a `fullrate:` prefix on both paths and draws again on the next input or `post()`. Other errors in a worker are logged the same way. If the drawing module's `destroy()` throws, fullrate logs it and still finishes tearing down, including ending the worker.

## Recipes by use case

### Selection indicator for a set of buttons (tab bar, segmented control, mode picker)

- Create one group with an element per button and give it `axis: 'x'`. Keep the buttons in the DOM to handle text, focus, and keyboard.
- On a tap, select the button of `released.id`. After a drag, select the button nearest the center of the selection indicator. Adding `velocity.x` multiplied by a small time (0.06 to 0.08 seconds) makes a fast flick go one more slot.
- The drawing module follows by adding `pointer.offset.x` to the indicator position at press, and on release springs back to the selected button's `layout` area.
- Past the ends, do not push the indicator outside the set; keep its outer edge pinned to the end of the set and shrink it by the overshoot distance.
- If button widths differ, do not divide by the slot count; between buttons, blend the widths of the buttons on either side.

### Value controls (slider, dial, scrubber, color picker)

- Put a single track or dial element in the group. Compute the value by dividing `offset` by the `rect` size, starting from the value at press.
- Tapping the track moves the value to that spot. To keep the thumb from teleporting, the drawing module keeps the difference and shrinks it over time.
- Receive keyboard input (arrow keys, Home, End, PageUp) on the DOM element and call the same value function.
- With multiple thumbs (range slider), put a single track element in the group and pick the nearest thumb on press. If you add an element per thumb, the element areas change every time a thumb moves, and it is hard to tell which of overlapping thumbs was pressed.
- Overlay the DOM thumbs that handle focus and `aria-*` as siblings of the track and give them `pointer-events: none`. Update their position only when the value is decided (on release, on key press) to place them at the value. Then the DOM's `outline` draws the keyboard focus indicator.
- For a scrubber whose precision depends on how far the pointer is from the track, the value depends on the path. Instead of dividing `offset` by `rect`, add each `moved` event's `delta.x` multiplied by the precision at that moment. Give it `axis: 'both'`: with `'x'`, vertical drags scroll the page and `offset.y` stays 0.
- For a rotary dial, give the group `axis: 'both'` and compute the angle of `point` around the dial's center. The previous position of each `moved` is `point - delta`, so adding up the angle differences keeps the dial turning past a full rotation.
- For a dial limited to an arc (for example 270°), clamp the accumulated angle to that range. Ignore moves within a small radius of the center, where the angle jumps. For a tap on the arc, use the angle of `point`.
- For a 2D picker such as a color square, compute the value from `point` relative to `rect`, the absolute position, instead of from `offset`, so the value starts where you press.
- For a wheel picker, put the wheel element in a group with `axis: 'y'`. The drawing module follows `pointer.offset.y`, and on release computes where momentum stops, settles on an item, and `emit()`s that item. Share the item height through a rules file. Send taps on items and keyboard steps with `post()`, each with a counter.

### Swiping (card swipe, carousel)

- For cards inside a vertically scrolling page, use `axis: 'x'` so the page keeps scrolling vertically. Use `axis: 'either'` only when the card itself should follow vertical drags.
- On release, decide whether to swipe from `offset` and `velocity`. Set the threshold distance as a fraction of `rect.width`, and share this formula with the drawing module.

### Zooming in and out (image viewer, map)

- Give the group `pinch: true`. When a second pointer touches, the frame's `pinch` becomes `{ id, origin, center, scale }`. fullrate blocks the browser's page zoom on group elements, with or without `pinch`.
- When `pinch.id` changes, the drawing module treats it as a new pinch and remembers the image coordinate at `origin` and the scale at that moment. From then on, multiply that scale by `scale` and draw so the remembered image coordinate stays under `center`.
- Do not drag with `pointer.offset` while pinching, because the second pointer makes the first pointer's distance jump. If a pointer remains after the pinch ends, take the current position minus `pointer.offset` as the new reference point and continue dragging.
- On release, bring the scale back within the allowed range. Letting users zoom slightly past the range feels like a rubber band.
- A press during which a second pointer touched any element of the group is never a tap, with or without `pinch`, so it does not conflict with double-tap zoom.
- The 120Hz technique cannot know the distance between two pointers from scroll positions, so it reads touch events instead. As a result, pinch updates 60 times per second on iOS.
- Trackpad pinches arrive not as pointer input but as `wheel` events with `ctrlKey` set. The app receives and prevents these events, multiplies the scale into a running total, and sends that total with `post()`. Because `post()` keeps only the latest value, sending each step loses steps that arrive in the same frame.

### Taps, double-taps, and holds

- Decide a tap on `released` with `tap`. For a double-tap, compare the `at` and `point` of two taps on the main thread (for example within 300ms and 30px), then send the zoom point with a counter in `post()`. To tell a single tap from a double-tap, delay the single-tap action by that window and cancel it when the second tap arrives.
- For a hold, start a timer on `pressed`, and clear it on `released`, on `cancelled`, or when `offset` grows past your threshold. A hold must fire without new input, so use a timer instead of waiting for frames.
- A hold that doesn't move still ends with `tap: true` on `released`, followed by the browser's `click`. If the hold fired, the app ignores that tap and stops that `click` itself, for example with a flag the `click` handler checks.
- A group follows one pointer at a time; while one element is pressed, presses on the group's other elements are ignored. Buttons that must be pressed at the same time, such as drum pads, piano keys, or game controls, each need their own group.
- For nested gestures, such as a swipeable card whose image can be double-tapped and pinched, handle them all in one group with `pinch: true` and decide on release. A pinch is never a tap, and a press that exceeded the slop is a swipe.

### Sheets and drawers

- Do not build sheet and drawer dragging with fullrate. Apply scroll snap to a scroll area covering the screen and leave drag, momentum, snapping, and bounce to the browser.
- If the sheet's scroll area covers the screen, give the scroll area `pointer-events: none` and the sheet body `pointer-events: auto`, so presses outside the sheet reach the content below.
- A full-screen viewer dismissed by dragging down, like stories, is not a scroll-snap sheet, because there is nothing to scroll. Build it with a group (`axis: 'y'`), and draw the follow and spring-back in the drawing module.
- Read with `scrolls` and draw only what must follow the scroll position, such as the background receding as the sheet moves. Even if scroll events arrive at 60Hz, the position is read on the same clock as groups.
- Pulling further after fully expanding makes the bounce push the content up, leaving a gap below the sheet. Extend the sheet beyond the window by that margin and lengthen the scroll area by the same amount to fill the gap without changing the scroll distance.

### Drawing canvases and games

- In a paint app, the drawing module does not clear the canvas; it draws strokes on top. Connect all `moved` events that arrived in a frame so fast strokes do not break.
- In UI where state lives in the drawing module, like games, send values such as the score to the main thread with `emit()`; the main thread changes only DOM text.
- Place toolbars such as pen color as siblings of the group element. See the pitfalls below.

## Pitfalls

- **Buttons inside the element cannot be pressed.** On touch devices, the `scroll` driver overlays a transparent scroll area on top inside the group element. Children inside the element don't receive pointer events: a tap's `click` is forwarded to the child under the pointer, but `pointerdown` and the other pointer events go to the overlay. So place buttons that need their own press handling as siblings of the element. fullrate then also sets `isolation: isolate` on the element, so the overlay does not cover siblings.
- **An overlaid canvas or DOM intercepts input.** A canvas or DOM element overlaid on a group element receives the pointer first, and then input does not go through fullrate. Give the canvas and auxiliary DOM `pointer-events: none`.
- **Elements that do not render children cannot be added.** Adding elements like `canvas`, `img`, or `input` to a group throws an error. Wrap them in a `div` and add that.
- **Hide the canvas from assistive technology.** Give the canvas `aria-hidden="true"` and convey the same information through `aria-*` on DOM elements.
- **Hover stays while pressed.** Pointer capture leaves `:hover` on the pressed element. Do not apply hover styles while dragging.
- **Leave `touch-action` to fullrate.** The `pointer` driver sets a `touch-action` matching `axis` on the group element. On touch devices, the `scroll` driver leaves `touch-action` alone and receives input through the scroll area; on devices without touch, it sets `touch-action` like the `pointer` driver. So do not set `touch-action` on group elements yourself.
- **The screen update count stays at 60.** On Apple's WebKit, main-thread rAF runs 60 times per second. Check for 120FPS by counting how many times the drawing module draws. The web has no API that reports frames actually shown on screen.
- **iOS 16.0 to 16.3 lack `transferControlToOffscreen()`.** In that case, drawing happens on the main thread and stays at 60FPS. No error is thrown.
- **A canvas drawn in a worker can't be reused.** On Apple's WebKit the canvas is handed to a worker as `OffscreenCanvas`, and the browser won't let it be resized or handed off again. To replace the drawing target or recreate `Fullrate`, create a new canvas element. This only happens on Apple's WebKit, so check code that replaces the drawing target on an iPhone.
- **The package is ESM only.** There is no CommonJS build, so `require('fullrate')` fails. Import it with `import`, and set up test runners that load CommonJS to use ESM.
- **The type declarations require TypeScript 5.4 or later.** They use `NoInfer`, so type checking fails on 5.3 and earlier.

## What the module does not handle

- Physics: the app writes springs, momentum, and rubber bands in the drawing module. fullrate provides only positions, distances, velocities, and times.
- Multi-touch: a group receives one pointer and, with `pinch` on, a two-pointer pinch. Handle rotation and gestures with three or more fingers yourself.
- Keyboard and assistive technology: build focus, arrow keys, and `aria-*` on DOM elements yourself.
- Native scroll dragging: leave sheets and drawers to scroll snap; fullrate only reads the position.

## Verify on devices

- Unit tests cannot verify the refresh rate. Verify directly on an iPhone with a ProMotion display and a high-refresh-rate Android device.
- Expose the dev server on the same network (`--host` for Vite) and open that address on the phone.
- What to check:
  - How many times per second `onFrame` is called (close to 120 on an iPhone with a 120Hz display)
  - How many times per second the drawing module draws (close to 120 on the same device)
  - That a tap fires click on the element and a drag does not
  - That `cancelled` arrives when vertical scrolling or the back gesture interrupts a drag
- To compare, force `driver: 'pointer'` to show the same screen with the standard approach. The default for `driver` is `'auto'`.
- To try the worker drawing path without an iPhone, force `driver: 'scroll'` in desktop Chrome. Without a touch screen, input still arrives as pointer events, but the canvas is handed to the worker. Check drawing modules there for DOM use and for state that doesn't survive cloning.
