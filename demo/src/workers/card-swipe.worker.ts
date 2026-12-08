import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/card-swipe.draw';

serveView(withFps(view));
