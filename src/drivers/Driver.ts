import type { DriverKind, ResolvedConfig } from '../config/config';
import type { FrameClock } from '../core/clock';

// 'either'는 처음 움직인 방향 하나로 잠근다.
type Axis = 'x' | 'y' | 'both' | 'either';
type Lock = 'x' | 'y';
type ControllerId = string | number;

interface Point {
  x: number;
  y: number;
}

// 뷰포트 기준 요소의 위치와 크기(CSS 픽셀)다. 워커로도 그대로 보낼 수 있게 평범한 객체로 둔다.
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ElementConfig {
  element: HTMLElement;
  // 같은 그룹 안에서 요소를 가리키는 값이다. 주지 않으면 그룹에 넣은 순서(0부터)를 쓴다.
  id?: ControllerId;
  // 주지 않으면 그룹의 axis를 쓴다.
  axis?: Axis;
}

// 요소만 넣으면 id와 axis를 기본값으로 쓴다. canvas, img, input처럼 자식을 그리지 않는 요소는 받지 않는다.
type ElementEntry = HTMLElement | ElementConfig;

type FrameListener = (frame: Frame) => void;

interface GroupSettings {
  // 기본값은 'both'다.
  axis?: Axis;
}

interface GroupConfig extends GroupSettings {
  elements?: ElementEntry[];
  onFrame?: FrameListener;
}

// 모든 이벤트가 같은 필드를 갖는다. 앱이 이벤트 종류마다 마지막 값을 따로 기억하지 않아도 된다.
// - point: 뷰포트 기준 위치(clientX, clientY)다. 축 제한을 받지 않는다.
// - offset: 누른 뒤로 손가락이 실제로 움직인 거리(CSS 픽셀)다. 오른쪽과 아래쪽이 양수다.
//   요소 크기와 상관없이 제한이 없고, 소수일 수 있다. 막힌 축의 값은 0이다.
//   scroll 드라이버는 터치 슬롭과 끝단 바운스를 보정해 pointer 드라이버와 같은 값을 낸다.
// - at: 입력이 일어난 시각(ms)이다. 기준 시계는 performance.now()다.
// - rect: 누를 때 잰 요소의 영역(뷰포트 기준)이다. 누르는 동안 요소가 움직여도 누른 시점의 값을 준다.
interface EventBase {
  id: ControllerId;
  point: Point;
  offset: Point;
  at: number;
  rect: Rect;
}

// moved는 위치가 바뀐 샘플마다 하나씩 시간순으로 쌓인다. 한 프레임에 여러 개가 올 수 있고, 손가락이 멈춰 있으면 오지 않는다.
// velocity는 초당 CSS 픽셀이다. 손가락을 멈췄다 떼면 0에 가깝다.
// tap은 슬롭(tapSlop) 안에서 뗐는지를 알린다. 끈 뒤에는 요소에 click이 가지 않고, 탭이면 간다.
// 끈 뒤 300ms 안에 오는 포인터의 click만 막는다. 키보드로 일어난 click(detail 0)은 막지 않는다.
// 손을 뗀 위치가 마지막 moved와 다르면 moved를 먼저 알리므로, released의 offset은 마지막 moved와 같다.
// cancelled는 브라우저나 다른 제스처가 입력을 가져갔다는 뜻이다. 그때까지의 값을 함께 준다.
type FullrateEvent =
  | (EventBase & { kind: 'pressed' })
  // delta는 직전 이벤트 뒤로 offset이 바뀐 만큼이다. moved의 delta를 모두 더하면 offset이다.
  | (EventBase & { kind: 'moved'; delta: Point })
  | (EventBase & {
      kind: 'released';
      velocity: Point;
      lock: Lock | null;
      tap: boolean;
    })
  | (EventBase & { kind: 'cancelled'; velocity: Point; lock: Lock | null });

interface ActivePointer {
  id: ControllerId;
  point: Point;
  offset: Point;
  velocity: Point;
  // axis가 'either'일 때 잠근 축이다. 슬롭을 넘기 전이나 다른 axis면 null이다.
  lock: Lock | null;
  // 이벤트의 rect와 같다. 누를 때 잰 요소의 영역이다.
  rect: Rect;
}

