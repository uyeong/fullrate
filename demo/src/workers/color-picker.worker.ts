import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/color-picker.draw';

serveView(withFps(view));
