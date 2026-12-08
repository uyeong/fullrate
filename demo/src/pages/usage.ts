import { highlight } from '../highlight';
import { t } from '../i18n';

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
const usage: Page = {
  title: t('usage:title'),
  mount(root) {
    const doc = document.createElement('article');
    doc.className = 'doc';
    doc.innerHTML = `
      <h1>${t('usage:title')}</h1>
      <p class="lead">${t('usage:lead')}</p>

      <h2>${t('usage:install.heading')}</h2>
      <p>${t('usage:install.body')}</p>
      ${block('npm i fullrate')}

      <h2>${t('usage:skills.heading')}</h2>
      <p>${t('usage:skills.body')}</p>
      ${block('npx skills sync')}
      <p>${t('usage:skills.note')}</p>

      <h2>${t('usage:declare.heading')}</h2>
      <p>${t('usage:declare.body')}</p>
      ${block(DECLARE)}

      <h2>${t('usage:frames.heading')}</h2>
      <p>${t('usage:frames.body')}</p>
      <div class="table-scroll"><table>
        <thead><tr><th>${t('usage:frames.table.event')}</th><th>${t('usage:frames.table.meaning')}</th><th>${t('usage:frames.table.extra')}</th></tr></thead>
        <tbody>
          <tr><td><code>pressed</code></td><td>${t('usage:frames.table.pressed')}</td><td></td></tr>
          <tr><td><code>moved</code></td><td>${t('usage:frames.table.moved')}</td><td>${t('usage:frames.table.movedExtra')}</td></tr>
          <tr><td><code>released</code></td><td>${t('usage:frames.table.released')}</td><td><code>velocity</code>, <code>lock</code>, <code>tap</code></td></tr>
          <tr><td><code>cancelled</code></td><td>${t('usage:frames.table.cancelled')}</td><td><code>velocity</code>, <code>lock</code></td></tr>
        </tbody>
      </table></div>
      <p>${t('usage:frames.note')}</p>

      <h2>${t('usage:methods.heading')}</h2>
      <p>${t('usage:methods.body')}</p>
      ${block(t('usage:methods.code'))}

      <h2>${t('usage:draw.heading')}</h2>
      <p>${t('usage:draw.body')}</p>
      <p>${t('usage:draw.layout')}</p>
      ${block(t('usage:draw.code'))}

      <h2>${t('usage:reference.heading')}</h2>
      <p>${t('usage:reference.body')}</p>

      <h2>${t('usage:support.heading')}</h2>
      <p>${t('usage:support.body')}</p>
    `;
    root.append(doc);
    return () => {};
  },
};

export { usage };
