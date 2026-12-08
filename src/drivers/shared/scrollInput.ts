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
