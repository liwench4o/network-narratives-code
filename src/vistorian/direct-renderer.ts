import { toNetPanoramaSpec } from './netpanorama-spec';
import { assetUrl } from '../asset-url';
import type { Terminology } from '../interfaces';
import type { CanonicalNetwork } from './canonical-network';
import { enhanceLinkTypeLegend, type LinkTypeLegend } from './link-type-legend';

export interface NetPanoramaSelection {
    nodes: Array<{ id: string | number }>;
    links: Array<{ id: string | number; data?: Record<string, unknown> }>;
}

/** Link membership policy used by a semantic focus. */
export type SemanticLinkMode = 'exact' | 'incident' | 'cross-group';

export interface SemanticFocus {
    nodeIds: string[];
    linkIds: string[];
    /** Omit for the whole background. An empty array leaves only the highlighted links. */
    contextLinkIds?: string[];
    nodeColors?: Record<string, string>;
    nodeOpacities?: Record<string, number>;
    linkColors?: Record<string, string>;
    linkOpacities?: Record<string, number>;
    emphasizedNodeIds?: string[];
    emphasizedLinkIds?: string[];
    /** `incident` expands from focused nodes; the other modes stay exact. */
    linkMode?: SemanticLinkMode;
}

export interface NetPanoramaViewer {
    state?: {
        network?: {
            nodes: Array<{ id: string | number }>;
            links: Array<{ id: string | number; data?: Record<string, unknown> }>;
        };
        selectedNodes?: NetPanoramaSelection;
        time?: unknown;
        [name: string]: unknown;
    };
    setParam?: (name: string, value: unknown, notify?: boolean) => void | Promise<void>;
    handler?: {
        handlers?: () => Array<{ type: string; handler: (...args: unknown[]) => void }>;
        off?: (type: string, handler: (...args: unknown[]) => void) => void;
    };
    renderer?: {
        resize?: (width: number, height: number, origin?: number[], scale?: number) => unknown;
        render?: (scene: unknown) => unknown;
    };
    width?: number;
    height?: number;
    sceneGraph?: unknown;
    vegaDiv?: HTMLElement;
    renderToSVG?: (...args: unknown[]) => unknown;
    rendererType?: string;
    _transform?: { x: number; y: number; k: number };
    _origin?: number[];
    _zoom?: number;
    stop?: () => void;
    dispose?: () => void;
    destroy?: () => void;
    finalize?: () => void;
}

export interface NetPanoramaRenderOptions {
    renderer: 'svg' | 'canvas';
    paramCallbacks: Record<string, (value: unknown) => void>;
    onError?: (error: unknown) => void;
}

export interface NetPanoramaRuntime {
    render: (
        template: string,
        params: Record<string, unknown>,
        containerId: string,
        options: NetPanoramaRenderOptions,
    ) => Promise<NetPanoramaViewer | undefined>;
}

export type RuntimeLoader = () => Promise<NetPanoramaRuntime>;

export interface DirectRendererOptions {
    containerId: string;
    assetBaseUrl?: string;
    template?: 'nodelink' | 'nodelink-safe';
    showLabels?: boolean;
    renderer?: 'svg' | 'canvas';
    timeoutMs?: number;
    onSelection?: (nodeIds: string[]) => void;
    onHover?: (nodeId?: string) => void;
    onTimeRange?: (range: [number, number]) => void;
    onLinkTypeFilterChange?: (types: string[]) => void;
    onError?: (error: Error) => void;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_COLORS = [
    '#F28527',
    '#C7382C',
    '#3575B1',
    '#61B14E',
    '#EBC94F',
    '#45C1E8',
    '#9E66E4',
    '#E44CD5',
    '#A06235',
    '#B2ACA8',
];
const DEFAULT_SHAPES = ['circle', 'square', 'cross', 'diamond', 'triangle'];
const nativeRuntimeLoads = new Map<string, Promise<NetPanoramaRuntime>>();
let directRendererInstance = 0;

function asError(error: unknown): Error {
    return error instanceof Error ? error : new Error(String(error));
}

function numberTime(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value instanceof Date) return value.getTime();
    const number = Date.parse(String(value));
    if (!Number.isFinite(number)) throw new Error(`Invalid time range value: ${String(value)}`);
    return number;
}

type ViewerLink = NetPanoramaSelection['links'][number];

function semanticEndpointId(value: unknown): string | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'object') {
        const datum = value as { id?: unknown; data?: { id?: unknown } };
        const id = datum.id ?? datum.data?.id;
        return id === undefined || id === null ? undefined : String(id);
    }
    return String(value);
}

function defaultRuntimeLoader(baseUrl: string): RuntimeLoader {
    const url = `${baseUrl.replace(/\/$/, '')}/lib/netpanorama-template-viewer/index.js`;
    return async () => {
        const cached = nativeRuntimeLoads.get(url);
        if (cached) return cached;
        // The runtime is deliberately kept outside the application webpack graph.
        // Webpack leaves this native dynamic import untouched for the browser.
        const load = import(/* webpackIgnore: true */ url) as unknown as Promise<NetPanoramaRuntime>;
        nativeRuntimeLoads.set(url, load);
        load.catch(() => {
            if (nativeRuntimeLoads.get(url) === load) nativeRuntimeLoads.delete(url);
        });
        return load;
    };
}

