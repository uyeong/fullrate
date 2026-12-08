import { Fullrate } from 'fullrate';

import { withFps } from '../fps';
import { t } from '../i18n';

import './game.css';

import type { Showcase } from '../types';
import type { GameReport } from './game.draw';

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

// 게임 상태는 그리기 모듈(워커일 수 있다)에 있다. 메인 스레드는 그리기 모듈이 emit()한 점수를 받아 글자만 바꾼다.
const showcase: Showcase = {
  group: 'draw',
  order: 2,
  title: t('game:title'),
  summary: t('game:summary'),
  file: 'game',
  stage: 'game-stage',
  mount(stage, meter, driver) {
    const canvas = document.createElement('canvas');
    const pad = element('div', 'game-pad');
    const hud = element('div', 'game-hud');
    const score = element('span', 'game-score', t('game:score', { value: 0 }));
    const lives = element(
      'span',
      'game-lives',
      t('game:lives', { hearts: '●●●' }),
    );
    const best = element('span', 'game-best');
    const notice = element('div', 'game-notice');
    const heading = element('strong', '', t('game:heading'));
    const hint = element('span', '', t('game:hint'));
    hud.setAttribute('aria-live', 'polite');
    hud.append(score, lives, best);
    notice.append(heading, hint);
    stage.append(canvas, pad, hud, notice);
    const onMessage = (message: unknown) => {
      const report = message as GameReport;
      score.textContent = t('game:score', { value: report.score });
      lives.textContent = t('game:lives', {
        hearts: `${'●'.repeat(Math.max(0, report.lives))}${'○'.repeat(Math.max(0, 3 - report.lives))}`,
      });
      best.textContent =
        report.best > 0 ? t('game:best', { value: report.best }) : '';
      notice.hidden = report.phase === 'playing';
      if (report.phase === 'over') {
        heading.textContent = t('game:over', { count: report.score });
        hint.textContent = t('game:restart');
      }
    };
    const onFrame = () => meter.frame();
    const fullrate = new Fullrate({
      driver,
      groups: { pad: { axis: 'both', elements: [pad], onFrame } },
      view: {
        canvas,
        data: { fps: t('fps') },
        load: async () => withFps((await import('./game.draw')).view),
        worker: () =>
          new Worker(new URL('../workers/game.worker.ts', import.meta.url), {
            type: 'module',
          }),
        onMessage,
      },
    });
    meter.driver(fullrate.driver);
    return () => {
      fullrate.destroy();
    };
  },
};

export { showcase };
