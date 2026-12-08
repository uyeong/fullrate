import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/game.draw';

serveView(withFps(view));
