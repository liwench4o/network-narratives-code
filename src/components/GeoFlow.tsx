import type { SlideScene } from '../slide-scene';
import { geoOverview, projectGeo, standaloneGeoPage, type GeoPlan } from '../tour/adapters/geo/plan';
import { previewPlan } from '../tour/adapters/geo/preview';
import { createGeoLayer, createGeoLayers } from '../tour/adapters/geo/layers';
import { closenessPageAt } from '../tour/registry';
import { standaloneView } from '../tour/resolve-page';
import type { ResolvedPage } from '../tour/scene';
import { copy, formatTitle, noun, plainText } from '../tour/terminology';
import { type FlowLayerPickingInfo, PickingType, type ViewState } from '@flowmap.gl/core';
import { getFocusViewState, getOverviewViewState } from '../map-focus';
import React from 'react';
import { MapContext, StaticMap } from 'react-map-gl';
import DeckGL from '@deck.gl/react';
import { MAPBOX_TOKEN, MAPBOX_STYLE, DEFAULT_MAP_HEIGHT, DEFAULT_MAP_WIDTH, ESC_KEY } from '../constant';
import { Highlight, HighlightType, LinkItem, NodeItem, type Terminology, TourSelection } from '../interfaces';
import { Button, message, Space, Tooltip, Typography } from 'antd';
import { CloseOutlined, GatewayOutlined, InfoCircleTwoTone, SyncOutlined } from '@ant-design/icons';
import MapDrawingEditor, { MapDrawingFeature, MapDrawingMode } from './MapDrawingEditor';
import PathControls, { PathControlsProps } from './PathControls';
import { getLocationsInBbox, getLocationsTree } from '../get-selection-locations';
import getBbox from '@turf/bbox';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { getLocationCentroid, getLocationId } from '../geo-flow-util';

const { Text } = Typography;

export interface GeoFlowProps {
    locations: NodeItem[];
    flows: LinkItem[];
    selectedLocationIds: string[];
    mapDrawingControlVisible: boolean;
    slideName: string;
    terminology?: Terminology;
    resolvedPage?: ResolvedPage;
    activeTourSlide?: boolean;
    cameraRevision?: string;
    onNodeSelectionChange: (locationIds: string[], source?: 'click' | 'lasso') => void;
    selectionMode?: TourSelection['kind'];
    tourSelection?: TourSelection;
    pathModeActive?: boolean;
    pathControls?: Omit<PathControlsProps, 'active' | 'onToggle'>;
    onPathModeChange?: (active: boolean) => void;
    onPathNodeSelect?: (nodeId: string) => void;
    onResetSelection?: () => void;
    directed?: boolean;
    onViewStateChange?: (viewState: ViewState) => void;
}

type CameraViewState = ViewState & {
    transitionDuration?: number;
};

interface GeoFlowState {
    mapDrawing: boolean;
    tooltip: FlowLayerPickingInfo | undefined;
    viewState: CameraViewState;
    highlight?: Highlight;
}

const tooltipStyle: React.CSSProperties = {
    position: 'absolute',
    opacity: 0.8,
    pointerEvents: 'none',
    zIndex: 1,
    background: '#1e293b',
    color: '#fff',
    fontSize: 9,
    borderRadius: 4,
    padding: 5,
    maxWidth: 300,
    maxHeight: 300,
    overflow: 'hidden',
    boxShadow: '0px 0px 4px #ccc',
};

class GeoFlow extends React.PureComponent<GeoFlowProps, GeoFlowState> {
    private ignoreMapClicksThrough = -Infinity;
    private mapSize: [number, number] = [DEFAULT_MAP_WIDTH, DEFAULT_MAP_HEIGHT];
    private resizeObserver?: ResizeObserver;
    private cameraAnimation?: { frame: number };
    private locationsTree?: ReturnType<typeof getLocationsTree>;
    private preview?: Pick<GeoFlowProps, 'locations' | 'flows' | 'selectedLocationIds'> & { plan: GeoPlan };
    private geoPlanCache?: Pick<ResolvedPage, 'scene' | 'view'> & { plan: GeoPlan; active: boolean };

