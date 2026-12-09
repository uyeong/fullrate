# Changelog

A Korean version is in [CHANGELOG.ko.md](./CHANGELOG.ko.md).

This project follows [Semantic Versioning](https://semver.org/). Before 1.0.0, the public API may change when the middle number goes up (from 0.1.0 to 0.2.0).

## 0.1.4 - 2026-12-09

### Added

- `defineView` takes the message type as a third type parameter, and `emit()` and `view.onMessage` use that type.
- Unknown setting keys are ignored with a console warning.

### Fixed

- A pointer on another group's element no longer counts as a second pointer, so taps stay taps and no pinch appears across groups. A second pointer on any element of the same group makes the press a non-tap, with or without `pinch`, on both drivers.
- Removing an element that the second pointer is pressing ends the pinch right away.
- Removing a group or destroying `Fullrate` during a press delivers `cancelled` right away. `destroy()` finishes cleanup even if the app calls `post()` on that `cancelled`.
- An `onFrame` listener that throws is logged and no longer stops all input. Each listener gets its own copy of the frame.
- After a drag, the `pointer` driver blocks only clicks on the dragged element or the elements that contain it.
- With the `scroll` driver:
  - Lifting the second finger no longer ends the first finger's press.
  - Scrolling on the axis an element doesn't use goes to the page, and the press ends with `cancelled` when the page takes over.
  - The release position comes from the touch event, so it matches where the finger lifted.
  - Two-finger page zoom is blocked on group elements regardless of `pinch`, including two fingers on different groups.
  - Tap clicks keep the `detail` and coordinates of the browser's click, and a mouse tap still clicks after `group(name).configure()` during the press. Focus from a mouse press goes to the element instead of the hidden overlay.
  - `displayHz` and `samplesPerFrame` changed at runtime apply to the read interval.
- Adding or removing an element, group, or scroll area redraws right away with the updated `layout`.
- `setView()` keeps the current drawing when the new settings are invalid or `worker()` fails, and rejects a canvas that was handed to a worker.
- Errors thrown by the drawing module's `setup()`, `frame()`, `resize()`, or `destroy()` are logged with a `fullrate:` prefix, and drawing and cleanup go on. A worker that never calls `serveView()` is ended one second after `destroy()`.
- Values passed to `emit()` are copied on the main thread too, so values that can't be cloned throw on both paths.

### Changed

- Invalid settings and arguments now throw with a message that says what is wrong. This covers non-object settings, non-function callbacks, `elements` that isn't an array (with an `Array.from()` hint for a `NodeList`), invalid or duplicate ids (`0` and `'0'` are the same id), an element already in another group, non-string names, a `boost` or `pinch` that isn't a boolean, a `samplesPerFrame` or `history.capacity` that isn't a whole number, and methods on a destroyed `Fullrate` or a removed handle. Settings whose value is `undefined` count as not given.
- The published package no longer includes a source map.

### Documentation

- The agent skill now covers what fullrate provides, how to use it, and the API, and points to the demo's examples with their source code.
- Every public type and field in the type declarations has a description.

## 0.1.3 - 2026-12-08

### Fixed

- An `axis` other than `'x'`, `'y'`, `'both'`, or `'either'` on a group or element now throws a `RangeError`. Previously, input silently stopped working.
- When `view.load` fails, fullrate now logs what failed to the console.
- Setting errors now quote string values so they read differently from numbers (for example, `'120'`).

### Documentation

- Documented that a group's `configure()` also changes `pinch`.
- Added descriptions to public types and fields that had none (`Lock`, `Point`, `Controller`, `DriverKind`, `ViewContext.dpr`, and others).
- Documented in the README and the skill that the package is ESM only.
- Narrowed the skill's `isolation: isolate` note to touch devices, and fixed the 2D context type in its example.
- Explained `skills-lock.json` in the README, and moved the development and release guide to CONTRIBUTING.md.
- The changelog is now kept in English (`CHANGELOG.md`) and Korean (`CHANGELOG.ko.md`).

## 0.1.2 - 2026-12-08

### Changed

- Error messages and type declaration docs (JSDoc) are now in English. Added docs to `Fullrate` methods and setting fields that had none.
- The package `description` is now in English.
- The agent skill `SKILL.md` is now in English, and a Korean version `SKILL.ko.md` ships with it.

### Documentation

- Documented in the README and the skill that TypeScript 5.4 or later is required.
- Added to the skill how to handle `event.id` and how to pick the nearest of several elements.
- Filled in the missing `import` and variable definitions in README examples, and changed links to repository documents to GitHub URLs.

## 0.1.1 - 2026-12-08

### Documentation

- Added to the README install section how to link the skill to a coding agent with `npx skills sync`.

## 0.1.0 - 2026-12-08

First public release.

### Added

- Groups and events: register elements to drag in a group, and fullrate calls `onFrame` at the display refresh rate while the pointer is down. The events are `pressed`, `moved`, `released`, and `cancelled`, and they provide the position, distance moved, velocity, whether it was a tap, and the element's rect at press time.
- Two input approaches: on Apple's WebKit, input is read through a scroll area, up to 120 times a second on iOS 16.4 and later. Other browsers use pointer events. The `driver` setting can force either one.
- Pinch: set `pinch: true` on a group, and `Frame.pinch` provides the midpoint and scale of two pointers.
- Drawing module: draw on a canvas with the `view` setting, `defineView`, and `serveView`. On Apple's WebKit it draws on `OffscreenCanvas` in a worker; in other browsers and on iOS 16.0 to 16.3, it draws on the main thread. The drawing code is the same either way.
- Reading scroll position: the `scrolls` setting reads the position of scrolling that the browser drives.
- Agent skill: the package includes `skills/fullrate/SKILL.md`. Link it to a coding agent with `npx skills sync`.
