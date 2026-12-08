import { serveView } from 'fullrate';

import { withFps } from '../fps';
import { view } from '../showcase/bottom-sheet.draw';

serveView(withFps(view, { corner: 'top-right' }));
