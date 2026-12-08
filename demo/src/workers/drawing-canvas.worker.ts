import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/drawing-canvas.draw';

serveView(withFps(view));