    constructor(props: GeoFlowProps) {
        super(props);
        this.handleKeyDown = this.handleKeyDown.bind(this);
        this.handleViewStateChange = this.handleViewStateChange.bind(this);
        this.highlight = this.highlight.bind(this);
        this.handleFlowMapHover = this.handleFlowMapHover.bind(this);
        this.handleFlowMapClick = this.handleFlowMapClick.bind(this);
        this.handleNodeSelectionButtonClick = this.handleNodeSelectionButtonClick.bind(this);
        this.handleCancelSelectionButtonClick = this.handleCancelSelectionButtonClick.bind(this);
        this.handlePathModeButtonClick = this.handlePathModeButtonClick.bind(this);
        this.handleMapFeatureDrawn = this.handleMapFeatureDrawn.bind(this);

        this.state = {
            mapDrawing: false,
            tooltip: undefined,
            viewState: { ...getOverviewViewState(props.locations, this.mapSize), transitionDuration: 0 },
        };
    }

    componentDidMount() {
        document.addEventListener('keydown', this.handleKeyDown);
        this.readMapSize();
        this.updateCamera(false);
        const map = document.getElementById('map');
        if (map && typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(this.handleMapResize);
            this.resizeObserver.observe(map);
        }
    }

    componentDidUpdate(previousProps: GeoFlowProps, previousState: GeoFlowState) {
        if (!this.cameraPaused(previousProps, previousState) && this.cameraPaused()) this.cancelCameraAnimation();
        const dataChanged = previousProps.locations !== this.props.locations;
        if (dataChanged) this.locationsTree = undefined;
        const activeChanged = previousProps.activeTourSlide !== this.props.activeTourSlide;
        // A resolved page owns its camera subject. Picking a node need not undo a manual pan.
        const activePage = this.props.activeTourSlide && !this.props.pathModeActive && this.props.resolvedPage;
        const sceneChanged =
            previousProps !== this.props &&
            (previousProps.cameraRevision !== this.props.cameraRevision ||
                previousProps.resolvedPage?.scene !== this.props.resolvedPage?.scene ||
                previousProps.resolvedPage?.view !== this.props.resolvedPage?.view ||
                (activePage
                    ? previousProps.slideName !== this.props.slideName
                    : previousProps.flows !== this.props.flows ||
                      this.sceneKey(previousProps) !== this.sceneKey(this.props)));
        const resumed = this.cameraPaused(previousProps, previousState) && !this.cameraPaused();
        const controlsChanged = previousProps.mapDrawingControlVisible !== this.props.mapDrawingControlVisible;
        if (
            dataChanged ||
            activeChanged ||
            (this.props.activeTourSlide && (sceneChanged || resumed || controlsChanged))
        ) {
            this.updateCamera(!dataChanged);
        }
    }

    componentWillUnmount() {
        this.cancelCameraAnimation();
        document.removeEventListener('keydown', this.handleKeyDown);
        this.resizeObserver?.disconnect();
    }

    private sceneKey(props: GeoFlowProps): string {
        return JSON.stringify([
            props.slideName,
            props.selectedLocationIds,
            props.tourSelection,
            props.directed,
            props.pathModeActive,
            props.selectionMode,
            props.activeTourSlide,
        ]);
    }

    private interaction() {
        return { highlight: this.state.highlight, onHover: this.handleFlowMapHover, onClick: this.handleFlowMapClick };
    }

    private getResolvedPlan({ scene, view }: ResolvedPage): GeoPlan {
        const active = this.props.activeTourSlide !== false;
        if (
            this.geoPlanCache?.scene !== scene ||
            this.geoPlanCache.view !== view ||
            this.geoPlanCache.active !== active
        ) {
            this.geoPlanCache = { scene, view, active, plan: projectGeo(scene, view, 'interactive', active) };
        }
        return this.geoPlanCache.plan;
    }

    private createScene(plan: GeoPlan): SlideScene {
        return { layers: createGeoLayers(plan, this.interaction()), focus: plan.focus };
    }

    private effectiveSlideName(slideName: string, selection?: TourSelection) {
        const hasPathSelection = selection?.kind === 'path' || this.props.selectionMode === 'path';
        // Editing takes precedence, but a completed draft must not obscure an active extension.
        const preview =
            this.props.pathModeActive ||
            (hasPathSelection && !this.props.activeTourSlide && !slideName.startsWith('path-'));
        return preview ? 'path-node-count' : slideName;
    }

