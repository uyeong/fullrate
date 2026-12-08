import { highlight } from '../highlight';

import type { Page } from '../types';

const block = (code: string) =>
  `<pre><code class="hljs">${highlight(code.trim())}</code></pre>`;
const DECLARE = `
import { Fullrate } from 'fullrate';

const fullrate = new Fullrate({
  groups: {
    tabs: {
      axis: 'x',
      elements: [homeEl, { element: searchEl, id: 'search', axis: 'both' }],
      onFrame: ({ events, pointer }) => {
        for (const event of events) {
          if (event.kind === 'released' && event.tap) {
            select(event.id);
          }
        }
        if (pointer) {
          moveThumb(pointer.offset.x);
        }
      },
    },
  },
});
`;
const METHODS = `
fullrate.addGroup('sheet', { axis: 'y', elements: [sheetEl], onFrame });
fullrate.group('tabs').add({ element: newTabEl, id: 'new' });
fullrate.group('tabs').remove(newTabEl);
fullrate.group('tabs').configure({ axis: 'both' }); // 다음 누르기부터
fullrate.configure({ tapSlop: 20 });
fullrate.removeGroup('sheet');
fullrate.destroy();
`;
const VIEW = `
// main.ts
const fullrate = new Fullrate({
  groups: { tabs: { axis: 'x', elements: tabEls } },
  view: {
    canvas,
    load: async () => (await import('./draw')).view,
    worker: () =>
      new Worker(new URL('./draw.worker.ts', import.meta.url), { type: 'module' }),
    onMessage: (message) => showScore(message), // 그리기 모듈이 emit한 값
    data: { selected: 0 }, // 처음 그릴 때 넘길 값
  },
});
fullrate.post({ selected: 2 }); // 값을 바꿔 보낸다. 보낼 때 복제한다

// draw.ts
export const view = defineView({
  setup: ({ canvas, width, height, dpr, emit }) => ({ ctx: canvas.getContext('2d'), emit }),
  frame: (state, { now, frames, layout, data }) => {
    const tabs = frames.tabs; // 그룹 이름으로 꺼낸다. 모든 그룹이 늘 들어 있다
    const home = layout.tabs.home; // 요소의 영역(캔버스 기준)
    // ...그리기
    return animating; // true면 입력이 없어도 다음 프레임에 다시 부른다
  },
  resize: (state, { width, height, dpr }) => {},
  // 선택. Fullrate를 없애거나 그리기 대상을 바꿀 때 부른다
  destroy: (state) => {},
});

// draw.worker.ts
import { serveView } from 'fullrate';
import { view } from './draw';
serveView(view);
`;
const usage: Page = {
  title: '사용법',
  mount(root) {
    const doc = document.createElement('article');
    doc.className = 'doc';
    doc.innerHTML = `
      <h1>사용법</h1>
      <p class="lead">필요한 것은 모두 만들 때 선언한다. 메서드는 나중에 더하거나 실행 중에 바꿀 때만 쓴다.</p>

      <h2>선언으로 시작한다</h2>
      <p>끌 요소를 그룹으로 묶어 선언한다. 탭 바처럼 버튼마다 요소를 두는 UI도, 바텀 시트처럼 요소 하나만 쓰는 UI도 그룹 하나로 다룬다. 그룹 하나는 손가락 하나만 받는다.</p>
      ${block(DECLARE)}

      <h2>프레임과 이벤트</h2>
      <p><code>onFrame</code>은 누르는 동안 화면 주사율에 맞춰 불리고, 손을 뗀 뒤에도 <code>idleMs</code> 동안 더 불린다. 프레임은 지난 프레임 뒤에 쌓인 이벤트와 지금 누르고 있는 요소의 상태를 함께 담는다.</p>
      <div class="table-scroll"><table>
        <thead><tr><th>이벤트</th><th>뜻</th><th>더 담는 값</th></tr></thead>
        <tbody>
          <tr><td><code>pressed</code></td><td>누름</td><td></td></tr>
          <tr><td><code>moved</code></td><td>위치가 바뀐 샘플마다 하나</td><td><code>delta</code>: 직전 이벤트 뒤로 움직인 거리</td></tr>
          <tr><td><code>released</code></td><td>손을 뗌</td><td><code>velocity</code>, <code>lock</code>, <code>tap</code></td></tr>
          <tr><td><code>cancelled</code></td><td>브라우저나 다른 제스처가 입력을 가져감</td><td><code>velocity</code>, <code>lock</code></td></tr>
        </tbody>
      </table></div>
      <p>모든 이벤트는 <code>id</code>, <code>point</code>(뷰포트 기준 위치), <code>offset</code>(누른 뒤로 움직인 거리), <code>at</code>(일어난 시각), <code>rect</code>(누른 시점의 요소 위치와 크기)를 담는다. 프레임의 <code>pointer</code>도 같은 <code>rect</code>를 담는다. 끈 뒤에는 요소에 click이 가지 않고, 탭이면 간다.</p>

      <h2>실행 중에 바꾼다</h2>
      <p>메서드가 받는 값은 선언의 같은 자리와 모양이 같다. 축과 슬롭처럼 판정에 쓰는 값은 다음 누르기부터 적용한다.</p>
      ${block(METHODS)}

      <h2>그린다</h2>
      <p>캔버스에 그릴 때는 <code>view</code>를 함께 선언한다. 그리기 모듈은 Apple의 WebKit에서는 워커의 OffscreenCanvas에서, 그 밖에서는 메인 스레드에서 돈다. 두 곳에서 같은 코드가 돈다. 워커 파일은 번들러가 찾을 수 있게 앱이 직접 만든다.</p>
      <p>그리기 모듈이 받는 위치는 모두 캔버스 기준이다. <code>layout</code>은 그룹 요소의 영역을 담아, 앱이 요소 위치를 직접 재어 보내지 않아도 된다. 그리기 모듈은 <code>emit()</code>으로 메인 스레드에 값을 보내고, 메인 스레드는 <code>onMessage</code>로 받는다.</p>
      ${block(VIEW)}

      <h2>설정</h2>
      <div class="table-scroll"><table>
        <thead><tr><th>이름</th><th>기본값</th><th>뜻</th></tr></thead>
        <tbody>
          <tr><td><code>driver</code></td><td><code>'auto'</code></td><td>환경을 보고 <code>'scroll'</code>과 <code>'pointer'</code> 가운데 고른다. 실행 중에는 바꿀 수 없다</td></tr>
          <tr><td><code>tapSlop</code></td><td><code>10</code></td><td>탭으로 보는 거리(CSS 픽셀)</td></tr>
          <tr><td><code>idleMs</code></td><td><code>400</code></td><td>손을 뗀 뒤 프레임을 더 보내는 시간</td></tr>
          <tr><td><code>displayHz</code></td><td><code>120</code></td><td>목표 화면 주사율(<code>scroll</code> 드라이버)</td></tr>
          <tr><td><code>samplesPerFrame</code></td><td><code>2</code></td><td>한 프레임에 입력을 읽는 횟수(<code>scroll</code> 드라이버)</td></tr>
          <tr><td><code>leadMs</code></td><td><code>1</code></td><td>vsync보다 먼저 읽는 여유 시간(<code>scroll</code> 드라이버)</td></tr>
          <tr><td><code>boost</code></td><td><code>true</code></td><td>화면 주사율을 120Hz로 유지하는 숨긴 스크롤(<code>scroll</code> 드라이버)</td></tr>
          <tr><td><code>history</code></td><td><code>{ capacity: 32, velocityWindowMs: 80 }</code></td><td>속도 계산에 쓰는 샘플 수와 시간 범위</td></tr>
        </tbody>
      </table></div>

      <h2>지원 환경</h2>
      <p>데스크톱은 최신 브라우저, iOS는 16.0 이상, Android는 9.0 이상을 지원한다. iOS 16.0~16.3에는 <code>transferControlToOffscreen</code>이 없어 메인 스레드에서 그린다.</p>
    `;
    root.append(doc);
    return () => {};
  },
};

export { usage };
