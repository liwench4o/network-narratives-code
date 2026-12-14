import 'mapbox-gl/dist/mapbox-gl.css';

import React from 'react';
import { StaticMap } from 'react-map-gl';
import { INITIAL_VIEW_STATE, MAPBOX_STYLE, MAPBOX_TOKEN } from '../constant';

export default function EmptyBasemap() {
    if (!MAPBOX_TOKEN) return null;
    return (
        <StaticMap
            width="100%"
            height="100%"
            viewState={INITIAL_VIEW_STATE}
            mapStyle={MAPBOX_STYLE}
            mapboxApiAccessToken={MAPBOX_TOKEN}
        />
    );
}
