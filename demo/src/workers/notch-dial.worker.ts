import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/notch-dial.draw';

serveView(withFps(view));
