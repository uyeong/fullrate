import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/tab-bar.draw';

serveView(withFps(view));