/** Direct, same-origin Vistorian 2.0 renderer with an injectable runtime for tests. */
export class DirectRenderer {
    private readonly options: DirectRendererOptions;
    private readonly loadRuntime: RuntimeLoader;
    private readonly instanceId = ++directRendererInstance;
    private viewer: NetPanoramaViewer | undefined;
    private linkIndex?: { links: ViewerLink[]; byId: Map<string, ViewerLink> };
    private container: HTMLElement | undefined;
    private mountTarget: HTMLElement | undefined;
    private readonly mountTargets = new Map<number, HTMLElement>();
    private resizeObserver: ResizeObserver | undefined;
    private resizeListener: (() => void) | undefined;
    private resizeFrame: number | ReturnType<typeof setTimeout> | undefined;
    private resizeFrameIsRaf = false;
    private readonly timeoutCancels = new Map<ReturnType<typeof setTimeout>, () => void>();
    private disposed = false;
    private generation = 0;
    private pendingSelection: { nodes: string[]; links: string[] } | undefined;
    private pendingTimeRange: [number, number] | undefined;
    private pendingTemporalInactiveNodes?: string[];
    private pendingLinkTypeFilter: string[] | undefined;
    private pendingNodeColorOverrides: Record<string, string> | undefined;
    private pendingSelectionHalos: Record<string, string> | undefined;
    private pendingSemanticFocus: SemanticFocus | null | undefined;
    private appliedSelectionKey: string | undefined;
    private appliedTimeRangeKey: string | undefined;
    private appliedTemporalInactiveKey?: string;
    private appliedLinkTypeFilterKey: string | undefined;
    private appliedNodeColorOverridesKey: string | undefined;
    private appliedSelectionHalosKey: string | undefined;
    private appliedSemanticFocusKey: string | undefined;
    private linkTypeLegend?: LinkTypeLegend;
    private terminology?: Terminology;

    constructor(options: DirectRendererOptions, runtimeLoader?: RuntimeLoader) {
        this.options = options;
        this.loadRuntime = runtimeLoader ?? defaultRuntimeLoader(options.assetBaseUrl ?? assetUrl('vistorian2'));
    }

    async mount(network: CanonicalNetwork): Promise<void> {
        try {
            await this.mountInternal(network);
        } catch (error) {
            const normalized = asError(error);
            if (!this.disposed && !/Direct renderer was disposed/.test(normalized.message)) {
                if (this.container && this.generation > 0)
                    this.reportDiagnostics(this.container, 'error', undefined, undefined, undefined, normalized);
                this.options.onError?.(normalized);
            }
            throw normalized;
        }
    }

