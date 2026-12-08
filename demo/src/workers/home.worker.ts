import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../pages/home.draw';

serveView(withFps(view));
