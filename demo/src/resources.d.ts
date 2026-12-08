import type api from './locales/en/api.json';
import type bottomSheet from './locales/en/bottom-sheet.json';
import type cardSwipe from './locales/en/card-swipe.json';
import type carousel from './locales/en/carousel.json';
import type colorPicker from './locales/en/color-picker.json';
import type common from './locales/en/common.json';
import type drawingCanvas from './locales/en/drawing-canvas.json';
import type game from './locales/en/game.json';
import type home from './locales/en/home.json';
import type imageViewer from './locales/en/image-viewer.json';
import type notchDial from './locales/en/notch-dial.json';
import type rangeSlider from './locales/en/range-slider.json';
import type scrubber from './locales/en/scrubber.json';
import type segmented from './locales/en/segmented.json';
import type slider from './locales/en/slider.json';
import type tabBar from './locales/en/tab-bar.json';
import type toggle from './locales/en/toggle.json';
import type usage from './locales/en/usage.json';
import type wheelPicker from './locales/en/wheel-picker.json';

interface Resources {
  common: typeof common;
  home: typeof home;
  usage: typeof usage;
  api: typeof api;
  'bottom-sheet': typeof bottomSheet;
  'card-swipe': typeof cardSwipe;
  carousel: typeof carousel;
  'color-picker': typeof colorPicker;
  'drawing-canvas': typeof drawingCanvas;
  game: typeof game;
  'image-viewer': typeof imageViewer;
  'notch-dial': typeof notchDial;
  'range-slider': typeof rangeSlider;
  scrubber: typeof scrubber;
  segmented: typeof segmented;
  slider: typeof slider;
  'tab-bar': typeof tabBar;
  toggle: typeof toggle;
  'wheel-picker': typeof wheelPicker;
}

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: Resources;
  }
}

export type { Resources };