    private async mountInternal(network: CanonicalNetwork): Promise<void> {
        this.disposed = false;
        this.appliedSelectionKey = undefined;
        this.appliedTimeRangeKey = undefined;
        this.appliedTemporalInactiveKey = '[]';
        this.appliedLinkTypeFilterKey = undefined;
        this.appliedNodeColorOverridesKey = undefined;
        this.appliedSelectionHalosKey = undefined;
        this.appliedSemanticFocusKey = undefined;
        const container = this.findContainer();
        this.container = container;
        this.detachViewer();
        this.cancelTimeouts();
        // A superseded mount owns the commands queued while its viewer was loading.
        if (this.mountTargets.size) this.clearPendingCommands();
        this.clearMountTargets();
        const generation = ++this.generation;
        this.reportDiagnostics(container, 'loading', undefined, network.nodes.length, network.links.length);
        if (network.nodes.length === 0) {
            this.clearPendingCommands();
            throw new Error('Cannot render an empty network');
        }
        const target = this.createMountTarget(container, generation);

        try {
            const runtime = await this.withTimeout(this.loadRuntime(), 'runtime loading');
            if (this.disposed || generation !== this.generation) throw new Error('Direct renderer was disposed');

            const template = this.options.template ?? 'nodelink';
            const spec = toNetPanoramaSpec(network, template);
            const rect = container.getBoundingClientRect();
            const params: Record<string, unknown> = {
                dataDefinition: JSON.stringify(spec.data),
                networksDefinition: JSON.stringify(spec.network),
                width: Math.max(1, rect.width || 800),
                height: Math.max(1, rect.height || 600),
                // This template flag only enables a stroke gradient. The pinned Canvas
                // renderer lacks link bounds for gradients. Keep direction in the data.
                isDirected: JSON.stringify(network.directed && this.options.renderer !== 'canvas'),
                nodeAttributes: ['degree'],
                nodeTypeInShape: 'false',
                nodeTypeShapeScheme: DEFAULT_SHAPES,
                colorScheme: DEFAULT_COLORS,
                nodeClusterColors: this.pendingNodeColorOverrides ? { ...this.pendingNodeColorOverrides } : {},
                tourFocusActive: 'false',
                tourFocus: { nodes: [], links: [] },
                // Ivy substitutes these values into a JSON template before parsing it.
                tourNodeColors: JSON.stringify({}),
                tourNodeOpacities: JSON.stringify({}),
                tourLinkColors: JSON.stringify({}),
                tourLinkOpacities: JSON.stringify({}),
                tourEmphasis: { nodes: [], links: [] },
                tourLinkMode: JSON.stringify('exact'),
                nodeLabel: '"(datum.data && datum.data._label) ? datum.data._label : datum.id"',
                linkTypeFilter: this.pendingLinkTypeFilter ? [...this.pendingLinkTypeFilter] : [],
                showLabels: this.options.showLabels ?? true,
                ...(network.time
                    ? {
                          time: [numberTime(network.time.min), numberTime(network.time.max)],
                      }
                    : {}),
            };
            const renderOptions: NetPanoramaRenderOptions = {
                renderer: this.options.renderer ?? 'svg',
                onError: (error) => {
                    if (this.disposed || generation !== this.generation) return;
                    this.appliedSelectionKey = undefined;
                    this.appliedTimeRangeKey = undefined;
                    this.appliedTemporalInactiveKey = undefined;
                    this.appliedLinkTypeFilterKey = undefined;
                    this.appliedNodeColorOverridesKey = undefined;
                    this.appliedSelectionHalosKey = undefined;
                    this.appliedSemanticFocusKey = undefined;
                    this.linkIndex = undefined;
                    this.options.onError?.(asError(error));
                },
                paramCallbacks: {
                    selectedNodes: (value) => this.handleSelection(value, generation),
                    hoveredNode: (value) => this.handleHover(value, generation),
                    time: (value) => this.handleTimeRange(value, generation),
                },
            };

            const renderPromise = runtime.render(
                `${(this.options.assetBaseUrl ?? assetUrl('vistorian2')).replace(
                    /\/$/,
                    '',
                )}/templates/${template}.json`,
                params,
                target.id,
                renderOptions,
            );
            const guardedRender = renderPromise.then((resolvedViewer) => {
                if (this.disposed || generation !== this.generation) {
                    this.disposeViewer(resolvedViewer);
                    throw new Error('Direct renderer was disposed');
                }
                return resolvedViewer;
            });
            const viewer = await this.withTimeout(guardedRender, 'viewer rendering');
            if (this.disposed || generation !== this.generation) {
                this.disposeViewer(viewer);
                throw new Error('Direct renderer was disposed');
            }
            this.assertViewerCapabilities(viewer, target);
            this.markControlSurface(target);
            this.markVisualizationSurface(viewer);
            if (this.disposed || generation !== this.generation) {
                this.disposeViewer(viewer);
                throw new Error('Direct renderer was disposed');
            }
            this.mountTargets.delete(generation);
            this.viewer = viewer;
            this.mountTarget = target;
            this.linkTypeLegend = enhanceLinkTypeLegend(
                viewer?.vegaDiv,
                (types) => {
                    if (this.disposed || generation !== this.generation) return;
                    this.setLinkTypeFilter(types);
                    this.options.onLinkTypeFilterChange?.(types);
                },
                this.terminology,
            );
            this.installResizeHandling(generation);
            const pendingTimeRange = this.pendingTimeRange;
            const pendingTemporalInactiveNodes = this.pendingTemporalInactiveNodes;
            const pendingSelection = this.pendingSelection;
            const pendingLinkTypeFilter = this.pendingLinkTypeFilter;
            const pendingNodeColorOverrides = this.pendingNodeColorOverrides;
            const pendingSelectionHalos = this.pendingSelectionHalos;
            const pendingSemanticFocus = this.pendingSemanticFocus;
            this.clearPendingCommands();
            if (pendingTimeRange) {
                this.appliedTimeRangeKey = JSON.stringify(pendingTimeRange);
                this.applyTimeRange(pendingTimeRange);
            }
            if (pendingTemporalInactiveNodes) this.setTemporalInactiveNodes(pendingTemporalInactiveNodes);
            if (pendingSelection) {
                this.appliedSelectionKey = JSON.stringify(pendingSelection);
                this.applySelection(pendingSelection.nodes, pendingSelection.links);
            }
            if (pendingLinkTypeFilter) {
                this.appliedLinkTypeFilterKey = JSON.stringify(pendingLinkTypeFilter);
                this.applyLinkTypeFilter(pendingLinkTypeFilter);
            }
            if (pendingNodeColorOverrides) {
                this.appliedNodeColorOverridesKey = JSON.stringify(pendingNodeColorOverrides);
                this.applyNodeColorOverrides(pendingNodeColorOverrides);
            }
            if (pendingSelectionHalos) {
                this.appliedSelectionHalosKey = JSON.stringify(pendingSelectionHalos);
                this.applySelectionHalos(pendingSelectionHalos);
            }
            if (pendingSemanticFocus !== undefined) {
                this.appliedSemanticFocusKey = JSON.stringify(pendingSemanticFocus);
                this.applySemanticFocus(pendingSemanticFocus ?? undefined);
            }
            const renderedNetwork = viewer?.state?.network;
            this.reportDiagnostics(
                container,
                'ready',
                viewer,
                renderedNetwork?.nodes.length,
                renderedNetwork?.links.length,
            );
        } catch (error) {
            this.removeMountTarget(target);
            this.mountTargets.delete(generation);
            const normalized = asError(error);
            const ownsGeneration = generation === this.generation;
            if (ownsGeneration) {
                this.clearPendingCommands();
                if (this.viewer) this.detachViewer();
            }
            if (/Timed out/.test(normalized.message) && ownsGeneration) {
                this.generation += 1;
                this.detachViewer();
            }
            throw normalized;
        }
    }

