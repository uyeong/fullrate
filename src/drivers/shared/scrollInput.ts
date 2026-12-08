// 이미 있는 스크롤 영역을 읽는다. 두 드라이버 모두 같은 방식으로 읽고, 읽는 시각만 드라이버의 시계가 정한다.
function readScroll(element: HTMLElement) {
  return {
    position: { x: element.scrollLeft, y: element.scrollTop },
    max: {
      x: Math.max(element.scrollWidth - element.clientWidth, 0),
      y: Math.max(element.scrollHeight - element.clientHeight, 0),
    },
  };
}

function listenScroll(element: HTMLElement, onScroll: () => void) {
  element.addEventListener('scroll', onScroll, { passive: true });
  return () => element.removeEventListener('scroll', onScroll);
}

export { listenScroll, readScroll };