    private getCurrentPlan(): GeoPlan | undefined {
        const { locations, flows, slideName, selectedLocationIds, tourSelection, resolvedPage, directed } = this.props;
        const effectiveName = this.effectiveSlideName(slideName, tourSelection);
        const route = resolvedPage?.scene.route;
        const supplied = route
            ? route.id === effectiveName && (route.candidateIds !== undefined) === Boolean(this.props.pathModeActive)
            : effectiveName === slideName;
        const page =
            supplied && resolvedPage
                ? resolvedPage
                : standaloneGeoPage(
                      effectiveName,
                      locations,
                      flows,
                      selectedLocationIds,
                      tourSelection,
                      directed,
                      this.props.pathModeActive,
                  );
        if (page) return this.getResolvedPlan(page);
        this.geoPlanCache = undefined;
        return undefined;
    }

    private getCurrentScene(): SlideScene {
        const plan = this.getCurrentPlan();
        if (plan?.layers.length) {
            this.preview = undefined;
            return this.createScene(plan);
        }
        // Hover and camera changes only affect DeckGL props. Replace the preview on the next selection or dataset.
        const { locations, flows, selectedLocationIds } = this.props;
        if (
            this.preview?.locations !== locations ||
            this.preview.flows !== flows ||
            this.preview.selectedLocationIds !== selectedLocationIds
        ) {
            this.preview = {
                locations,
                flows,
                selectedLocationIds,
                plan: previewPlan(locations, flows, selectedLocationIds),
            };
        }
        return this.createScene(this.preview.plan);
    }

    private cameraPaused(props = this.props, state = this.state): boolean {
        return Boolean(
            props.pathModeActive ||
                state.mapDrawing ||
                props.slideName === 'pair-selection' ||
                props.slideName === 'subgraph-selection',
        );
    }

    private readMapSize(): boolean {
        const map = document.getElementById('map');
        if (!map || map.clientWidth <= 0 || map.clientHeight <= 0) return false;
        if (this.mapSize[0] === map.clientWidth && this.mapSize[1] === map.clientHeight) return false;
        this.mapSize = [map.clientWidth, map.clientHeight];
        return true;
    }

    private handleMapResize = () => {
        if (this.readMapSize() && this.props.activeTourSlide) this.updateCamera(false);
    };

    private updateCamera(animate = true) {
        this.cancelCameraAnimation();
        if (this.cameraPaused()) return;
        const overview = getOverviewViewState(this.props.locations, this.mapSize);
        const target = this.props.activeTourSlide
            ? getFocusViewState(
                  this.getCurrentPlan()?.focus,
                  this.props.locations,
                  this.mapSize,
                  overview,
                  this.props.mapDrawingControlVisible,
              )
            : overview;
        const current = this.state.viewState;
        const sameView =
            Math.abs(current.longitude - target.longitude) < 1e-6 &&
            Math.abs(current.latitude - target.latitude) < 1e-6 &&
            Math.abs(current.zoom - target.zoom) < 1e-4 &&
            (current.bearing ?? 0) === (target.bearing ?? 0) &&
            (current.pitch ?? 0) === (target.pitch ?? 0);
        if (sameView) return;
        const reducedMotion =
            typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const applyView = (view: ViewState) => {
            const viewState: CameraViewState = { ...view, transitionDuration: 0 };
            this.setState({ viewState, highlight: undefined, tooltip: undefined });
            this.props.onViewStateChange?.(viewState);
        };
        if (!animate || reducedMotion || typeof requestAnimationFrame === 'undefined') {
            applyView(target);
            return;
        }

        // Own the animation so entering a drawing tool or manually moving the
        // map can stop it at the displayed frame, including mid-transition.
        const animation = { frame: 0 };
        this.cameraAnimation = animation;
        const longitudeDelta = ((((target.longitude - current.longitude) % 360) + 540) % 360) - 180;
        const bearingDelta = (((((target.bearing ?? 0) - (current.bearing ?? 0)) % 360) + 540) % 360) - 180;
        let started: number | undefined;
        const step = (timestamp: number) => {
            if (this.cameraAnimation !== animation) return;
            started ??= timestamp;
            const progress = Math.min(1, (timestamp - started) / 600);
            const eased = progress * progress * (3 - 2 * progress);
            const view = {
                longitude: current.longitude + longitudeDelta * eased,
                latitude: current.latitude + (target.latitude - current.latitude) * eased,
                zoom: current.zoom + (target.zoom - current.zoom) * eased,
                bearing: (current.bearing ?? 0) + bearingDelta * eased,
                pitch: (current.pitch ?? 0) + ((target.pitch ?? 0) - (current.pitch ?? 0)) * eased,
            };
            if (progress < 1) animation.frame = requestAnimationFrame(step);
            else this.cameraAnimation = undefined;
            applyView(progress === 1 ? target : view);
        };
        animation.frame = requestAnimationFrame(step);
    }

