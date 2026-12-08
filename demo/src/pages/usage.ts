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
fullrate.group('tabs').configure({ axis: 'both' }); // 다음 pressed 이벤트부터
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
    return animating; // true면 입력이 없어도 다음 프레임에 다시 호출한다
  },
  resize: (state, { width, height, dpr }) => {},
  // 선택. Fullrate를 없애거나 그리기 대상을 바꿀 때 호출한다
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
      <p class="lead">fullrate에 오신 것을 환영합니다. 이 라이브러리는 120Hz 화면의 iPhone에서도 네이티브 앱처럼 포인터를 부드럽게 따라가는 UI를 만들 수 있도록 도와줍니다. 선언만 하세요. 나머지는 간단합니다.</p>

      <h2>선언</h2>
      <p>끌 요소를 그룹으로 묶어 선언합니다. 탭 바처럼 버튼마다 요소를 두는 UI도, 바텀 시트처럼 요소 하나만 쓰는 UI도 그룹 하나로 다룹니다. 그룹 하나는 포인터 하나만 받고, <code>pinch</code>를 켜면 두 번째 포인터를 핀치로 받습니다.</p>
      ${block(DECLARE)}

      <h2>프레임과 이벤트</h2>
      <p>fullrate는 누르는 동안 화면 주사율에 맞춰 <code>onFrame</code>을 호출하고, 손을 뗀 뒤에도 <code>idleMs</code> 동안 더 호출합니다. <code>onFrame</code>은 직전 호출 뒤에 발생한 이벤트 목록(<code>events</code>)과 지금 누르고 있는 요소의 상태(<code>pointer</code>)를 받습니다.</p>
      <div class="table-scroll"><table>
        <thead><tr><th>이벤트</th><th>뜻</th><th>더 제공하는 값</th></tr></thead>
        <tbody>
          <tr><td><code>pressed</code></td><td>누름</td><td></td></tr>
          <tr><td><code>moved</code></td><td>포인터 위치가 바뀔 때마다 발생</td><td><code>delta</code>: 직전 이벤트 뒤로 움직인 거리</td></tr>
          <tr><td><code>released</code></td><td>손을 뗌</td><td><code>velocity</code>, <code>lock</code>, <code>tap</code></td></tr>
          <tr><td><code>cancelled</code></td><td>브라우저나 다른 제스처가 입력을 가져감</td><td><code>velocity</code>, <code>lock</code></td></tr>
        </tbody>
      </table></div>
      <p>모든 이벤트는 <code>id</code>, <code>point</code>(뷰포트 기준 위치), <code>offset</code>(누른 뒤로 움직인 거리), <code>at</code>(일어난 시각), <code>rect</code>(누른 시점의 요소 위치와 크기)를 제공합니다. 프레임의 <code>pointer</code>도 같은 <code>rect</code>를 제공합니다. 끌고 난 뒤에는 요소가 <code>click</code>되지 않습니다. 탭일 때에만 <code>click</code>이 발생합니다.</p>

      <h2>실행 중에 바꾸기</h2>
      <p>메서드에는 처음 선언할 때와 같은 형태의 값을 넘깁니다. 예를 들어 <code>addGroup(name, config)</code>의 <code>config</code>는 <code>groups[name]</code>에 쓰는 값과 같습니다. 축과 슬롭처럼 판정에 쓰는 값은 다음 <code>pressed</code> 이벤트부터 적용됩니다.</p>
      ${block(METHODS)}

      <h2>그리기</h2>
      <p>캔버스에 그릴 때는 <code>view</code>를 함께 선언합니다. 그리기 모듈은 Apple의 WebKit에서는 워커의 <code>OffscreenCanvas</code>에서, 그 밖에서는 메인 스레드에서 돕니다. 두 곳에서 같은 코드가 돕니다. 워커 파일은 번들러가 찾을 수 있게 앱이 직접 만듭니다.</p>
      <p>그리기 모듈이 받는 위치는 모두 캔버스 기준입니다. <code>layout</code>은 그룹 요소의 영역을 담습니다. 그래서 앱이 요소 위치를 직접 재어 보내지 않아도 됩니다. 그리기 모듈은 <code>emit()</code>으로 메인 스레드에 값을 보내고, 메인 스레드는 <code>onMessage</code>로 받습니다.</p>
      ${block(VIEW)}

      <h2>설정과 메서드</h2>
      <p>모든 설정 옵션과 기본값, 메서드, 이벤트 필드는 <a href="#/api">API</a>를 참고합니다.</p>

      <h2>지원 환경</h2>
      <p>120Hz 기법은 iOS 16.4 이상부터, 표준 방식은 데스크톱의 최신 브라우저, iOS 16.0 이상, Android 9.0 이상을 지원합니다. iOS 16.0~16.3에서는 입력만 120Hz로 읽고, <code>transferControlToOffscreen</code>이 없어 그리기는 메인 스레드에서 60FPS로 합니다.</p>
    `;
    root.append(doc);
    return () => {};
  },
};

export { usage };
