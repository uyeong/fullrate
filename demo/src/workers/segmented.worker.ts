import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/segmented.draw';

serveView(withFps(view));