    private cancelCameraAnimation() {
        if (!this.cameraAnimation) return;
        cancelAnimationFrame(this.cameraAnimation.frame);
        this.cameraAnimation = undefined;
    }

    handleKeyDown(evt: Event) {
        if ((evt as KeyboardEvent).key === ESC_KEY) {
            if (this.props.pathModeActive) {
                evt.preventDefault?.();
                this.handleCancelSelectionButtonClick();
                return;
            }
            if (this.state.mapDrawing) {
                this.setState({ mapDrawing: false });
            }
            this.setState({
                tooltip: undefined,
                highlight: undefined,
            });
        }
    }

    handleViewStateChange = ({
        viewState,
        interactionState,
    }: {
        viewState: CameraViewState;
        interactionState?: { inTransition?: boolean };
    }) => {
        // Ignore a leftover manual inertia frame after a slide takes control.
        // Direct user gestures include transitionDuration, even when it is zero.
        if (this.cameraAnimation && interactionState?.inTransition && viewState.transitionDuration === undefined)
            return;
        this.cancelCameraAnimation();
        this.setState({
            viewState,
            highlight: undefined,
        });
        const { onViewStateChange } = this.props;
        if (onViewStateChange) {
            onViewStateChange(viewState);
        }
        const { tooltip } = this.state;
        if (tooltip) {
            this.setState({ tooltip: undefined });
        }
    };

    renderTooltip() {
        const { tooltip } = this.state;
        if (!tooltip) {
            return null;
        }
        const { object, x, y } = tooltip;
        if (!object) {
            return null;
        }
        return (
            <pre
                style={{
                    ...tooltipStyle,
                    left: x,
                    top: y,
                }}>
                {object['_nid'] !== undefined ? (
                    <Space direction="vertical" className="p-2">
                        <Text className="!text-white">{`Name: ${object['name']}`}</Text>
                        <Text className="!text-white">{`ID: ${object['id']}`}</Text>
                        <Text className="!text-white">{`Longitude: ${object['lon']}`}</Text>
                        <Text className="!text-white">{`Latitude: ${object['lat']}`}</Text>
                    </Space>
                ) : object['_lid'] !== undefined ? (
                    <Space direction="vertical" className="p-2">
                        <Text className="!text-white">{`Origin: ${object['origin']}`}</Text>
                        <Text className="!text-white">{`Destination: ${object['dest']}`}</Text>
                        <Text className="!text-white">{`${formatTitle('Weight', this.props.terminology)}: ${
                            object['weight']
                        }`}</Text>
                    </Space>
                ) : undefined}
            </pre>
        );
    }

    highlight(highlight: Highlight | undefined, info?: FlowLayerPickingInfo) {
        this.setState({ highlight, tooltip: info });
    }

    handleFlowMapHover(info: FlowLayerPickingInfo) {
        if (this.state.mapDrawing) {
            return;
        }

        const { type, object } = info;
        switch (type) {
            case PickingType.FLOW: {
                if (!object) {
                    this.highlight(undefined);
                } else {
                    this.highlight(
                        {
                            type: HighlightType.FLOW,
                            flow: object,
                        },
                        info,
                    );
                }
                break;
            }
            case PickingType.LOCATION: {
                if (!object) {
                    this.highlight(undefined);
                } else {
                    this.highlight(
                        {
                            type: HighlightType.LOCATION,
                            locationId: getLocationId(object),
                        },
                        info,
                    );
                }
                break;
            }
        }
    }

