import { t } from './i18n';

interface DrawerOptions {
  nav: HTMLElement;
  toggle: HTMLButtonElement;
  page: HTMLElement;
  narrow: MediaQueryList;
}

// scroll snap으로 만드는 스와이프 시트의 구조를 가로로 옮겼다. 사용자는 서랍을 담은 가로 스크롤 영역을 끌므로,
// 끌기, 관성, 스냅, 바운스는 브라우저가 처리한다. scrollLeft 0이 열림이고 끝이 닫힘이다.
function createDrawer({ nav, toggle, page, narrow }: DrawerOptions) {
  const home = nav.parentElement;
  const anchor = nav.nextSibling;
  const overlay = document.createElement('div');
  const scroller = document.createElement('div');
  const panel = document.createElement('div');
  const rest = document.createElement('div');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let open = false;
  // 열 때 처음 한 번은 서랍이 창 밖에 있으므로, 한 번 보인 뒤에 사라져야 닫힌 것이다.
  let shown = false;
  overlay.className = 'drawer';
  overlay.hidden = true;
  scroller.className = 'drawer-scroller';
  panel.className = 'drawer-panel';
  rest.className = 'drawer-rest';
  scroller.append(panel, rest);
  overlay.append(scroller);
  document.body.append(overlay);
  const closedAt = () => scroller.scrollWidth - scroller.clientWidth;
  const behavior = (): ScrollBehavior => (motion.matches ? 'auto' : 'smooth');
  const sync = () => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute(
      'aria-label',
      t(open ? 'nav.closeMenu' : 'nav.openMenu'),
    );
    page.toggleAttribute('inert', open);
    nav.toggleAttribute('inert', narrow.matches && !open);
    // 서랍이 열린 동안 뒤 화면이 스크롤되지 않게 한다. overscroll-behavior는 스크롤할 내용이 없는 세로 축에서는
    // 효과가 없어, 서랍 위에서 세로로 쓸면 뒤 화면으로 넘어가기 때문이다.
    document.documentElement.classList.toggle('drawer-lock', open);
  };
  const finish = () => {
    open = false;
    shown = false;
    overlay.hidden = true;
    sync();
  };
  const show = () => {
    if (open || !narrow.matches) {
      return;
    }
    open = true;
    overlay.hidden = false;
    scroller.scrollLeft = closedAt();
    sync();
    // 즉시 스크롤과 부드러운 스크롤을 바로 이어 호출하면 스크롤이 멈추는 경우가 있어, 한 프레임 뒤에 연다.
    requestAnimationFrame(() =>
      scroller.scrollTo({ left: 0, behavior: behavior() }),
    );
    const current = nav.querySelector<HTMLElement>('a[aria-current]');
    (current ?? nav.querySelector<HTMLElement>('a'))?.focus({
      preventScroll: true,
    });
  };
  const hide = (instant = false) => {
    if (!open) {
      return;
    }
    if (instant) {
      finish();
      return;
    }
    scroller.scrollTo({ left: closedAt(), behavior: behavior() });
  };
  const place = () => {
    hide(true);
    if (narrow.matches) {
      panel.append(nav);
    } else {
      home?.insertBefore(nav, anchor);
    }
    sync();
  };
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting) {
        shown = true;
      } else if (open && shown) {
        finish();
      }
    },
    { root: overlay },
  );
  scroller.addEventListener(
    'scroll',
    () => {
      const max = closedAt();
      overlay.style.setProperty(
        '--open',
        String(max > 0 ? 1 - scroller.scrollLeft / max : 0),
      );
    },
    { passive: true },
  );
  rest.addEventListener('click', () => {
    hide();
    toggle.focus({ preventScroll: true });
  });
  toggle.addEventListener('click', () => (open ? hide() : show()));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open) {
      hide();
      toggle.focus({ preventScroll: true });
    }
  });
  narrow.addEventListener('change', place);
  observer.observe(nav);
  place();
  return { close: () => hide() };
}

export { createDrawer };
