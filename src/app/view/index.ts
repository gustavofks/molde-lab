/** Mesa de trabalho: liga desenho, ponteiro e teclado ao estado do app. */
import { hooks } from '../state';
import { renderBitmap } from './bitmap';
import { draw } from './draw';
import './pointer';
import './keyboard';

hooks.bitmap = renderBitmap;
hooks.draw = draw;

export { V, readCss } from './canvas';
export { addLineAt, bridgeInfo, deleteSel, duplicateSel, select } from './edit';
export { fit, focusMm, setTool, setView, zoomAt } from './viewport';
