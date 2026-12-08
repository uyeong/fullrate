import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/range-slider.draw';

serveView(withFps(view));
