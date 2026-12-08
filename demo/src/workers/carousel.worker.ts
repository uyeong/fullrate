import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/carousel.draw';

serveView(withFps(view));
