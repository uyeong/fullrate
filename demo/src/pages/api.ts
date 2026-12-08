import { t } from '../i18n';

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
const h3 = (text: string) => `<h3>${inline(text)}</h3>`;
const SETTINGS = table(
  [
    t('api:head.name'),
    t('api:head.type'),
    t('api:head.default'),
    t('api:head.description'),
  ],
  [
    [
      '`driver`',
      "`'auto' | 'scroll' | 'pointer'`",
      "`'auto'`",
      t('api:settings.driver'),
    ],
    ['`tapSlop`', '`number`', '`10`', t('api:settings.tapSlop')],
    ['`idleMs`', '`number`', '`400`', t('api:settings.idleMs')],
    ['`displayHz`', '`number`', '`120`', t('api:settings.displayHz')],
    ['`samplesPerFrame`', '`number`', '`2`', t('api:settings.samplesPerFrame')],
    ['`leadMs`', '`number`', '`1`', t('api:settings.leadMs')],
    ['`boost`', '`boolean`', '`true`', t('api:settings.boost')],
    [
      '`history.capacity`',
      '`number`',
      '`32`',
      t('api:settings.historyCapacity'),
    ],
    [
      '`history.velocityWindowMs`',
      '`number`',
      '`80`',
      t('api:settings.historyVelocityWindowMs'),
    ],
    [
      '`groups`',
      '`Record<string, GroupConfig>`',
      '`{}`',
      t('api:settings.groups'),
    ],
    [
      '`scrolls`',
      '`Record<string, ScrollConfig>`',
      '`{}`',
      t('api:settings.scrolls'),
    ],
    ['`view`', '`ViewConfig`', t('api:value.none'), t('api:settings.view')],
  ],
);
const GROUP = table(
  [
    t('api:head.name'),
    t('api:head.type'),
    t('api:head.default'),
    t('api:head.description'),
  ],
  [
    [
      '`axis`',
      "`'x' | 'y' | 'both' | 'either'`",
      "`'both'`",
      t('api:group.axis'),
    ],
    ['`elements`', '`ElementEntry[]`', '`[]`', t('api:group.elements')],
    ['`pinch`', '`boolean`', '`false`', t('api:group.pinch')],
    [
      '`onFrame`',
      '`(frame: Frame) => void`',
      t('api:value.none'),
      t('api:group.onFrame'),
    ],
  ],
);
const ELEMENT = table(
  [
    t('api:head.name'),
    t('api:head.type'),
    t('api:head.default'),
    t('api:head.description'),
  ],
  [
    [
      '`element`',
      '`HTMLElement`',
      t('api:value.required'),
      t('api:element.element'),
    ],
    [
      '`id`',
      '`string | number`',
      t('api:value.insertionOrder'),
      t('api:element.id'),
    ],
    ['`axis`', '`Axis`', t('api:value.groupAxis'), t('api:element.axis')],
  ],
);
const SCROLL = table(
  [
    t('api:head.name'),
    t('api:head.type'),
    t('api:head.default'),
    t('api:head.description'),
  ],
  [
    [
      '`element`',
      '`HTMLElement`',
      t('api:value.required'),
      t('api:scroll.element'),
    ],
    [
      '`onFrame`',
      '`(frame: ScrollFrame) => void`',
      t('api:value.none'),
      t('api:scroll.onFrame'),
    ],
  ],
);
const VIEW = table(
  [
    t('api:head.name'),
    t('api:head.type'),
    t('api:head.default'),
    t('api:head.description'),
  ],
  [
    [
      '`canvas`',
      '`HTMLCanvasElement`',
      t('api:value.required'),
      t('api:view.canvas'),
    ],
    [
      '`load`',
      '`() => Promise<ViewSpec>`',
      t('api:value.required'),
      t('api:view.load'),
    ],
    ['`worker`', '`() => Worker`', t('api:value.none'), t('api:view.worker')],
    [
      '`onMessage`',
      '`(message: unknown) => void`',
      t('api:value.none'),
      t('api:view.onMessage'),
    ],
    ['`data`', '`Data`', t('api:value.none'), t('api:view.data')],
  ],
);
const FULLRATE = table(
  [t('api:head.method'), t('api:head.returns'), t('api:head.description')],
  [
    ['`group(name)`', '`ControllerGroup`', t('api:methods.group')],
    [
      '`addGroup(name, config?)`',
      '`ControllerGroup`',
      t('api:methods.addGroup'),
    ],
    ['`removeGroup(name)`', t('api:value.none'), t('api:methods.removeGroup')],
    ['`scroll(name)`', '`ScrollSource`', t('api:methods.scroll')],
    ['`addScroll(name, config)`', '`ScrollSource`', t('api:methods.addScroll')],
    [
      '`removeScroll(name)`',
      t('api:value.none'),
      t('api:methods.removeScroll'),
    ],
    ['`configure(settings)`', t('api:value.none'), t('api:methods.configure')],
    ['`setView(config | null)`', t('api:value.none'), t('api:methods.setView')],
    ['`post(data)`', t('api:value.none'), t('api:methods.post')],
    ['`destroy()`', t('api:value.none'), t('api:methods.destroy')],
  ],
);
const CONTROLLER_GROUP = table(
  [t('api:head.method'), t('api:head.returns'), t('api:head.description')],
  [
    ['`add(entry)`', '`Controller`', t('api:groupMethods.add')],
    ['`remove(element)`', t('api:value.none'), t('api:groupMethods.remove')],
    [
      '`configure({ axis, pinch })`',
      t('api:value.none'),
      t('api:groupMethods.configure'),
    ],
    ['`onFrame(listener)`', '`() => void`', t('api:groupMethods.onFrame')],
  ],
);
const EVENTS = table(
  [t('api:head.event'), t('api:head.when'), t('api:head.extraFields')],
  [
    ['`pressed`', t('api:events.pressed'), ''],
    ['`moved`', t('api:events.moved'), t('api:events.movedFields')],
    ['`released`', t('api:events.released'), '`velocity`, `lock`, `tap`'],
    ['`cancelled`', t('api:events.cancelled'), '`velocity`, `lock`'],
  ],
);
const EVENT_FIELDS = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    ['`kind`', '`string`', t('api:eventFields.kind')],
    ['`id`', '`string | number`', t('api:eventFields.id')],
    ['`point`', '`Point`', t('api:eventFields.point')],
    ['`offset`', '`Point`', t('api:eventFields.offset')],
    ['`at`', '`number`', t('api:eventFields.at')],
    ['`rect`', '`Rect`', t('api:eventFields.rect')],
    ['`velocity`', '`Point`', t('api:eventFields.velocity')],
    ['`lock`', "`'x' | 'y' | null`", t('api:eventFields.lock')],
    ['`tap`', '`boolean`', t('api:eventFields.tap')],
    ['`delta`', '`Point`', t('api:eventFields.delta')],
  ],
);
const FRAME = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    ['`now`', '`number`', t('api:frame.now')],
    ['`events`', '`FullrateEvent[]`', t('api:frame.events')],
    ['`pointer`', '`ActivePointer | null`', t('api:frame.pointer')],
    ['`pinch`', '`Pinch | null`', t('api:frame.pinch')],
  ],
);
const PINCH = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    ['`id`', '`number`', t('api:pinch.id')],
    ['`origin`', '`Point`', t('api:pinch.origin')],
    ['`center`', '`Point`', t('api:pinch.center')],
    ['`scale`', '`number`', t('api:pinch.scale')],
  ],
);
const SCROLL_FRAME = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    ['`now`', '`number`', t('api:scrollFrame.now')],
    ['`position`', '`Point`', t('api:scrollFrame.position')],
    ['`velocity`', '`Point`', t('api:scrollFrame.velocity')],
    ['`max`', '`Point`', t('api:scrollFrame.max')],
  ],
);
const SPEC = table(
  [t('api:head.function'), t('api:head.called'), t('api:head.description')],
  [
    [
      '`setup(context)`',
      t('api:spec.setup.called'),
      t('api:spec.setup.description'),
    ],
    [
      '`frame(state, frame)`',
      t('api:spec.frame.called'),
      t('api:spec.frame.description'),
    ],
    [
      '`resize(state, context)`',
      t('api:spec.resize.called'),
      t('api:spec.resize.description'),
    ],
    [
      '`destroy(state)`',
      t('api:spec.destroy.called'),
      t('api:spec.destroy.description'),
    ],
  ],
);
const CONTEXT = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    [
      '`canvas`',
      '`HTMLCanvasElement | OffscreenCanvas`',
      t('api:context.canvas'),
    ],
    ['`width`, `height`', '`number`', t('api:context.size')],
    ['`dpr`', '`number`', t('api:context.dpr')],
    ['`emit(message)`', t('api:value.function'), t('api:context.emit')],
  ],
);
const VIEW_FRAME = table(
  [t('api:head.field'), t('api:head.type'), t('api:head.description')],
  [
    ['`now`', '`number`', t('api:viewFrame.now')],
    ['`frames`', '`Record<string, Frame>`', t('api:viewFrame.frames')],
    [
      '`layout`',
      '`Record<string, Record<id, Rect>>`',
      t('api:viewFrame.layout'),
    ],
    ['`scrolls`', '`Record<string, ScrollFrame>`', t('api:viewFrame.scrolls')],
    ['`data`', '`Data | undefined`', t('api:viewFrame.data')],
  ],
);
const ERRORS = table(
  [t('api:head.condition'), t('api:head.error')],
  [
    [t('api:errors.range'), '`RangeError`'],
    [t('api:errors.configureDriver'), '`TypeError`'],
    [t('api:errors.noChildren'), '`TypeError`'],
    [t('api:errors.notElement'), '`TypeError`'],
    [t('api:errors.notBoolean'), '`TypeError`'],
    [t('api:errors.notObject'), '`TypeError`'],
    [t('api:errors.notFunction'), '`TypeError`'],
    [t('api:errors.badId'), '`TypeError`'],
    [t('api:errors.notCloneable'), '`TypeError`'],
    [t('api:errors.duplicate'), '`Error`'],
    [t('api:errors.missing'), '`Error`'],
    [t('api:errors.postWithoutView'), '`Error`'],
    [t('api:errors.reusedCanvas'), '`Error`'],
    [t('api:errors.destroyed'), '`Error`'],
  ],
);
const TOC = [
  ['config', t('api:sections.config')],
  ['methods', t('api:sections.methods')],
  ['group', t('api:sections.group')],
  ['frame', t('api:sections.frame')],
  ['scroll', t('api:sections.scroll')],
  ['view', t('api:sections.view')],
  ['errors', t('api:sections.errors')],
];
const api: Page = {
  title: t('api:title'),
  mount(root) {
    const doc = document.createElement('article');
    doc.className = 'doc';
    doc.innerHTML = `
      <h1>${t('api:title')}</h1>
      <p class="lead">${t('api:lead')}</p>
      <nav class="doc-toc" aria-label="${t('api:tocLabel')}"><ul>${TOC.map(([id, title]) => `<li><a href="#/api" data-anchor="${id}">${title}</a></li>`).join('')}</ul></nav>
      ${section(
        'config',
        t('api:sections.config'),
        p(t('api:intro.config')) +
          SETTINGS +
          h3(t('api:headings.group')) +
          GROUP +
          h3(t('api:headings.element')) +
          ELEMENT +
          h3(t('api:headings.scroll')) +
          SCROLL +
          h3(t('api:headings.view')) +
          VIEW,
      )}
      ${section(
        'methods',
        t('api:sections.methods'),
        p(t('api:intro.methods')) + FULLRATE,
      )}
      ${section(
        'group',
        t('api:sections.group'),
        p(t('api:intro.group')) + CONTROLLER_GROUP,
      )}
      ${section(
        'frame',
        t('api:sections.frame'),
        p(t('api:intro.frame')) +
          '<h3>Frame</h3>' +
          FRAME +
          '<h3>Pinch</h3>' +
          p(t('api:intro.pinch')) +
          PINCH +
          h3(t('api:headings.events')) +
          EVENTS +
          h3(t('api:headings.eventFields')) +
          EVENT_FIELDS,
      )}
      ${section(
        'scroll',
        t('api:sections.scroll'),
        p(t('api:intro.scroll')) + SCROLL_FRAME,
      )}
      ${section(
        'view',
        t('api:sections.view'),
        p(t('api:intro.view')) +
          '<h3>ViewSpec</h3>' +
          SPEC +
          h3(t('api:headings.viewContext')) +
          CONTEXT +
          h3(t('api:headings.viewFrame')) +
          VIEW_FRAME,
      )}
      ${section('errors', t('api:sections.errors'), p(t('api:intro.errors')) + ERRORS)}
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