    /** Fade people outside the period independently of focus, selection and cluster colors. */
    setTemporalInactiveNodes(ids: readonly string[]): void {
        if (!this.viewer) {
            this.pendingTemporalInactiveNodes = [...ids];
            return;
        }
        const key = JSON.stringify(ids);
        if (key === this.appliedTemporalInactiveKey) return;
        this.appliedTemporalInactiveKey = key;
        this.viewer.setParam?.('temporalInactiveNodes', Object.fromEntries(ids.map((id) => [id, true])), false);
    }

    setTimeRange(start: number, end: number): void {
        const range: [number, number] = [numberTime(start), numberTime(end)];
        if (!this.viewer) {
            this.pendingTimeRange = range;
            return;
        }
        const key = JSON.stringify(range);
        if (key === this.appliedTimeRangeKey) return;
        this.appliedTimeRangeKey = key;
        this.applyTimeRange(range);
    }

    setSelection(nodeIds: string[], linkIds: string[] = []): void {
        const selection = { nodes: [...nodeIds], links: [...linkIds] };
        if (!this.viewer) {
            this.pendingSelection = selection;
            return;
        }
        const key = JSON.stringify(selection);
        if (key === this.appliedSelectionKey) return;
        this.appliedSelectionKey = key;
        this.applySelection(selection.nodes, selection.links);
    }

    /** The legend can mount asynchronously. Its labels never enter the viewer's graph parameters. */
    setTerminology(terms: Terminology): void {
        if (this.terminology === terms) return;
        this.terminology = terms;
        this.linkTypeLegend?.setTerminology(terms);
    }

    setLinkTypeFilter(types: string[]): void {
        const filter = Array.from(new Set(types.filter((type): type is string => typeof type === 'string')));
        if (!this.viewer) {
            this.pendingLinkTypeFilter = filter;
            return;
        }
        const key = JSON.stringify(filter);
        if (key === this.appliedLinkTypeFilterKey) return;
        this.appliedLinkTypeFilterKey = key;
        this.applyLinkTypeFilter(filter);
    }

    setNodeColorOverrides(overrides: Record<string, string>): void {
        const colors = Object.fromEntries(
            Object.entries(overrides).filter(
                ([nodeId, color]) => typeof nodeId === 'string' && typeof color === 'string' && color.length > 0,
            ),
        );
        if (!this.viewer) {
            this.pendingNodeColorOverrides = colors;
            return;
        }
        const key = JSON.stringify(colors);
        if (key === this.appliedNodeColorOverridesKey) return;
        this.appliedNodeColorOverridesKey = key;
        this.applyNodeColorOverrides(colors);
    }

    /**
     * Halos behind the user's selected nodes, keyed by node id, with the CSS
     * color of each halo. They mark the selection independently of the tour
     * focus, so they stay visible while a group is being picked and on every
     * slide; nodes without an entry keep the plain selection style.
     */
    setSelectionHalos(halos: Record<string, string>): void {
        const colors = Object.fromEntries(
            Object.entries(halos).filter(
                ([nodeId, color]) => typeof nodeId === 'string' && typeof color === 'string' && color.length > 0,
            ),
        );
        if (!this.viewer) {
            this.pendingSelectionHalos = colors;
            return;
        }
        const key = JSON.stringify(colors);
        if (key === this.appliedSelectionHalosKey) return;
        this.appliedSelectionHalosKey = key;
        this.applySelectionHalos(colors);
    }

    setSemanticFocus(focus?: SemanticFocus): void {
        const next = focus
            ? {
                  nodeIds: [...focus.nodeIds],
                  linkIds: [...focus.linkIds],
                  contextLinkIds: focus.contextLinkIds?.slice(),
                  nodeColors: { ...focus.nodeColors },
                  nodeOpacities: { ...focus.nodeOpacities },
                  linkColors: { ...focus.linkColors },
                  linkOpacities: { ...focus.linkOpacities },
                  emphasizedNodeIds: [...(focus.emphasizedNodeIds || [])],
                  emphasizedLinkIds: [...(focus.emphasizedLinkIds || [])],
                  linkMode: focus.linkMode || 'exact',
              }
            : undefined;
        if (!this.viewer) {
            this.pendingSemanticFocus = next ?? null;
            return;
        }
        const key = JSON.stringify(next ?? null);
        if (key === this.appliedSemanticFocusKey) return;
        this.appliedSemanticFocusKey = key;
        this.applySemanticFocus(next);
    }