interface Frame {
  // 이 프레임을 만드는 시각(ms)이다. 기준 시계는 performance.now()이고, 같은 Fullrate의 그룹은 같은 값을 받는다.
  now: number;
  // 지난 프레임 뒤에 쌓인 이벤트다. 모두 at <= now다.
  events: FullrateEvent[];
  // 지금 누르고 있는 컨트롤러다. 손을 뗐으면 null이다.
  pointer: ActivePointer | null;
}

interface Controller {
  readonly id: ControllerId;
  readonly element: HTMLElement;
}

// 이미 있는 스크롤 영역의 위치다. 오버레이를 덮지 않으므로 네이티브 스크롤, 스냅, 관성, 바운스가 그대로 남는다.
// position은 scrollLeft와 scrollTop, max는 스크롤할 수 있는 가장 먼 위치, velocity는 초당 CSS 픽셀이다.
interface ScrollFrame {
  now: number;
  position: Point;
  velocity: Point;
  max: Point;
}

type ScrollListener = (frame: ScrollFrame) => void;

interface ScrollConfig {
  element: HTMLElement;
  onFrame?: ScrollListener;
}

// 스크롤되는 동안 그룹과 같은 시계로 프레임마다 위치를 읽고, 멈춘 뒤 idleMs 동안 더 알린다.
// 메서드는 선언(ScrollConfig)과 같은 모양의 값을 받는다.
interface ScrollSource {
  readonly element: HTMLElement;
  // 돌려받은 함수를 부르면 그만 받는다.
  onFrame(listener: ScrollListener): () => void;
}

// 파사드와 그리기가 쓴다. 사용자는 removeScroll()로 없앤다.
interface ScrollHandle extends ScrollSource {
  // 지금 위치를 읽는다. 그리기가 스크롤하지 않을 때도 위치를 넘길 때 쓴다.
  current(now: number): ScrollFrame;
  destroy(): void;
}

// 그룹 하나는 손가락 하나만 다룬다. 누르는 동안 다른 손가락은 무시한다.
// 메서드는 선언(GroupConfig)과 같은 모양의 값을 받는다.
interface ControllerGroup {
  // 이미 넣은 요소면 오류를 던진다.
  add(entry: ElementEntry): Controller;
  // 누르는 동안 요소를 빼면 cancelled를 알린다. 그룹에 없는 요소면 오류를 던진다.
  remove(element: HTMLElement): void;
  // 바꾼 axis는 다음 누르기부터 적용한다.
  configure(settings: GroupSettings): void;
  // 누르는 동안 화면 주사율에 맞춰 부르고, 손을 뗀 뒤에도 idleMs 동안 더 부른다.
  // 돌려받은 함수를 부르면 그만 받는다.
  onFrame(listener: FrameListener): () => void;
}

// 파사드가 그룹을 없앨 때 쓴다. 사용자는 removeGroup()으로 없앤다.
interface GroupHandle extends ControllerGroup {
  // 그리기가 요소의 영역을 잴 때 쓴다.
  members(): Controller[];
  destroy(): void;
}

// 환경마다 구현이 다르고, 사용자 코드는 Fullrate를 거쳐 이 인터페이스만 쓴다.
// init이 받은 config 객체는 configure()가 그 자리에서 고친다. 드라이버는 값을 복사해 두지 않고 읽을 때마다 읽는다.
interface Driver {
  readonly kind: DriverKind;
  // 그룹과 그리기가 함께 쓰는 프레임 시계다. init 뒤에 읽는다.
  readonly clock: FrameClock;
  init(config: ResolvedConfig): void;
  group(config: GroupConfig): GroupHandle;
  destroy(): void;
}

export type {
  ActivePointer,
  Axis,
  Controller,
  ControllerGroup,
  ControllerId,
  Driver,
  ElementConfig,
  ElementEntry,
  Frame,
  FrameListener,
  FullrateEvent,
  GroupConfig,
  GroupHandle,
  GroupSettings,
  Lock,
  Point,
  Rect,
  ScrollConfig,
  ScrollFrame,
  ScrollHandle,
  ScrollListener,
  ScrollSource,
};
