import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/toggle.draw';

serveView(withFps(view));
