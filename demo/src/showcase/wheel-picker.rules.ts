const COUNT = 24;
const INITIAL = 9;

function label(index: number) {
  return String(index).padStart(2, '0');
}

export { COUNT, INITIAL, label };