    private clearPendingCommands(): void {
        this.pendingSelection = undefined;
        this.pendingTimeRange = undefined;
        this.pendingTemporalInactiveNodes = undefined;
        this.pendingLinkTypeFilter = undefined;
        this.pendingNodeColorOverrides = undefined;
        this.pendingSelectionHalos = undefined;
        this.pendingSemanticFocus = undefined;
    }

    dispose(): void {
        this.disposed = true;
        this.generation += 1;
        this.cancelTimeouts();
        this.clearPendingCommands();
        this.appliedSelectionKey = undefined;
        this.appliedTimeRangeKey = undefined;
        this.appliedTemporalInactiveKey = undefined;
        this.appliedLinkTypeFilterKey = undefined;
        this.appliedNodeColorOverridesKey = undefined;
        this.appliedSelectionHalosKey = undefined;
        this.appliedSemanticFocusKey = undefined;
        this.detachViewer();
        this.clearMountTargets();
        if (this.container) this.reportDiagnostics(this.container, 'disposed');
    }

    private findContainer(): HTMLElement {
        const documentValue = typeof document === 'undefined' ? undefined : document;
        const container = documentValue?.getElementById(this.options.containerId);
        if (!container) throw new Error(`Vistorian container #${this.options.containerId} was not found`);
        return container;
    }

    private hasVisualization(container: HTMLElement): boolean {
        return container.getElementsByTagName('svg').length > 0 || container.getElementsByTagName('canvas').length > 0;
    }

    private createMountTarget(container: HTMLElement, generation: number): HTMLElement {
        const documentValue = typeof document === 'undefined' ? undefined : document;
        if (!documentValue?.createElement) throw new Error('Vistorian direct renderer requires a DOM document');
        const target = documentValue.createElement('div');
        // The upstream viewer positions its SVG above a selection overlay and
        // adds its controls outside the requested graph height. Contain both
        // layers here so they cannot cover the host's captions or navigation.
        container.style.position = 'relative';
        container.style.overflow = 'hidden';
        target.id = `${this.options.containerId}-direct-${this.instanceId}-${generation}`;
        target.style.width = '100%';
        target.style.height = '100%';
        target.style.position = 'relative';
        target.style.overflow = 'hidden';
        container.appendChild(target);
        this.mountTargets.set(generation, target);
        return target;
    }

    private markControlSurface(target: HTMLElement): void {
        // netpanorama-template-viewer appends its parameter controls before the
        // visualization surface. Mark that host so the app can tune layout
        // without changing the viewer's generated elements or event handlers.
        const controls = target.children?.[0] as HTMLElement | undefined;
        if (!controls) return;
        const classes = new Set((controls.className || '').split(/\s+/).filter(Boolean));
        classes.add('vistorian-controls');
        controls.className = Array.from(classes).join(' ');
    }

    private markVisualizationSurface(viewer: NetPanoramaViewer | undefined): void {
        const surface = viewer?.vegaDiv;
        if (!surface) return;
        const surfaceClasses = new Set((surface.className || '').split(/\s+/).filter(Boolean));
        surfaceClasses.add('vistorian-graph-surface');
        surface.className = Array.from(surfaceClasses).join(' ');

        const panel = surface.querySelector?.("div[style*='right: 100px']") as HTMLElement | null;
        if (!panel) return;
        const panelClasses = new Set((panel.className || '').split(/\s+/).filter(Boolean));
        panelClasses.add('vistorian-ui-panel');
        panel.className = Array.from(panelClasses).join(' ');
    }

    private assertViewerCapabilities(viewer: NetPanoramaViewer | undefined, target: HTMLElement): void {
        const network = viewer?.state?.network;
        if (!viewer || !network || !Array.isArray(network.nodes) || !Array.isArray(network.links)) {
            throw new Error('Vistorian viewer did not expose a network state');
        }
        if (network.nodes.length === 0) {
            if (this.container) this.reportDiagnostics(this.container, 'error', viewer, 0, network.links.length);
            throw new Error('Vistorian viewer produced an empty network');
        }
        if (typeof viewer.setParam !== 'function') {
            throw new Error('Vistorian viewer does not expose parameter updates');
        }
        const selectedNodes = viewer.state?.selectedNodes;
        const hasSelection =
            !!selectedNodes && Array.isArray(selectedNodes.nodes) && Array.isArray(selectedNodes.links);
        const hasTime = !!viewer.state && Object.prototype.hasOwnProperty.call(viewer.state, 'time');
        if (!hasSelection || !hasTime) {
            throw new Error('Vistorian viewer lacks selection/time parameter capabilities');
        }
        if (!this.hasVisualization(target)) throw new Error('Vistorian viewer did not produce a network visualization');
    }

