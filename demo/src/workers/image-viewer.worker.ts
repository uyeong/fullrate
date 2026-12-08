import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/image-viewer.draw';

serveView(withFps(view));
