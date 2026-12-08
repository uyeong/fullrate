import { describe, expect, it } from 'vitest';

import { nextReadAt } from './vsync';

// 120Hz 화면에서 한 프레임에 두 번 읽으면 칸 하나는 1000 / 120 / 2ms다.
const SLOT = 1000 / 120 / 2;

describe('nextReadAt: 다음 읽기 시각', () => {
  it('vsync 격자의 다음 칸에서 lead만큼 앞선 시각에 읽는다', () => {
    const at = nextReadAt(100.5, {
      vsync: 100,
      previous: 0,
      slot: SLOT,
      lead: 1,
    });
    expect(at).toBeCloseTo(100 + SLOT - 1);
  });
  it('lead를 지나 버린 칸은 건너뛰고 그다음 칸에서 읽는다', () => {
    // 첫 칸의 읽기 시각(100 + SLOT - 1)을 이미 지났다.
    const at = nextReadAt(103.5, {
      vsync: 100,
      previous: 0,
      slot: SLOT,
      lead: 1,
    });
    expect(at).toBeCloseTo(100 + SLOT * 2 - 1);
  });
  it('lead가 0이면 격자 칸에 딱 맞춰 읽는다', () => {
    const at = nextReadAt(101, {
      vsync: 100,
      previous: 0,
      slot: SLOT,
      lead: 0,
    });
    expect(at).toBeCloseTo(100 + SLOT);
  });
  it('performance.now()가 1ms 단위로 내려 읽혀도 같은 칸을 두 번 읽지 않는다', () => {
    const previous = 100 + SLOT - 1;
    // 실제로는 previous에 깨어났지만, 내려 읽은 시각은 103ms다.
    const at = nextReadAt(Math.floor(previous), {
      vsync: 100,
      previous,
      slot: SLOT,
      lead: 1,
    });
    expect(at).toBeCloseTo(previous + SLOT);
  });
  it('vsync에서 여러 프레임이 지나도 격자를 따른다', () => {
    const at = nextReadAt(150, {
      vsync: 100,
      previous: 0,
      slot: SLOT,
      lead: 1,
    });
    // 지금이 150ms면 첫 읽기 칸은 vsync에서 13칸째다(100 + 13 × 4.1667 - 1 = 153.17).
    expect(at).toBeCloseTo(100 + SLOT * 13 - 1);
  });
});
