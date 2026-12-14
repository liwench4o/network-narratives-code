import type { DirectRenderer } from '../../../vistorian/direct-renderer';
import type { NetworkFrame } from './project';

export function applyNetworkFrame(renderer: DirectRenderer, frame: NetworkFrame): void {
    if (frame.range) renderer.setTimeRange(frame.range[0], frame.range[1]);
    renderer.setTemporalInactiveNodes(frame.inactive);
    renderer.setNodeColorOverrides(frame.clusters);
    renderer.setSelectionHalos(frame.halos);
    renderer.setSemanticFocus(frame.focus);
}
