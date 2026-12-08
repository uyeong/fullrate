import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/scrubber.draw';

serveView(withFps(view));