    private reportDiagnostics(
        container: HTMLElement,
        status: string,
        viewer?: NetPanoramaViewer,
        nodeCount?: number,
        linkCount?: number,
        error?: Error,
    ): void {
        this.setDiagnostic(container, 'status', status);
        if (nodeCount !== undefined) this.setDiagnostic(container, 'node-count', String(nodeCount));
        if (linkCount !== undefined) this.setDiagnostic(container, 'link-count', String(linkCount));
        if (viewer) {
            this.setDiagnostic(container, 'selection-capable', String(Boolean(viewer.state?.selectedNodes)));
            this.setDiagnostic(
                container,
                'time-capable',
                String(Boolean(viewer.state && Object.prototype.hasOwnProperty.call(viewer.state, 'time'))),
            );
        }
        if (error) this.setDiagnostic(container, 'error', error.message);
        else if (status !== 'error') this.removeDiagnostic(container, 'error');
    }

    private setDiagnostic(container: HTMLElement, name: string, value: string): void {
        const attribute = `data-vistorian-direct-${name}`;
        container.setAttribute?.(attribute, value);
        const dataset = (container as HTMLElement & { dataset?: Record<string, string> }).dataset;
        const key = `vistorianDirect${name.replace(/(^|-)([a-z])/g, (_match, _prefix, character) =>
            character.toUpperCase(),
        )}`;
        if (dataset) dataset[key] = value;
    }

    private removeDiagnostic(container: HTMLElement, name: string): void {
        const attribute = `data-vistorian-direct-${name}`;
        container.removeAttribute?.(attribute);
        const dataset = (container as HTMLElement & { dataset?: Record<string, string> }).dataset;
        const key = `vistorianDirect${name.replace(/(^|-)([a-z])/g, (_match, _prefix, character) =>
            character.toUpperCase(),
        )}`;
        if (dataset) delete dataset[key];
    }

    private applyTimeRange(range: [number, number]): void {
        if (!this.viewer?.setParam || this.disposed) return;
        this.viewer.setParam('time', range, false);
    }

    private indexedLinks(links: ViewerLink[]) {
        if (this.linkIndex?.links !== links) {
            // NetPanorama may number links from zero. Imported event IDs take priority
            // when a viewer index happens to be another event's source ID.
            const byId = new Map<string, ViewerLink>();
            for (const link of links) byId.set(String(link.id), link);
            for (const link of links) {
                const sourceId = link.data?.id;
                if (sourceId != null) byId.set(String(sourceId), link);
            }
            this.linkIndex = { links, byId };
        }
        return this.linkIndex.byId;
    }

    private resolveLinks(links: ViewerLink[], ids: readonly string[] = []): Set<ViewerLink> {
        const result = new Set<ViewerLink>();
        if (!ids.length) return result;
        const byId = this.indexedLinks(links);
        for (const id of ids) {
            const link = byId.get(String(id));
            if (link) result.add(link);
        }
        return result;
    }

    private applySelection(nodeIds: string[], linkIds: string[]): void {
        const state = this.viewer?.state?.network;
        if (!state || !this.viewer?.setParam || this.disposed) return;
        const nodes = new Map(state.nodes.map((node) => [String(node.id), node]));
        const selectedLinks = this.resolveLinks(state.links, linkIds);
        const selection: NetPanoramaSelection = {
            nodes: [...new Set(nodeIds)].flatMap((id) => nodes.get(id) ?? []),
            links: selectedLinks.size ? state.links.filter((link) => selectedLinks.has(link)) : [],
        };
        this.viewer.setParam('selectedNodes', selection, false);
    }

    private applyLinkTypeFilter(types: string[]): void {
        if (!this.viewer?.setParam || this.disposed) return;
        this.viewer.setParam('linkTypeFilter', [...types], false);
        this.linkTypeLegend?.setSelection(types);
    }

    private applyNodeColorOverrides(overrides: Record<string, string>): void {
        if (!this.viewer?.setParam || this.disposed) return;
        this.viewer.setParam('nodeClusterColors', { ...overrides }, false);
    }

    private applySelectionHalos(halos: Record<string, string>): void {
        if (!this.viewer?.setParam || this.disposed) return;
        this.viewer.setParam('selectionHaloColors', { ...halos }, false);
    }

