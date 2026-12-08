import { Fullrate } from 'fullrate';

import { withFps } from '../fps';

import './game.css';

import type { Showcase } from '../types';
import type { GameData, GameReport } from './game.draw';

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// 게임 상태는 그리기 모듈(워커일 수 있다)에 있다. 메인 스레드는 BroadcastChannel로 점수를 받아 글자만 바꾼다.
const showcase: Showcase = {
  group: '그리기',
  order: 2,
  title: '게임',
  summary:
    '받기를 끌어 흘러 다니는 빛 알갱이를 모으고 붉은 불꽃을 피한다. 게임 루프는 그리기 모듈에서 돌고, 손가락을 따라가는 받기와 알갱이를 모두 캔버스에 그린다. 탭하면 시작한다.',
  file: 'game',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = element('div', 'game-pad');
    const hud = element('div', 'game-hud');
    const score = element('span', 'game-score', '0점');
    const lives = element('span', 'game-lives', '목숨 ●●●');
    const best = element('span', 'game-best');
    const notice = element('div', 'game-notice');
    const heading = element('strong', '', '빛 모으기');
    const hint = element(
      'span',
      '',
      '노란 빛을 모으고 붉은 불꽃은 피한다. 탭하면 시작한다.',
    );
    // 같은 페이지를 여러 탭에서 열어도 섞이지 않게 이름을 마운트마다 새로 정한다.
    const name = `fullrate-game-${Math.random().toString(36).slice(2)}`;
    const channel = new BroadcastChannel(name);
    const data: GameData = { channel: name };
    hud.setAttribute('aria-live', 'polite');
    hud.append(score, lives, best);
    notice.append(heading, hint);
    stage.classList.add('game-stage');
    stage.append(canvas, pad, hud, notice);
    channel.onmessage = ({ data: report }: MessageEvent<GameReport>) => {
      score.textContent = `${report.score}점`;
      lives.textContent = `목숨 ${'●'.repeat(Math.max(0, report.lives))}${'○'.repeat(Math.max(0, 3 - report.lives))}`;
      best.textContent = report.best > 0 ? `최고 ${report.best}점` : '';
      notice.hidden = report.phase === 'playing';
      if (report.phase === 'over') {
        heading.textContent = `${report.score}점을 모았다`;
        hint.textContent = '탭하면 다시 시작한다.';
      }
    };
    const onFrame = () => meter.frame();
    const fullrate = new Fullrate({
      driver,
      groups: { pad: { axis: 'both', elements: [pad], onFrame } },
      view: {
        canvas,
        // withFps는 데모 계기판이다. 그린 횟수를 캔버스 구석에 그린다.
        load: async () => withFps((await import('./game.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/game.worker.ts', import.meta.url), {
            type: 'module',
          }),
      },
    });
    meter.driver(fullrate.driver);
    fullrate.post(data);
    return () => {
      channel.close();
      fullrate.destroy();
      stage.classList.remove('game-stage');
    };
  },
};

export { showcase };
