import type FlowMapLayer from '@flowmap.gl/core';
import type { LinkItem } from './interfaces';

export interface MapFocus {
    nodeIds: string[];
    links: LinkItem[];
}

export interface SlideScene {
    layers: FlowMapLayer[];
    focus?: MapFocus;
}