    handleFlowMapClick(info: FlowLayerPickingInfo, event?: { srcEvent: MouseEvent }) {
        if (this.state.mapDrawing || (event && event.srcEvent.timeStamp <= this.ignoreMapClicksThrough)) {
            return;
        }
        const { type, object } = info;
        switch (type) {
            case PickingType.LOCATION: {
                if (object) {
                    let selectedLocationIds = this.props.selectedLocationIds;
                    if (selectedLocationIds.length === this.props.locations.length) {
                        selectedLocationIds = [];
                    }
                    const locationId = getLocationId(object);
                    if (this.props.selectionMode === 'path' && this.props.pathModeActive) {
                        this.props.onPathNodeSelect?.(locationId);
                        this.highlight(
                            {
                                type: HighlightType.LOCATION,
                                locationId,
                            },
                            info,
                        );
                        return;
                    }
                    const isSelected = selectedLocationIds.includes(locationId);
                    let next: string[] | undefined;
                    if (this.props.selectionMode === 'path') {
                        next = isSelected ? selectedLocationIds : [...selectedLocationIds, locationId];
                    } else if (this.props.selectionMode === 'none' || this.props.selectionMode === 'two-nodes') {
                        next = isSelected
                            ? selectedLocationIds.filter((id) => id !== locationId)
                            : [...selectedLocationIds, locationId].slice(-2);
                    } else if (isSelected) {
                        next = [];
                    } else {
                        next = [locationId];
                    }
                    this.props.onNodeSelectionChange(next, 'click');

                    this.highlight(
                        {
                            type: HighlightType.LOCATION,
                            locationId: locationId,
                        },
                        info,
                    );
                    if (next.length > 0) {
                        message.info({
                            key: 'message-node-selection',
                            content: plainText(copy`Selected node ID: ${locationId}`, this.props.terminology),
                            icon: <InfoCircleTwoTone className="relative !-top-0.5" />,
                            duration: 1,
                        });
                    }
                } else {
                    this.highlight(undefined);
                }
                break;
            }
        }
    }

    handleNodeSelectionButtonClick() {
        const wasPathModeActive = Boolean(this.props.pathModeActive);
        this.setState({ mapDrawing: true, highlight: undefined, tooltip: undefined }, () => {
            if (wasPathModeActive) this.props.onPathModeChange?.(false);
        });
    }

    handleCancelSelectionButtonClick() {
        this.setState({ mapDrawing: false, tooltip: undefined, highlight: undefined }, () => {
            if (this.props.pathModeActive) {
                this.props.onPathModeChange?.(false);
            }
        });
    }

    handlePathModeButtonClick() {
        this.setState({ mapDrawing: false, highlight: undefined, tooltip: undefined }, () => {
            this.props.onPathModeChange?.(!this.props.pathModeActive);
        });
    }

    handleMapFeatureDrawn(feature: MapDrawingFeature | undefined) {
        if (this.props.pathModeActive) {
            this.setState({ mapDrawing: false });
            return;
        }
        if (feature != null) {
            // The editor finishes on anyclick and unmounts before DeckGL's
            // delayed click. Ignore that old gesture, but allow fresh clicks
            // immediately by comparing the original browser event timestamp.
            this.ignoreMapClicksThrough = performance.now();
            const { locations } = this.props;
            if (this.locationsTree?.points !== locations) this.locationsTree = getLocationsTree(locations);
            const bbox = getBbox(feature) as [number, number, number, number];
            const candidates: NodeItem[] = getLocationsInBbox(this.locationsTree, bbox) ?? [];
            const selectedIds: string[] = [];
            for (const node of candidates) {
                if (booleanPointInPolygon(getLocationCentroid(node), feature)) selectedIds.push(node.id);
            }
            if (selectedIds.length) {
                this.props.onNodeSelectionChange(selectedIds, 'lasso');
                message.info({
                    key: 'message-node-selection',
                    content: plainText(
                        copy`${selectedIds.length} ${noun('node', selectedIds.length)} selected.`,
                        this.props.terminology,
                    ),
                    icon: <InfoCircleTwoTone className="relative !-top-0.5" />,
                    duration: 1,
                });
            }
        }
        this.setState({ mapDrawing: false });
    }

