import React, { useCallback, useEffect } from 'react';
import { Editor, DrawPolygonMode, RENDER_STATE } from 'react-map-gl-draw';
import type { Feature, Polygon } from 'geojson';
import { FEATURE_FILL, FEATURE_STROKE, HANDLE_FILL, HANDLE_RADIUS, HANDLE_STROKE } from '../constant';

export enum MapDrawingMode {
    POLYGON = 'POLYGON',
}

export type MapDrawingFeature = Feature<
    Polygon,
    {
        renderType: 'Polygon' | 'Rectangle';
        bbox: { xmin: number; xmax: number; ymin: number; ymax: number };
        isClosed?: boolean;
    }
>;

export interface MapDrawingEditorProps {
    mapDrawingMode: MapDrawingMode;
    onFeatureDrawn: (feature: MapDrawingFeature | undefined) => void;
}

function getEditHandleStyle() {
    return {
        stroke: HANDLE_STROKE.DEFAULT,
        strokeWidth: 2,
        fill: HANDLE_FILL.DEFAULT,
        fillOpacity: 1.0,
        r: HANDLE_RADIUS,
    };
}

function getFeatureStyle({ state }: any) {
    return {
        stroke: FEATURE_STROKE.DEFAULT,
        strokeWidth: 2,
        fill: FEATURE_FILL.DEFAULT,
        fillOpacity: 0.2,
        ...(state !== RENDER_STATE.SELECTED ? { strokeDasharray: '4,2' } : null),
    };
}

function getEditorMode(mapDrawingMode: MapDrawingMode) {
    switch (mapDrawingMode) {
        case MapDrawingMode.POLYGON:
            return new DrawPolygonMode();
    }
}

interface EditInfo {
    data: MapDrawingFeature[];
    editType: 'addFeature';
}

const MapDrawingEditor: React.FC<MapDrawingEditorProps> = ({ mapDrawingMode, onFeatureDrawn }) => {
    const cancelDrawing = useCallback(() => {
        onFeatureDrawn(undefined);
    }, [onFeatureDrawn]);

    useEffect(() => {
        function handleKeyDown(e: Event) {
            if (e instanceof KeyboardEvent && e.code === 'Escape') {
                cancelDrawing();
            }
        }
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [cancelDrawing]);

    const handleUpdate = (info: EditInfo) => {
        if (info.editType === 'addFeature') {
            const { data } = info;
            if (data.length) {
                onFeatureDrawn(data[data.length - 1]);
            } else {
                onFeatureDrawn(undefined);
            }
        }
    };
    return (
        <Editor
            clickRadius={HANDLE_RADIUS}
            mode={getEditorMode(mapDrawingMode)}
            editHandleShape="circle"
            onUpdate={handleUpdate}
            featureStyle={getFeatureStyle}
            editHandleStyle={getEditHandleStyle}
        />
    );
};

export default MapDrawingEditor;