    private applySemanticFocus(focus?: SemanticFocus): void {
        const state = this.viewer?.state?.network;
        if (!state || !this.viewer?.setParam || this.disposed) return;
        const nodeIds = new Set((focus?.nodeIds || []).map(String));
        const focusedLinks = this.resolveLinks(state.links, focus?.linkIds);
        if (focus?.linkMode === 'incident' && nodeIds.size > 0) {
            // Expand one hop from the supplied nodes, independent of edge order.
            const seeds = new Set(nodeIds);
            state.links.forEach((link) => {
                const datum = link as {
                    source?: unknown;
                    target?: unknown;
                    data?: { source?: unknown; target?: unknown; source_id?: unknown; target_id?: unknown };
                };
                const source = semanticEndpointId(datum.source ?? datum.data?.source ?? datum.data?.source_id);
                const target = semanticEndpointId(datum.target ?? datum.data?.target ?? datum.data?.target_id);
                if ((source && seeds.has(source)) || (target && seeds.has(target))) {
                    focusedLinks.add(link);
                    if (source) nodeIds.add(source);
                    if (target) nodeIds.add(target);
                }
            });
        }
        const selection: NetPanoramaSelection = {
            nodes: state.nodes.filter((node) => nodeIds.has(String(node.id))),
            links: focusedLinks.size ? state.links.filter((link) => focusedLinks.has(link)) : [],
        };
        const emphasizedNodes = new Set(focus?.emphasizedNodeIds);
        const emphasizedLinks = this.resolveLinks(state.links, focus?.emphasizedLinkIds);
        const emphasis: NetPanoramaSelection = {
            nodes: state.nodes.filter((node) => emphasizedNodes.has(String(node.id))),
            links: emphasizedLinks.size ? state.links.filter((link) => emphasizedLinks.has(link)) : [],
        };
        // The template reads a single source key per event. Translate legacy viewer
        // aliases here, where the complete index can disambiguate numeric IDs.
        const linkKey = (id: string) => String(this.indexedLinks(state.links).get(id)?.data?.id ?? id);
        function linkStyles<T>(styles?: Record<string, T>) {
            if (!styles) return {};
            return Object.fromEntries(
                Object.entries(styles).map(([id, value]) => {
                    const key = linkKey(id);
                    return [key, Object.prototype.hasOwnProperty.call(styles, key) ? styles[key] : value];
                }),
            );
        }
        // The bundled viewer queues every `notify=false` update into one
        // interaction frame. Keep the activation flag last (and deactivate
        // first when clearing) so runtimes that render synchronously never
        // expose a partially updated color/selection state.
        if (focus === undefined) this.viewer.setParam('tourFocusActive', false, false);
        this.viewer.setParam('tourFocus', selection, false);
        this.viewer.setParam('tourNodeColors', { ...(focus?.nodeColors || {}) }, false);
        this.viewer.setParam('tourNodeOpacities', { ...(focus?.nodeOpacities || {}) }, false);
        this.viewer.setParam('tourLinkColors', linkStyles(focus?.linkColors), false);
        this.viewer.setParam('tourLinkOpacities', linkStyles(focus?.linkOpacities), false);
        const context = focus?.contextLinkIds;
        this.viewer.setParam(
            'tourLinkContext',
            context ? { ids: Object.fromEntries(context.map((id) => [linkKey(id), true])) } : {},
            false,
        );
        this.viewer.setParam('tourEmphasis', emphasis, false);
        this.viewer.setParam('tourLinkMode', focus?.linkMode || 'exact', false);
        if (focus !== undefined) this.viewer.setParam('tourFocusActive', true, false);
    }

    private handleSelection(value: unknown, generation: number): void {
        if (this.disposed || generation !== this.generation || !value || typeof value !== 'object') return;
        this.appliedSelectionKey = undefined;
        const selection = value as Partial<NetPanoramaSelection>;
        const nodes = Array.isArray(selection.nodes) ? selection.nodes : [];
        this.options.onSelection?.(nodes.map((node) => String(node.id)));
    }

    private handleHover(value: unknown, generation: number): void {
        if (this.disposed || generation !== this.generation) return;
        if (!value || typeof value !== 'object') {
            this.options.onHover?.(undefined);
            return;
        }
        const nodes = (value as Partial<NetPanoramaSelection>).nodes;
        this.options.onHover?.(Array.isArray(nodes) && nodes.length ? String(nodes[0].id) : undefined);
    }

    private handleTimeRange(value: unknown, generation: number): void {
        if (this.disposed || generation !== this.generation || !Array.isArray(value) || value.length < 2) return;
        this.appliedTimeRangeKey = undefined;
        try {
            this.options.onTimeRange?.([numberTime(value[0]), numberTime(value[1])]);
        } catch (error) {
            this.options.onError?.(asError(error));
        }
    }

    private installResizeHandling(generation: number): void {
        const resize = () => {
            if (this.disposed || generation !== this.generation || !this.viewer || !this.container) return;
            try {
                const rect = this.container.getBoundingClientRect();
                const width = Math.max(1, rect.width || 800);
                const height = Math.max(1, rect.height || 600);
                const viewer = this.viewer;
                const transform = viewer._transform ?? { x: 0, y: 0, k: 1 };
                const origin = [transform.x, transform.y];
                const scale = Number.isFinite(transform.k) && transform.k > 0 ? transform.k : 1;
                viewer.width = width;
                viewer.height = height;
                if (viewer.renderToSVG && viewer.vegaDiv && viewer.sceneGraph) {
                    viewer.renderToSVG(
                        viewer.vegaDiv,
                        viewer.sceneGraph,
                        width,
                        height,
                        viewer.rendererType ?? 'svg',
                        origin,
                        scale,
                    );
                } else if (viewer.renderer?.resize && viewer.renderer.render && viewer.sceneGraph) {
                    viewer.renderer.resize(width, height, origin, scale);
                    viewer.renderer.render(viewer.sceneGraph);
                } else {
                    throw new Error('Vistorian viewer does not expose a resize API');
                }
            } catch (error) {
                this.options.onError?.(asError(error));
            }
        };
        const scheduleResize = () => this.scheduleResize(resize, generation);
        const ResizeObserverCtor = typeof ResizeObserver === 'undefined' ? undefined : ResizeObserver;
        if (ResizeObserverCtor) {
            this.resizeObserver = new ResizeObserverCtor(scheduleResize);
            this.resizeObserver.observe(this.container as Element);
        } else if (typeof window !== 'undefined') {
            this.resizeListener = scheduleResize;
            window.addEventListener('resize', scheduleResize);
        }
    }

