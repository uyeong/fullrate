import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import {
  COUNT,
  RADIUS,
  ROW,
  indexAt,
  label,
  motionAt,
  rubber,
  unrubber,
} from './wheel-picker.draw';
import './wheel-picker.css';

import type { Showcase } from '../types';
import type { WheelPickerData } from './wheel-picker.draw';
import type { Frame, Rect } from 'fullrate';

// 탭 한 번에 항목으로 가는 스프링의 세기
const SNAP = 18;
// 빠르게 던졌을 때 감속하는 세기. 작을수록 멀리 간다.
const GLIDE = 3.5;
// 이 속도(초당 CSS 픽셀)부터 GLIDE를 다 쓴다.
const FAST = 1600;
// 끝을 넘은 자리에서 끝 항목으로 돌아올 때 쓰는 스프링 세기. SNAP보다 단단해 빨리 제자리를 잡는다.
const EDGE = 24;
// 끝 너머로 튕겼을 때 끝을 지나치는 최대 거리(CSS 픽셀)
const BOUNCE = 30;
// 누를 때 휠이 이보다 빠르게 돌고 있었으면, 그 탭은 항목 선택이 아니라 멈춤으로 본다.
const MOVING = 40;
const INITIAL = 9;
// 휠을 세로로 끌어 시각을 고른다. 손을 떼면 속도로 멈출 자리를 내다보고 감속하다가 항목에 맞춰 선다.
const showcase: Showcase = {
  group: '값 조절',
  order: 3,
  title: '휠 피커',
  summary:
    '세로로 끌어 시각을 고르는 휠 피커다. 손을 떼면 그 순간의 속도로 멈출 자리를 계산하고, 감속하다가 항목 하나에 맞춰 선다. 움직이는 도중에 누르면 그 자리에서 멈추고, 항목을 탭하면 그 항목까지 돈다.',
  file: 'wheel-picker',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const readout = document.createElement('p');
    const value = document.createElement('strong');
    const wheel = document.createElement('div');
    const start = INITIAL * ROW;
    const data: WheelPickerData = {
      area: { x: 0, y: 0, width: 0, height: 0 },
      base: start,
      motion: { from: start, to: start, velocity: 0, start: 0, omega: SNAP },
    };
    let rect: Rect | null = null;
    let moving = false;
    readout.className = 'wheel-picker-readout';
    readout.append('선택한 시각', value);
    wheel.className = 'wheel-picker';
    wheel.tabIndex = 0;
    wheel.setAttribute('role', 'slider');
    wheel.setAttribute('aria-label', '시');
    wheel.setAttribute('aria-valuemin', '0');
    wheel.setAttribute('aria-valuemax', String(COUNT - 1));
    stage.append(canvas, readout, wheel);
    const show = (index: number) => {
      value.textContent = `${label(index)}시`;
      wheel.setAttribute('aria-valuenow', String(index));
    };
    const settle = (
      from: number,
      velocity: number,
      target: number,
      omega: number,
      at: number,
    ) => {
      data.motion = { from, to: target * ROW, velocity, start: at, omega };
      show(target);
      fullrate.post(data);
    };
    const measure = () => {
      const origin = stage.getBoundingClientRect();
      const box = wheel.getBoundingClientRect();
      data.area = {
        x: box.left - origin.left,
        y: box.top - origin.top,
        width: box.width,
        height: box.height,
      };
    };
    // 휠은 원통이라 화면의 높이와 원통 위의 거리가 다르다. 탭한 높이를 원통 위의 거리로 되돌린다.
    const tappedIndex = (position: number, y: number) => {
      const box = rect ?? wheel.getBoundingClientRect();
      const ratio = (y - (box.y + box.height / 2)) / RADIUS;
      return indexAt(
        position + RADIUS * Math.asin(Math.max(-1, Math.min(1, ratio))),
      );
    };
    const onFrame = ({ events, pointer }: Frame) => {
      meter.frame();
      for (const event of events) {
        if (event.kind === 'pressed') {
          const current = motionAt(data.motion, event.at);
          rect = event.rect;
          moving = Math.abs(current.velocity) > MOVING;
          data.base = unrubber(current.position);
          data.motion = {
            ...data.motion,
            from: current.position,
            to: current.position,
            velocity: 0,
            start: event.at,
          };
          fullrate.post(data);
          continue;
        }
        if (event.kind === 'moved') {
          continue;
        }
        const position = rubber(data.base - event.offset.y);
        if (event.kind === 'released' && event.tap) {
          const target = moving
            ? indexAt(position)
            : tappedIndex(position, event.point.y);
          settle(position, 0, target, SNAP, event.at);
          continue;
        }
        // 끝을 넘은 채 손을 떼면 바깥으로 향하던 속도는 버리고, 끝 항목으로 단단한 스프링으로 돌아온다.
        if (position < 0 || position > (COUNT - 1) * ROW) {
          const inward =
            position < 0
              ? Math.max(0, -event.velocity.y)
              : Math.min(0, -event.velocity.y);
          settle(
            position,
            inward,
            position < 0 ? 0 : COUNT - 1,
            EDGE,
            event.at,
          );
          continue;
        }
        const velocity = -event.velocity.y;
        const omega =
          SNAP - (SNAP - GLIDE) * Math.min(1, Math.abs(velocity) / FAST);
        // 임계 감쇠 스프링은 velocity / omega만큼 앞에서 멈추면 감속만 하고 되돌지 않는다.
        // 그 자리에서 가장 가까운 항목을 고르면, 감속하다가 그 항목에 맞춰 서는 움직임이 된다.
        const projected = position + velocity / omega;
        const last = (COUNT - 1) * ROW;
        if (projected < 0 || projected > last) {
          // 끝 너머로 튕기면 끝 항목을 목표로 단단한 스프링을 쓴다. 속도에 상한을 둬,
          // 끝을 BOUNCE만큼만 지나쳤다가 바로 제자리를 잡게 한다.
          const target = projected < 0 ? 0 : COUNT - 1;
          const distance = Math.abs(target * ROW - position);
          const limit = EDGE * distance + EDGE * Math.E * BOUNCE;
          const capped = Math.max(-limit, Math.min(limit, velocity));
          settle(position, capped, target, EDGE, event.at);
          continue;
        }
        settle(position, velocity, indexAt(projected), omega, event.at);
      }
      if (pointer) {
        show(indexAt(rubber(data.base - pointer.offset.y)));
      }
    };
    const onKey = (event: KeyboardEvent) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) {
        return;
      }
      event.preventDefault();
      const now = performance.now();
      const current = motionAt(data.motion, now);
      const target = indexAt(data.motion.to + step * ROW);
      settle(current.position, current.velocity, target, SNAP, now);
    };
    const fullrate = new Fullrate({
      driver,
      groups: { wheel: { axis: 'y', elements: [wheel], onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./wheel-picker.draw')).view),
        worker: () =>
          new Worker(
            new URL('../workers/wheel-picker.worker.ts', import.meta.url),
            { type: 'module' },
          ),
      },
    });
    const observer = new ResizeObserver(() => {
      measure();
      fullrate.post(data);
    });
    meter.driver(fullrate.driver);
    wheel.addEventListener('keydown', onKey);
    observer.observe(stage);
    measure();
    show(INITIAL);
    fullrate.post(data);
    return () => {
      wheel.removeEventListener('keydown', onKey);
      observer.disconnect();
      fullrate.destroy();
    };
  },
};

export { showcase };
