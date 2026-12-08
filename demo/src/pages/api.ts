import type { Page } from '../types';

type Row = string[];

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (text: string) =>
  escape(text).replace(/`([^`]+)`/g, '<code>$1</code>');

function table(head: Row, rows: Row[]) {
  const cells = (row: Row, tag: string) =>
    row.map((cell) => `<${tag}>${inline(cell)}</${tag}>`).join('');
  return `<div class="table-scroll"><table>
    <thead><tr>${cells(head, 'th')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function section(id: string, title: string, body: string) {
  return `<h2 id="${id}">${title}</h2>${body}`;
}

const p = (text: string) => `<p>${inline(text)}</p>`;
const SETTINGS = table(
  ['이름', '타입', '기본값', '설명'],
  [
    [
      '`driver`',
      "`'auto' | 'scroll' | 'pointer'`",
      "`'auto'`",
      '입력과 그리기 방식. `auto`면 Apple의 WebKit에서 `scroll`, 그 밖에서 `pointer`. 실행 중 변경 불가',
    ],
    [
      '`tapSlop`',
      '`number`',
      '`10`',
      '탭으로 보는 거리(CSS 픽셀). `axis: either`에서는 축을 잠그는 거리',
    ],
    ['`idleMs`', '`number`', '`400`', '손을 뗀 뒤 프레임을 더 보내는 시간(ms)'],
    [
      '`displayHz`',
      '`number`',
      '`120`',
      '목표 화면 주사율. `scroll` 드라이버의 읽기 간격 계산',
    ],
    [
      '`samplesPerFrame`',
      '`number`',
      '`2`',
      '한 프레임에 입력을 읽는 횟수. `scroll` 드라이버 전용',
    ],
    [
      '`leadMs`',
      '`number`',
      '`1`',
      'vsync보다 먼저 읽는 여유 시간(ms). `scroll` 드라이버 전용',
    ],
    [
      '`boost`',
      '`boolean`',
      '`true`',
      '누르는 동안 화면 주사율을 120Hz로 유지하는 숨긴 스크롤. `scroll` 드라이버 전용',
    ],
    ['`history.capacity`', '`number`', '`32`', '속도 계산에 쓰는 샘플 수'],
    [
      '`history.velocityWindowMs`',
      '`number`',
      '`80`',
      '속도를 계산하는 시간 범위(ms)',
    ],
    ['`groups`', '`Record<string, GroupConfig>`', '`{}`', '이름마다 그룹 하나'],
    [
      '`scrolls`',
      '`Record<string, ScrollConfig>`',
      '`{}`',
      '이름마다 읽을 스크롤 영역 하나',
    ],
    ['`view`', '`ViewConfig`', '없음', '그리기 대상'],
  ],
);
const GROUP = table(
  ['이름', '타입', '기본값', '설명'],
  [
    [
      '`axis`',
      "`'x' | 'y' | 'both' | 'either'`",
      "`'both'`",
      '받을 축. `either`는 `tapSlop`을 처음 넘을 때 더 많이 움직인 축 하나로 잠금',
    ],
    [
      '`elements`',
      '`ElementEntry[]`',
      '`[]`',
      '그룹에 넣을 요소. 요소 그대로 또는 `{ element, id, axis }`',
    ],
    ['`onFrame`', '`(frame: Frame) => void`', '없음', '프레임 리스너'],
  ],
);
const ELEMENT = table(
  ['이름', '타입', '기본값', '설명'],
  [
    [
      '`element`',
      '`HTMLElement`',
      '필수',
      '끌 요소. `canvas`, `img`, `input` 불가',
    ],
    [
      '`id`',
      '`string | number`',
      '넣은 순서(0부터)',
      '이벤트의 `id`와 그리기 모듈 `layout`의 키',
    ],
    ['`axis`', '`Axis`', '그룹의 `axis`', '이 요소만 다른 축을 받을 때'],
  ],
);
const SCROLL = table(
  ['이름', '타입', '기본값', '설명'],
  [
    ['`element`', '`HTMLElement`', '필수', '위치를 읽을 스크롤 영역'],
    [
      '`onFrame`',
      '`(frame: ScrollFrame) => void`',
      '없음',
      '스크롤 프레임 리스너',
    ],
  ],
);
const VIEW = table(
  ['이름', '타입', '기본값', '설명'],
  [
    ['`canvas`', '`HTMLCanvasElement`', '필수', '그릴 캔버스'],
    [
      '`load`',
      '`() => Promise<ViewSpec>`',
      '필수',
      '메인 스레드에서 그릴 때 그리기 모듈을 가져오는 함수',
    ],
    [
      '`worker`',
      '`() => Worker`',
      '없음',
      '워커에서 그릴 때 워커를 만드는 함수. 없으면 늘 메인 스레드',
    ],
    [
      '`onMessage`',
      '`(message: unknown) => void`',
      '없음',
      '그리기 모듈이 `emit()`한 값을 받는 함수',
    ],
    ['`data`', '`Data`', '없음', '처음 그릴 때 넘길 값. `post()`와 같은 타입'],
  ],
);
const FULLRATE = table(
  ['메서드', '반환값', '설명'],
  [
    ['`group(name)`', '`ControllerGroup`', '이름으로 그룹 찾기. 없으면 오류'],
    [
      '`addGroup(name, config?)`',
      '`ControllerGroup`',
      '그룹 더하기. `config`는 `groups[name]`과 같은 모양. 같은 이름이면 오류',
    ],
    ['`removeGroup(name)`', '없음', '그룹 없애기. 없는 이름이면 오류'],
    [
      '`scroll(name)`',
      '`ScrollSource`',
      '이름으로 스크롤 영역 찾기. 없으면 오류',
    ],
    [
      '`addScroll(name, config)`',
      '`ScrollSource`',
      '스크롤 영역 더하기. `config`는 `scrolls[name]`과 같은 모양. 같은 이름이면 오류',
    ],
    ['`removeScroll(name)`', '없음', '스크롤 영역 없애기. 없는 이름이면 오류'],
    [
      '`configure(settings)`',
      '없음',
      '설정 바꾸기. `driver`를 넣으면 `TypeError`. 판정 값은 다음 `pressed` 이벤트부터',
    ],
    [
      '`setView(config | null)`',
      '없음',
      '그리기 대상 정하기나 바꾸기. `null`이면 그만 그림',
    ],
    [
      '`post(data)`',
      '없음',
      '그리기 모듈에 앱 상태 보내기. 보낼 때 복제. 그리기 대상이 없으면 오류',
    ],
    ['`destroy()`', '없음', '그룹, 스크롤 영역, 그리기를 모두 정리'],
  ],
);
const CONTROLLER_GROUP = table(
  ['메서드', '반환값', '설명'],
  [
    [
      '`add(entry)`',
      '`Controller`',
      '요소 더하기. `entry`는 `elements`의 항목과 같은 모양. 이미 넣은 요소면 오류',
    ],
    [
      '`remove(element)`',
      '없음',
      '요소 빼기. 누르는 중이면 `cancelled`를 알림. 없는 요소면 오류',
    ],
    ['`configure({ axis })`', '없음', '축 바꾸기. 다음 `pressed` 이벤트부터'],
    [
      '`onFrame(listener)`',
      '`() => void`',
      '프레임 리스너 더하기. 반환값인 함수를 호출하면 그만 받기',
    ],
  ],
);
const EVENTS = table(
  ['이벤트', '때', '더 담는 값'],
  [
    ['`pressed`', '누름', ''],
    [
      '`moved`',
      '손가락 위치가 바뀔 때마다 발생. 한 프레임에 여러 개 가능',
      '`delta`: 직전 이벤트 뒤로 바뀐 `offset`',
    ],
    [
      '`released`',
      '손을 뗌',
      '`velocity`, `lock`, `tap`: `tapSlop` 안에서 뗐는지',
    ],
    [
      '`cancelled`',
      '브라우저나 다른 제스처가 입력을 가져감, 누르는 중에 요소를 뺌',
      '`velocity`, `lock`',
    ],
  ],
);
const EVENT_FIELDS = table(
  ['필드', '타입', '설명'],
  [
    ['`kind`', '`string`', '이벤트 종류'],
    ['`id`', '`string | number`', '누른 요소의 `id`'],
    ['`point`', '`Point`', '뷰포트 기준 위치. 축 제한 없음'],
    [
      '`offset`',
      '`Point`',
      '누른 뒤로 움직인 거리(CSS 픽셀). 오른쪽과 아래가 양수, 막힌 축은 0',
    ],
    ['`at`', '`number`', '입력 시각(ms). `performance.now()` 기준'],
    ['`rect`', '`Rect`', '누를 때 잰 요소 영역(뷰포트 기준)'],
    ['`velocity`', '`Point`', '`released`, `cancelled`. 초당 CSS 픽셀'],
    [
      '`lock`',
      "`'x' | 'y' | null`",
      '`released`, `cancelled`. `axis: either`에서 잠근 축',
    ],
    ['`tap`', '`boolean`', '`released`. 탭이면 요소에 click이 감'],
    ['`delta`', '`Point`', '`moved`. 모두 더하면 `offset`'],
  ],
);
const FRAME = table(
  ['필드', '타입', '설명'],
  [
    ['`now`', '`number`', '프레임 시각(ms). 같은 Fullrate의 그룹은 같은 값'],
    [
      '`events`',
      '`FullrateEvent[]`',
      '지난 프레임 뒤에 쌓인 이벤트. 모두 `at <= now`',
    ],
    [
      '`pointer`',
      '`ActivePointer | null`',
      '누르고 있는 요소의 `id`, `point`, `offset`, `velocity`, `lock`, `rect`. 손을 뗐으면 `null`',
    ],
  ],
);
const SCROLL_FRAME = table(
  ['필드', '타입', '설명'],
  [
    ['`now`', '`number`', '프레임 시각(ms)'],
    ['`position`', '`Point`', '`scrollLeft`와 `scrollTop`'],
    ['`velocity`', '`Point`', '초당 CSS 픽셀'],
    ['`max`', '`Point`', '스크롤할 수 있는 가장 먼 위치'],
  ],
);
const SPEC = table(
  ['함수', '호출 시점', '설명'],
  [
    ['`setup(context)`', '처음 한 번', '상태를 만들어 돌려줌'],
    [
      '`frame(state, frame)`',
      '처음 한 번, 그 뒤 입력, `post()`, 크기 변화 때',
      '`true`를 돌려주면 다음 프레임에도 부름',
    ],
    [
      '`resize(state, context)`',
      '캔버스 크기가 바뀐 뒤',
      '선택. 픽셀 크기는 이미 맞춘 상태',
    ],
    [
      '`destroy(state)`',
      '`destroy()`나 `setView()`로 그리기를 멈출 때',
      '선택. 워커에서는 호출한 뒤 워커를 끝냄',
    ],
  ],
);
const CONTEXT = table(
  ['필드', '타입', '설명'],
  [
    [
      '`canvas`',
      '`HTMLCanvasElement | OffscreenCanvas`',
      '메인 스레드에서는 원래 캔버스, 워커에서는 넘겨받은 캔버스',
    ],
    [
      '`width`, `height`',
      '`number`',
      'CSS 픽셀 크기. 픽셀 크기는 이 값에 `dpr`을 곱한 값',
    ],
    ['`dpr`', '`number`', '기기 픽셀 비율'],
    ['`emit(message)`', '함수', '메인 스레드의 `onMessage`로 값 보내기'],
  ],
);
const VIEW_FRAME = table(
  ['필드', '타입', '설명'],
  [
    [
      '`now`',
      '`number`',
      '프레임 시각(ms). 워커에서도 메인 스레드와 같은 기준',
    ],
    [
      '`frames`',
      '`Record<string, Frame>`',
      '그룹 이름이 키. 모든 그룹이 늘 들어 있음. 입력이 없으면 `events`는 비고 `pointer`는 마지막 값',
    ],
    [
      '`layout`',
      '`Record<string, Record<id, Rect>>`',
      '그룹 이름과 요소 `id`가 키인 요소 영역',
    ],
    [
      '`scrolls`',
      '`Record<string, ScrollFrame>`',
      '스크롤 영역 이름이 키인 지금 위치',
    ],
    [
      '`data`',
      '`Data | undefined`',
      '마지막으로 `post()`한 값이나 `view.data`',
    ],
  ],
);
const ERRORS = table(
  ['상황', '오류'],
  [
    [
      '설정 값이 범위를 벗어나거나 유한한 수가 아님(정해진 값이 아닌 `driver`, 0 이하의 `displayHz`, 음수 `tapSlop` 등)',
      '`RangeError`',
    ],
    ['`configure()`에 `driver`를 넣음', '`TypeError`'],
    [
      '자식을 그리지 않는 요소(`canvas`, `img`, `input` 등)를 그룹에 넣음',
      '`TypeError`',
    ],
    [
      '같은 이름의 그룹이나 스크롤 영역을 다시 더함, 같은 요소를 다시 넣음',
      '`Error`',
    ],
    ['없는 이름이나 요소를 찾거나 뺌', '`Error`'],
    ['그리기 대상 없이 `post()`를 부름', '`Error`'],
  ],
);
const TOC = [
  ['config', '설정'],
  ['methods', 'Fullrate 메서드'],
  ['group', '그룹 메서드'],
  ['frame', '프레임과 이벤트'],
  ['scroll', '스크롤 프레임'],
  ['view', '그리기 모듈'],
  ['errors', '오류'],
];
const api: Page = {
  title: 'API',
  mount(root) {
    const doc = document.createElement('article');
    doc.className = 'doc';
    doc.innerHTML = `
      <h1>API</h1>
      <p class="lead">설정 옵션, 메서드, 이벤트, 그리기 모듈이 받는 값을 정리합니다. 쓰는 순서와 예제는 <a href="#/usage">사용법</a>을 참고합니다.</p>
      <nav class="doc-toc" aria-label="이 페이지의 목차"><ul>${TOC.map(([id, title]) => `<li><a href="#/api" data-anchor="${id}">${title}</a></li>`).join('')}</ul></nav>
      ${section(
        'config',
        '설정',
        p(
          '설정은 `new Fullrate(config)`의 `config`로 넘깁니다. 값을 지정하지 않으면 기본값을 사용합니다. `driver`를 제외한 설정은 실행 중에도 `configure()`로 바꿀 수 있습니다. fullrate가 선택한 드라이버는 `fullrate.driver`(`scroll` 또는 `pointer`)로 확인합니다.',
        ) +
          SETTINGS +
          '<h3>그룹(<code>groups[name]</code>)</h3>' +
          GROUP +
          '<h3>요소(<code>elements</code>의 항목)</h3>' +
          ELEMENT +
          '<h3>스크롤 영역(<code>scrolls[name]</code>)</h3>' +
          SCROLL +
          '<h3>그리기 대상(<code>view</code>)</h3>' +
          VIEW,
      )}
      ${section(
        'methods',
        'Fullrate 메서드',
        p(
          '메서드는 선언하지 않은 것을 나중에 더하거나, 실행 중에 바꾸거나 없앨 때 씁니다. 이때 처음 선언할 때와 같은 형태의 값을 넘깁니다.',
        ) + FULLRATE,
      )}
      ${section(
        'group',
        '그룹 메서드',
        p(
          '`fullrate.group(name)`과 `addGroup()`이 돌려줍니다. 그룹 하나는 손가락 하나만 받습니다. 스크롤 영역(`ScrollSource`)은 `element`와 `onFrame(listener)`만 갖습니다.',
        ) + CONTROLLER_GROUP,
      )}
      ${section(
        'frame',
        '프레임과 이벤트',
        p(
          'fullrate는 누르는 동안 화면 주사율에 맞춰 `onFrame`을 호출하고, 손을 뗀 뒤에도 `idleMs` 동안 더 호출합니다. 끌고 난 뒤에는 요소가 `click`되지 않습니다. 탭일 때에만 `click`이 발생합니다. 키보드로 발생한 `click`은 막지 않습니다.',
        ) +
          '<h3>Frame</h3>' +
          FRAME +
          '<h3>이벤트 종류</h3>' +
          EVENTS +
          '<h3>이벤트 필드</h3>' +
          EVENT_FIELDS,
      )}
      ${section(
        'scroll',
        '스크롤 프레임',
        p(
          '스크롤되는 동안 그룹과 같은 시계로 프레임마다 위치를 읽습니다. 스크롤이 멈춘 뒤에도 `idleMs` 동안 더 알립니다. 스크롤 영역에는 오버레이를 덮지 않으므로 네이티브 스크롤, 스냅, 관성이 그대로 남습니다.',
        ) + SCROLL_FRAME,
      )}
      ${section(
        'view',
        '그리기 모듈',
        p(
          '그리기 모듈은 `defineView(spec)`로 만들고, 워커 파일에서 `serveView(view)`를 호출합니다. Apple의 WebKit에서는 워커에서, 그 밖에서는 메인 스레드에서 같은 코드가 돕니다. 그리기 모듈이 받는 위치(`point`, `rect`, `layout`)는 모두 캔버스 기준입니다.',
        ) +
          '<h3>ViewSpec</h3>' +
          SPEC +
          '<h3>ViewContext(<code>setup</code>, <code>resize</code>가 받는 값)</h3>' +
          CONTEXT +
          '<h3>ViewFrame(<code>frame</code>이 받는 값)</h3>' +
          VIEW_FRAME,
      )}
      ${section('errors', '오류', p('잘못된 요청은 조용히 무시하지 않고 오류로 알립니다.') + ERRORS)}
    `;
    // 해시를 라우팅에 쓰므로, 목차는 해시를 바꾸지 않고 그 절로 스크롤한다.
    const onToc = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
        'a[data-anchor]',
      );
      if (!link) {
        return;
      }
      event.preventDefault();
      doc
        .querySelector(`#${link.dataset.anchor ?? ''}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    doc.addEventListener('click', onToc);
    root.append(doc);
    return () => doc.removeEventListener('click', onToc);
  },
};

export { api };
