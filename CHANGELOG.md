# Changelog

A Korean version is in [CHANGELOG.ko.md](./CHANGELOG.ko.md).

This project follows [Semantic Versioning](https://semver.org/). Before 1.0.0, the public API may change when the middle number goes up (from 0.1.0 to 0.2.0).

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
