import { blue, red, grey, orange } from '@ant-design/colors';

const RENDER_STATE = {
    INACTIVE: 'INACTIVE',
    UNCOMMITTED: 'UNCOMMITTED',
    SELECTED: 'SELECTED',
    HOVERED: 'HOVERED',
    CLOSING: 'CLOSING',
} as const;

export const MAPBOX_TOKEN = process.env.MAPBOX_TOKEN || '';

export const MAPBOX_STYLE = process.env.MAPBOX_STYLE || 'mapbox://styles/mapbox/light-v10';

export const DEFAULT_MAP_WIDTH = 1120;
export const DEFAULT_MAP_HEIGHT = 730;

export const SECTION_EXTENSION_COUNT = 3;

export const INITIAL_VIEW_STATE = {
    latitude: 0,
    longitude: 0,
    zoom: 1,
    bearing: 0,
    pitch: 0,
};

export const ESC_KEY = 'Escape';

export const HANDLE_RADIUS = 4;
export const HANDLE_STROKE = {
    DEFAULT: '#fff',
    [RENDER_STATE.SELECTED]: blue[5],
    [RENDER_STATE.HOVERED]: red[3],
};
export const HANDLE_FILL = {
    DEFAULT: grey[2],
    [RENDER_STATE.SELECTED]: blue[3],
    [RENDER_STATE.HOVERED]: blue[5],
    [RENDER_STATE.INACTIVE]: grey[6],
    [RENDER_STATE.UNCOMMITTED]: grey[6],
};
export const FEATURE_STROKE = {
    DEFAULT: orange[4],
    [RENDER_STATE.INACTIVE]: orange[4],
    [RENDER_STATE.UNCOMMITTED]: orange[3],
    [RENDER_STATE.CLOSING]: orange[3],
    [RENDER_STATE.SELECTED]: orange[4],
    [RENDER_STATE.HOVERED]: orange[4],
};
export const FEATURE_FILL = {
    DEFAULT: orange[5],
    [RENDER_STATE.INACTIVE]: orange[5],
    [RENDER_STATE.HOVERED]: orange[4],
    [RENDER_STATE.SELECTED]: orange[5],
    [RENDER_STATE.UNCOMMITTED]: orange[4],
    [RENDER_STATE.CLOSING]: grey[2],
};

export const DEFAULT_FLOW_COLOR_SCHEME = {
    locationAreas: {
        outline: 'rgba(92,112,128,0.5)',
        normal: 'rgba(187,187,187,0.5)',
        selected: 'rgba(217,130,43,0.5)',
    },
};