    private scheduleResize(resize: () => void, generation: number): void {
        if (this.disposed || generation !== this.generation || this.resizeFrame !== undefined) return;
        const windowValue = typeof window === 'undefined' ? undefined : window;
        if (windowValue?.requestAnimationFrame) {
            this.resizeFrameIsRaf = true;
            this.resizeFrame = windowValue.requestAnimationFrame(() => {
                this.resizeFrame = undefined;
                this.resizeFrameIsRaf = false;
                resize();
            });
        } else {
            this.resizeFrameIsRaf = false;
            this.resizeFrame = setTimeout(() => {
                this.resizeFrame = undefined;
                resize();
            }, 0);
        }
    }

    private detachViewer(): void {
        this.linkTypeLegend?.dispose();
        this.linkTypeLegend = undefined;
        this.resizeObserver?.disconnect();
        this.resizeObserver = undefined;
        if (this.resizeListener && typeof window !== 'undefined')
            window.removeEventListener('resize', this.resizeListener);
        this.resizeListener = undefined;
        if (this.resizeFrame !== undefined) {
            if (this.resizeFrameIsRaf && typeof window !== 'undefined' && window.cancelAnimationFrame)
                window.cancelAnimationFrame(this.resizeFrame as number);
            else clearTimeout(this.resizeFrame as ReturnType<typeof setTimeout>);
            this.resizeFrame = undefined;
            this.resizeFrameIsRaf = false;
        }
        this.disposeViewer(this.viewer);
        this.viewer = undefined;
        this.linkIndex = undefined;
        this.removeMountTarget(this.mountTarget);
        this.mountTarget = undefined;
    }

    private clearMountTargets(): void {
        for (const target of Array.from(this.mountTargets.values())) this.removeMountTarget(target);
        this.mountTargets.clear();
    }

    private removeMountTarget(target: HTMLElement | undefined): void {
        if (!target) return;
        const parent = target.parentNode;
        if (parent?.removeChild) {
            try {
                parent.removeChild(target);
            } catch {
                // The host may already have removed the child during a route change.
            }
        }
    }

    private cancelTimeouts(): void {
        for (const cancel of Array.from(this.timeoutCancels.values())) cancel();
    }

    private disposeViewer(viewer: NetPanoramaViewer | undefined): void {
        if (!viewer) return;
        try {
            const handlers = viewer.handler?.handlers?.() ?? [];
            for (const entry of handlers) viewer.handler?.off?.(entry.type, entry.handler);
            const vegaDiv = viewer.vegaDiv as (HTMLElement & { onwheel?: ((event: Event) => void) | null }) | undefined;
            if (vegaDiv) vegaDiv.onwheel = null;
            viewer.stop?.();
            (viewer.dispose ?? viewer.destroy ?? viewer.finalize)?.call(viewer);
        } catch (error) {
            this.options.onError?.(asError(error));
        }
    }

    private withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
        const timeoutMs = this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        if (this.disposed) {
            // Keep the source promise observed even when disposal wins the race
            // before the timeout wrapper is installed.
            promise.catch(() => undefined);
            return Promise.reject(new Error('Direct renderer was disposed'));
        }
        return new Promise<T>((resolve, reject) => {
            let settled = false;
            const timerRef: { id?: ReturnType<typeof setTimeout> } = {};
            const finish = (callback: () => void) => {
                if (settled) return;
                settled = true;
                if (timerRef.id !== undefined) {
                    clearTimeout(timerRef.id);
                    this.timeoutCancels.delete(timerRef.id);
                }
                callback();
            };
            const cancel = () => finish(() => reject(new Error('Direct renderer was disposed')));
            timerRef.id = setTimeout(() => {
                if (timerRef.id !== undefined) this.timeoutCancels.delete(timerRef.id);
                finish(() => reject(new Error(`Timed out while waiting for ${label}`)));
            }, timeoutMs);
            const timer = timerRef.id;
            if (timer !== undefined) this.timeoutCancels.set(timer, cancel);
            promise.then(
                (value) => finish(() => resolve(value)),
                (error) => finish(() => reject(error)),
            );
        });
    }
}
