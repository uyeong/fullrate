import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/wheel-picker.draw';

serveView(withFps(view));