    render() {
        const { mapDrawingControlVisible, pathModeActive, terminology } = this.props;
        const { mapDrawing, viewState } = this.state;
        const resetLabel = formatTitle('Reset node selection', terminology);
        const [exitLabel, exitHelp] = pathModeActive
            ? ['Exit path editing', 'Keeps the path you have built so far.']
            : mapDrawing
            ? ['Cancel polygon drawing', copy`Discards the unfinished polygon and keeps your selected nodes.`]
            : ['Exit drawing mode', copy`No drawing tool is active. Use ${resetLabel} to clear selected nodes.`];

        // FlowMap's bundled layer declarations differ from the DeckGL React bindings.
        const deckglLayers: any[] = this.getCurrentScene().layers;

        return (
            <>
                <DeckGL
                    layers={deckglLayers}
                    style={{ mixBlendMode: 'multiply' }}
                    getCursor={({ isDragging }) => (isDragging ? 'grabbing' : mapDrawing ? 'crosshair' : 'default')}
                    viewState={viewState}
                    onViewStateChange={this.handleViewStateChange}
                    controller={{ doubleClickZoom: false }}
                    ContextProvider={MapContext.Provider}
                    glOptions={{ preserveDrawingBuffer: true }}>
                    {MAPBOX_TOKEN && (
                        <StaticMap
                            mapboxApiAccessToken={MAPBOX_TOKEN}
                            mapStyle={MAPBOX_STYLE}
                            preserveDrawingBuffer={true}
                        />
                    )}
                    {mapDrawing && (
                        <MapDrawingEditor
                            mapDrawingMode={MapDrawingMode.POLYGON}
                            onFeatureDrawn={this.handleMapFeatureDrawn}
                        />
                    )}
                </DeckGL>
                {mapDrawingControlVisible && (
                    <Button.Group className="map-selection-controls !absolute top-0 right-0 m-4 lite-version">
                        <Space direction="vertical" size={1}>
                            <Tooltip title="Filter by drawing a polygon" placement="left">
                                <Button
                                    className={`map-selection-button ${mapDrawing ? 'is-active' : ''}`}
                                    icon={<GatewayOutlined className="!text-white" />}
                                    onClick={this.handleNodeSelectionButtonClick}
                                />
                            </Tooltip>
                            {this.props.pathControls && (
                                <PathControls
                                    {...this.props.pathControls}
                                    active={Boolean(pathModeActive)}
                                    onToggle={this.handlePathModeButtonClick}
                                />
                            )}
                            <Tooltip
                                placement="left"
                                trigger={['hover', 'focus']}
                                title={
                                    <>
                                        <strong>
                                            {exitLabel}
                                            {(pathModeActive || mapDrawing) && ' (Esc)'}
                                        </strong>
                                        <div>{plainText(exitHelp, terminology)}</div>
                                    </>
                                }>
                                <Button
                                    className="map-selection-button"
                                    aria-label={exitLabel}
                                    aria-keyshortcuts="Escape"
                                    icon={<CloseOutlined className="!text-white" />}
                                    onClick={this.handleCancelSelectionButtonClick}
                                />
                            </Tooltip>
                            <Tooltip title={resetLabel} placement="left">
                                <Button
                                    className="map-selection-button"
                                    aria-label={resetLabel}
                                    icon={<SyncOutlined className="!text-white" />}
                                    onClick={this.props.onResetSelection}
                                />
                            </Tooltip>
                        </Space>
                    </Button.Group>
                )}
                {this.renderTooltip()}
            </>
        );
    }

    getHighestClosenessCentralityLayer(
        locations: NodeItem[],
        flows: LinkItem[],
        extremeIndex = 0,
        directed = this.props.directed ?? false,
    ) {
        const page = closenessPageAt(standaloneView(locations, flows, directed, undefined, 'flow'), extremeIndex);
        const mark = this.getResolvedPlan(page).layers[1];
        return createGeoLayer(mark ?? geoOverview([], []), this.interaction());
    }

    getSlideScene(
        slideName: string,
        locations: NodeItem[],
        flows: LinkItem[],
        selectedIds: string[],
        tourSelection?: TourSelection,
        directed = this.props.directed,
    ): SlideScene {
        const effectiveSlideName = this.effectiveSlideName(slideName, tourSelection);
        const page = standaloneGeoPage(
            effectiveSlideName,
            locations,
            flows,
            selectedIds,
            tourSelection,
            directed,
            this.props.pathModeActive,
        );
        if (page) return this.createScene(this.getResolvedPlan(page));
        this.geoPlanCache = undefined;
        return { layers: [] };
    }

    getSlideLayers(
        slideName: string,
        locations: NodeItem[],
        flows: LinkItem[],
        selectedIds: string[],
        tourSelection?: TourSelection,
        directed = this.props.directed,
    ) {
        return this.getSlideScene(slideName, locations, flows, selectedIds, tourSelection, directed).layers;
    }
}

export default GeoFlow;
