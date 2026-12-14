import 'intro.js/introjs.css';
import '../css/App.css';

import React, { ReactNode } from 'react';
import FileSaver from 'file-saver';
import { assetUrl, appUrl } from '../asset-url';
import {
    Button,
    Card,
    Col,
    Divider,
    Layout,
    message,
    Modal,
    notification,
    Progress,
    Row,
    Select,
    Space,
    Switch,
    Tabs,
    Tooltip,
    Typography,
} from 'antd';
import ConfigurationResizable from './ConfigurationResizable';
import escape from 'lodash/escape';
import {
    defaultTerminology,
    formatCaption,
    formatTitle,
    formatSlideTitle,
    copy,
    plainText,
    noun,
} from '../tour/terminology';
import { TerminologyPreferences } from '../tour/terminology-preferences';
import TerminologyModal from './TerminologyModal';
import PathControls from './PathControls';
import TourFocusLegend from './TourFocusLegend';
import TourSlideInfo from './TourSlideInfo';
import PanelEditor from './PanelEditor';
import { Resizable, ResizeCallbackData } from 'react-resizable';
import introJs from 'intro.js';
import { BiNetworkChart } from 'react-icons/bi';
import {
    BulbFilled,
    CheckCircleOutlined,
    DatabaseOutlined,
    DownCircleFilled,
    DownloadOutlined,
    FastBackwardFilled,
    FastForwardFilled,
    LeftOutlined,
    MailOutlined,
    NodeIndexOutlined,
    PlayCircleOutlined,
    PlusCircleFilled,
    QuestionCircleOutlined,
    RightOutlined,
    StepBackwardFilled,
    StepForwardFilled,
    SyncOutlined,
} from '@ant-design/icons';
import cloneDeep from 'lodash/cloneDeep';
import {
    addedFrom,
    addition,
    addressOf,
    bookmarkIndex,
    bookmarkOf,
    restoreBookmark,
    toggleBookmark,
} from '../tour/bookmarks';
import * as d3 from 'd3';
import {
    CustomObject,
    LinkItem,
    NodeItem,
    Slide,
    Terminology,
    Walkthrough,
    WalkthroughListItem,
    TourSelection,
} from '../interfaces';
import { defaultExampleDataset, exampleDatasets, type ExampleSource } from '../data/examples';
import { loadExampleData } from '../data/load-example';
import {
    getVisibleWalkthroughForDataset,
    getFilteredWalkthroughDataByTopic,
    getWalkthroughSlideNumber,
    getWalkthroughSlidePositions,
    getWalkthroughTopics,
} from '../walkthrough-util';
import walkthroughListData from '../../assets/walkthroughs/walkthrough-list.json';
import slideList from '../../assets/walkthroughs/library.json';
import { tourCatalog } from '../tour-catalog';
import { TourStats } from '../tour-stats';
import { createMoreAbout } from '../more-about';
import bookmarkedList from '../../assets/walkthroughs/bookmarked.json';
import { linkDistribution } from '../data/link-distribution';
import type { DynamicGraph } from '../vistorian/legacy-core';
import { DirectRenderer } from '../vistorian/direct-renderer';
import type { CanonicalNetwork } from '../vistorian/canonical-network';
import { SECTION_EXTENSION_COUNT } from '../constant';
import { shouldApplyVisualization, VisualizationRevision } from '../vistorian/visualization-trigger';
import type { TourSession } from '../tour/session';
import type { GraphView } from '../tour/graph-view';
import { sourceSession } from '../tour/resolve-page';
import type { Scope } from '../tour/scope';
import type { ResolvedPage } from '../tour/scene';
import { pageSelection } from '../tour/page-selection';
import { pageRequest } from '../tour/request';
import { resolveDefinition, unavailableSlideMessage } from '../tour/registry';
import { createNetworkIds, type NetworkIds } from '../tour/adapters/network/ids';
import { projectNetwork } from '../tour/adapters/network/project';
import { applyNetworkFrame } from '../tour/adapters/network/apply';
import { FaBookmark, FaRegBookmark } from 'react-icons/fa';
import { validateSelection } from '../tour-selection';
import { appendPathNode, reconcilePathSelection, truncatePath } from '../path-selection';
import { clearSelectionFeedback } from '../selection-feedback';
import { getTemporalSummary, hasTemporalData } from '../temporal-metrics';
import { createTourPages, pruneExtensions } from '../tour-page-visibility';
import { mapIds } from '../vistorian/id-mapping';
import { analyzeDatasetCapabilities, createEmptyDatasetCapabilities, DatasetCapabilities } from '../tour-capabilities';
import type { DatasetStatus, SelectionSnapshot, TourAvailability } from '../tour-availability';
import {
    appendRecentSubgraph,
    appendRecentSelection,
    getSelectionHistoryLabel,
    getTourAvailability,
    inferTourSelectionRequirement,
    selectionForRequirement,
    visibleSelections,
} from '../tour-availability';

const { Header, Content } = Layout;
const { Option, OptGroup } = Select;
const { Link, Paragraph, Text, Title } = Typography;
const { TabPane } = Tabs;

const recommendMore = createMoreAbout(tourCatalog, slideList.children[0].children as Slide[], SECTION_EXTENSION_COUNT);
const walkthroughList = walkthroughListData as unknown as WalkthroughListItem[];
const walkthroughByName = new Map(walkthroughList.map((item) => [item.name, item]));

interface ExampleDataset {
    value: string;
    label: string;
}

function datasetOptions(format: ExampleSource['format']) {
    return exampleDatasets
        .filter((source) => source.format === format)
        .map(({ id, label, title }) => (
            <Option key={id} value={id} title={title}>
                {label}
            </Option>
        ));
}

function emptySelectionSnapshot(): SelectionSnapshot {
    return {
        latestNodeIds: [],
        latestSelectionSource: 'click',
        recentSubgraphs: [],
        pathDraftNodeIds: [],
        recentSelections: [],
    };
}

function emptyWalkthrough(): Walkthrough {
    return { name: '', title: '', abstract: '', walkthrough: '', walkthroughType: '', children: [] };
}

// Bookmarks, imported templates and accumulated stats outlive the active tour.
function emptyTourState() {
    const empty = emptyWalkthrough();
    const tourSelection: TourSelection = { kind: 'none', nodeIds: [] };
    return {
        selectedWalkthrough: 'none',
        selectedSlideName: 'none',
        editorVisible: false,
        walkthroughSourceData: empty,
        walkthroughData: empty,
        selectedWalkthroughTopics: [],
        visitedSlides: [],
        totalSlideNumber: 0,
        currentSlidePosition: 0,
        currentSectionIndex: -1,
        currentSlideIndex: -1,
        currentExtensionIndex: -1,
        tourSelection,
        selectionPhase: 'single' as const,
        pathModeActive: false,
        captionNotice: '',
    };
}

const Column = React.lazy(() =>
    import('@ant-design/plots').then(({ Column: PlotColumn }) => ({ default: PlotColumn })),
);
const GeoFlow = React.lazy(() => import('./GeoFlow'));
const EmptyBasemap = React.lazy(() => import('./EmptyBasemap'));

function textEllipse(text: string, length: number) {
    if (text.length > length) {
        return `${text.substring(0, length)}...`;
    } else {
        return text;
    }
}

interface AppProps {
    name?: string;
}

interface AppState {
    datasetModalVisible: boolean;
    customizationModalVisible: boolean;
    statsPreview?: {
        summary: ReturnType<TourStats['snapshot']>['summary'];
        json: string;
        filename: string;
    };
    editorVisible: boolean;
    vistorianDataset: CustomObject;
    nodeFileName: string;
    linkFileName: string;
    totalNodeNumber: number;
    totalLinkNumber: number;
    selectedWalkthroughTopics: string[];
    selectedExampleDataset?: ExampleDataset;
    isVistorian: boolean;
    withGeography: boolean;
    withTimeInfo: boolean;
    nodeData: NodeItem[];
    linkData: LinkItem[];
    siderWidth: number;
    editorWidth: number;
    walkthroughData: Walkthrough;
    walkthroughSourceData: Walkthrough;
    datasetCapabilities: DatasetCapabilities;
    datasetStatus: DatasetStatus;
    bookmarkWalkthroughData: Walkthrough;
    customWalkthroughData: Walkthrough;
    totalSlideNumber: number;
    currentSlidePosition: number;
    currentSectionIndex: number;
    currentSlideIndex: number;
    currentExtensionIndex: number;
    selectedWalkthrough: string;
    selectedSlideName: string;
    visitedSlides: string[];
    flowmapHighlightNodeIds: string[];
    mapDrawingControlVisible: boolean;
    terminology: Terminology;
    isLiteVersion: boolean;
    tourSelection: TourSelection;
    selectionPhase: 'single' | 'group-a' | 'group-b' | 'path';
    pathModeActive: boolean;
    pathDraftNodeIds: string[];
    selectionSnapshot: SelectionSnapshot;
    captionNotice: string;
    vistorianLinkTypeFilter: string[];
}

const emptyHistoryNotice =
    'No observations match the selected relationship types. Change the filter to see the timeline.';

class App extends React.Component<AppProps, AppState> {
    private vistorianHighlightNodeIds: string[] = [];
    private vistorianGraph?: DynamicGraph;
    private directRenderer?: DirectRenderer;
    private directNetwork?: CanonicalNetwork;
    private networkIds?: NetworkIds;
    private vistorianTimeRange?: [number, number];
    private readonly terminologyPreferences = new TerminologyPreferences();
    private datasetLoadGeneration = 0;
    private walkthroughRequest?: AbortController;
    private visualizationRevision?: VisualizationRevision<ResolvedPage>;
    private readonly stats = new TourStats();
    private customRevision = 0;

    constructor(props: AppProps) {
        super(props);
        this.setDatasetModalVisible = this.setDatasetModalVisible.bind(this);
        this.handleDatasetModalConfirm = this.handleDatasetModalConfirm.bind(this);
        this.setCustomizationModalVisible = this.setCustomizationModalVisible.bind(this);
        this.handleCustomizationModalBack = this.handleCustomizationModalBack.bind(this);
        this.handleCustomizationModalConfirm = this.handleCustomizationModalConfirm.bind(this);
        this.handleWalkthroughEditorVisible = this.handleWalkthroughEditorVisible.bind(this);
        this.handleDatasetButtonClick = this.handleDatasetButtonClick.bind(this);
        this.handleResetButtonClick = this.handleResetButtonClick.bind(this);
        this.loadExampleDataset = this.loadExampleDataset.bind(this);
        this.showRelatedWalkthrough = this.showRelatedWalkthrough.bind(this);
        this.handleTutorialButtonClick = this.handleTutorialButtonClick.bind(this);
        this.handleVersionSwitchChange = this.handleVersionSwitchChange.bind(this);
        this.handleStatsButtonClick = this.handleStatsButtonClick.bind(this);
        this.handleContactButtonClick = this.handleContactButtonClick.bind(this);
        this.onSiderResize = this.onSiderResize.bind(this);
        this.onEditorResize = this.onEditorResize.bind(this);
        this.handleWalkthroughDataChange = this.handleWalkthroughDataChange.bind(this);
        this.handleWalkthroughTopicChange = this.handleWalkthroughTopicChange.bind(this);
        this.handleSectionIndexChange = this.handleSectionIndexChange.bind(this);
        this.handleSlideIndexChange = this.handleSlideIndexChange.bind(this);
        this.handleExtensionIndexChange = this.handleExtensionIndexChange.bind(this);
        this.handleSelectedWalkthroughChange = this.handleSelectedWalkthroughChange.bind(this);
        this.handleSelectedSlideChange = this.handleSelectedSlideChange.bind(this);
        this.handleVisitedSlidesChange = this.handleVisitedSlidesChange.bind(this);
        this.handleStarButtonClick = this.handleStarButtonClick.bind(this);
        this.handleWalkthroughStartButtonClick = this.handleWalkthroughStartButtonClick.bind(this);
        this.handlePreviousSlideButtonClick = this.handlePreviousSlideButtonClick.bind(this);
        this.handleNextSlideButtonClick = this.handleNextSlideButtonClick.bind(this);
        this.handlePreviousSectionButtonClick = this.handlePreviousSectionButtonClick.bind(this);
        this.handleNextSectionButtonClick = this.handleNextSectionButtonClick.bind(this);
        this.handleSlideExtensionButtonClick = this.handleSlideExtensionButtonClick.bind(this);
        this.handleSectionExtensionButtonClick = this.handleSectionExtensionButtonClick.bind(this);
        this.handleRelatedWalkthroughLinkClick = this.handleRelatedWalkthroughLinkClick.bind(this);
        this.handleNodeSelectionChange = this.handleNodeSelectionChange.bind(this);
        this.handlePathNodeSelect = this.handlePathNodeSelect.bind(this);
        this.handlePathModeChange = this.handlePathModeChange.bind(this);
        this.handleSelectionClear = this.handleSelectionClear.bind(this);
        this.handleVistorianLinkTypeFilterChange = this.handleVistorianLinkTypeFilterChange.bind(this);

        this.state = {
            ...emptyTourState(),
            datasetModalVisible: false,
            customizationModalVisible: false,
            vistorianDataset: {},
            nodeFileName: '',
            linkFileName: '',
            totalNodeNumber: 0,
            totalLinkNumber: 0,
            isVistorian: true,
            withGeography: true,
            withTimeInfo: false,
            nodeData: [],
            linkData: [],
            siderWidth: 400,
            editorWidth: 500,
            datasetCapabilities: createEmptyDatasetCapabilities(),
            datasetStatus: 'idle',
            bookmarkWalkthroughData: bookmarkedList,
            customWalkthroughData: emptyWalkthrough(),
            flowmapHighlightNodeIds: [],
            mapDrawingControlVisible: true,
            terminology: { ...defaultTerminology },
            isLiteVersion: false,
            pathDraftNodeIds: [],
            selectionSnapshot: emptySelectionSnapshot(),
            vistorianLinkTypeFilter: [],
        };
    }

    componentDidMount() {
        /* Hide for user study and demo */
        try {
            window.localStorage.setItem('disableLogging', 'true');
        } catch {
            // The app also runs in browsers with site storage blocked.
        }
        document.addEventListener('visibilitychange', this.syncStatsVisibility);
        this.applyVisualizationIfNeeded();
    }

    componentDidUpdate() {
        if (this.refreshTourPages() || this.pruneStaleExtensions()) return;
        this.syncStatsVisibility();
        this.applyVisualizationIfNeeded();
    }

    componentWillUnmount() {
        document.removeEventListener('visibilitychange', this.syncStatsVisibility);
        this.stats.leave();
        this.datasetLoadGeneration += 1;
        this.walkthroughRequest?.abort();
        this.directRenderer?.dispose();
        this.directRenderer = undefined;
        this.vistorianTimeRange = undefined;
    }

    private syncStatsVisibility = () => {
        const {
            datasetModalVisible,
            customizationModalVisible,
            statsPreview,
            captionNotice,
            selectedWalkthrough,
            currentSlideIndex,
        } = this.state;
        const visible =
            (typeof document === 'undefined' || !document.hidden) &&
            !datasetModalVisible &&
            !customizationModalVisible &&
            !this.isPathModeActive() &&
            !statsPreview &&
            !captionNotice &&
            currentSlideIndex >= 0 &&
            selectedWalkthrough !== 'none' &&
            this.getTourAvailability(selectedWalkthrough).enabled;
        this.stats.setVisible(visible);
    };

    private leaveStatsRun() {
        this.stats.leave();
    }

    private filterWalkthroughForDataset(
        source: Walkthrough,
        isVistorian: boolean,
        capabilities: DatasetCapabilities = this.state.datasetCapabilities,
        hasTimeInfo = this.state.withTimeInfo,
    ): Walkthrough {
        return getVisibleWalkthroughForDataset(source, isVistorian, capabilities, hasTimeInfo);
    }

    private customProjection?: {
        source: Walkthrough;
        capabilities: DatasetCapabilities;
        network: boolean;
        time: boolean;
        visible: Walkthrough;
    };

    private visibleCustomTour() {
        const {
            customWalkthroughData: source,
            datasetCapabilities: capabilities,
            isVistorian: network,
            withTimeInfo: time,
        } = this.state;
        const cached = this.customProjection;
        if (
            cached &&
            cached.source === source &&
            cached.capabilities === capabilities &&
            cached.network === network &&
            cached.time === time
        )
            return cached.visible;
        const visible = this.filterWalkthroughForDataset(source, network, capabilities, time);
        this.customProjection = { source, capabilities, network, time, visible };
        return visible;
    }

    private pageCache?: {
        source: Walkthrough;
        view: GraphView;
        capabilities: DatasetCapabilities;
        key: string;
        result: ReturnType<typeof createTourPages>;
    };
    private appliedPages?: ReturnType<typeof createTourPages>;

    /** Rebuild from the template only when its inputs change. Expanding a page edits the working copy. */
    private pagesForSelection(source: Walkthrough, selection: TourSelection, previous?: Walkthrough) {
        if (!source?.children.length || !selection) return;
        const { nodeData: nodes, datasetCapabilities: capabilities } = this.state;
        if (!nodes?.length || !this.state.linkData) return;
        const temporal = source.name === 'temporal-network-exploration';
        switch (source.name) {
            case 'two-subgraphs-comparison':
                if (validateSelection('two-subgraphs', selection)) return;
                break;
            case 'possible-paths-between-two-nodes':
            case 'two-nodes-comparison':
                if (validateSelection('two-nodes', selection)) return;
                break;
            case 'follow-a-path':
                if (selection.kind !== 'path') return;
                break;
            case 'temporal-network-exploration':
                if (!capabilities.hasTime || !this.vistorianGraph) return;
                break;
            default:
                return;
        }
        const session = this.getTourSession();
        const scope = this.pageScope(source.name, temporal);
        const view = session.view(scope);
        const key = JSON.stringify(selection);
        const cached = this.pageCache;
        if (
            cached?.source === source &&
            cached.view === view &&
            cached.capabilities === capabilities &&
            cached.key === key
        )
            return cached.result;
        const result = createTourPages(source, { selection, capabilities, view }, previous);
        this.pageCache = { source, view, capabilities, key, result };
        return result;
    }

    private refreshTourPages(selection = this.state.tourSelection) {
        const { walkthroughSourceData: source, walkthroughData: previous, selectedWalkthrough } = this.state;
        if (source?.name !== selectedWalkthrough || previous?.name !== source.name) return false;
        const pages = this.pagesForSelection(source, selection, previous);
        if (!pages || pages === this.appliedPages) return false;
        this.appliedPages = pages;
        this.restoreTourPosition(pages.walkthrough);
        return true;
    }

    private restoreTourPosition(next: Walkthrough) {
        const topics = this.moreAboutTopicFilter() ?? getWalkthroughTopics(next);
        const visible = getFilteredWalkthroughDataByTopic(next, topics);
        const previous = this.getCurrentWalkthrough();
        const current = this.getCurrentPageIndex(previous);
        const positions = getWalkthroughSlidePositions(visible);
        const remaining = new globalThis.Map(
            positions.map(({ sectionIndex, slide }, index) => [
                visible.children[sectionIndex].name + '/' + slide.name,
                index,
            ]),
        );
        let target = -1;
        if (current >= 0) {
            target = 0;
            const original = getWalkthroughSlidePositions(previous);
            const selected = original[current];
            const from = addedFrom(selected.slide);
            const section = previous.children[selected.sectionIndex].name;
            const direct = remaining.get(section + '/' + selected.slide.name);
            const parent = from ? remaining.get(section + '/' + from) : undefined;
            const restored = direct ?? parent;
            if (restored !== undefined) target = restored;
            else {
                for (let i = current - 1; i >= 0; i--) {
                    const { sectionIndex, slide } = original[i];
                    const index = remaining.get(previous.children[sectionIndex].name + '/' + slide.name);
                    if (index !== undefined) {
                        target = index;
                        break;
                    }
                }
            }
        }
        this.setCurrentTourPosition(target, visible, {
            walkthroughData: next,
            selectedWalkthroughTopics: topics,
            ...(next.children.length && this.state.captionNotice === emptyHistoryNotice ? { captionNotice: '' } : {}),
        });
    }

    private getDatasetStatus(): DatasetStatus {
        if (this.state.datasetStatus) return this.state.datasetStatus;
        // Preserve compatibility with lightweight state fixtures while keeping
        // a newly constructed app in the idle state until data exists.
        return this.state.nodeData?.length || this.state.linkData?.length ? 'ready' : 'idle';
    }

    private getSelectionSnapshot(): SelectionSnapshot {
        if (this.state.selectionSnapshot) {
            return {
                ...this.state.selectionSnapshot,
                recentSelections: this.state.selectionSnapshot.recentSelections || [],
            };
        }
        return {
            latestNodeIds: [...(this.state.flowmapHighlightNodeIds || [])],
            latestSelectionSource: 'click',
            recentSubgraphs: [],
            pathDraftNodeIds: [...(this.state.pathDraftNodeIds || [])],
            recentSelections: [],
        };
    }

    private nodeLabels(ids: string[]) {
        if (!ids.length) return [];
        const { nodeById } = this.getTourSession();
        return ids.map((id) => nodeById.get(id)?.name || id);
    }

    private label(text: string) {
        return formatTitle(text, this.state.terminology);
    }

    private networkSelectionHint(pathReady: boolean) {
        const { latestNodeIds, latestSelectionSource } = this.getSelectionSnapshot();
        if (latestSelectionSource === 'path' && latestNodeIds.length >= 2) {
            return pathReady
                ? `${this.nodeLabels(latestNodeIds).join(' → ')}. Choose Follow a Path to explore this route.`
                : 'The current filters hide part of this path. Edit the path or adjust the filters.';
        }
        if (latestNodeIds.length === 1) {
            const [name] = this.nodeLabels(latestNodeIds);
            return plainText(
                copy`${name} is selected. Choose Ego-network Analysis or select a second node.`,
                this.state.terminology,
            );
        }
        if (latestNodeIds.length === 2) {
            const [a, b] = this.nodeLabels(latestNodeIds);
            return plainText(
                copy`${a} and ${b} are selected. Choose Compare Two Nodes or Possible Paths.`,
                this.state.terminology,
            );
        }
        if (latestNodeIds.length > 2)
            return plainText(
                copy`${latestNodeIds.length} nodes selected. Click a selected node to remove it, or reset the selection.`,
                this.state.terminology,
            );
        return this.label(
            'Choose a tour, click one or two nodes to explore them, or use Build a path in the upper right.',
        );
    }

    private getTourListItem(name: string): WalkthroughListItem | undefined {
        const registered = walkthroughByName.get(name);
        if (registered) return registered;
        if (
            this.state.customWalkthroughData?.name &&
            (name === 'custom' || name === this.state.customWalkthroughData.name)
        ) {
            const custom = this.state.customWalkthroughData;
            return {
                name: custom.name,
                title: custom.title,
                type: custom.walkthroughType || 'custom',
                abstract: custom.abstract,
                selectionRequirement: custom.selectionRequirement,
            };
        }
        return undefined;
    }

    private getTourAvailability(name: string): TourAvailability {
        if (
            name === 'temporal-network-exploration' &&
            this.getDatasetStatus() === 'ready' &&
            !this.state.datasetCapabilities.hasTime
        ) {
            return {
                enabled: false,
                reason: 'unsupported-dataset',
                message: 'Temporal Exploration requires time information. The current dataset has no time field.',
            };
        }
        const item = this.getTourListItem(name) || {
            name,
            title: name,
            type: 'custom',
            abstract: '',
        };
        const requirement = inferTourSelectionRequirement(item);
        const hasVisibleSlides =
            name === 'custom' && this.state.customWalkthroughData?.name
                ? this.visibleCustomTour().children.length > 0
                : name === this.state.selectedWalkthrough
                ? this.state.walkthroughData.children.length > 0 ||
                  (name === 'follow-a-path' &&
                      this.state.datasetCapabilities.hasNodes &&
                      this.state.datasetCapabilities.hasLinks)
                : true;
        if (name === 'temporal-network-exploration' && !hasVisibleSlides && this.getDatasetStatus() === 'ready') {
            return { enabled: false, reason: 'unsupported-dataset', message: emptyHistoryNotice };
        }
        const snapshot = this.getSelectionSnapshot();
        if (
            name === 'two-subgraphs-comparison' &&
            name === this.state.selectedWalkthrough &&
            this.state.tourSelection?.kind === 'two-subgraphs'
        ) {
            const { a, b } = this.state.tourSelection.groups;
            snapshot.recentSubgraphs = [a, b].filter((group) => group.length > 0).map((group) => [...group]);
        }
        return getTourAvailability(item, {
            terminology: this.state.terminology,
            datasetStatus: this.getDatasetStatus(),
            networkOnly: this.state.isVistorian && !this.state.withGeography,
            capabilities: this.state.datasetCapabilities,
            hasVisibleSlides,
            snapshot,
            view:
                requirement === 'path' && snapshot.pathDraftNodeIds.length >= 2 && this.getDatasetStatus() === 'ready'
                    ? this.getTourSession().view(this.tourScope(this.isLeavingTemporalTour(name)))
                    : undefined,
            // A valid path draft always has a scoped view above. Empty drafts need no filtering.
            links: this.state.linkData || [],
            directed: this.state.datasetCapabilities.hasDirectedLinks,
        });
    }

    private getTourAvailabilityMap(): Record<string, TourAvailability> {
        const names = [...walkthroughByName.keys()];
        if (this.state.customWalkthroughData?.name) {
            names.push('custom');
            if (this.state.customWalkthroughData.name !== 'custom') names.push(this.state.customWalkthroughData.name);
        }
        return names.reduce<Record<string, TourAvailability>>((result, name) => {
            result[name] = this.getTourAvailability(name);
            return result;
        }, {});
    }

    private ensureCurrentTourReady(): boolean {
        if (this.state.selectedWalkthrough === 'none') return false;
        const availability = this.getTourAvailability(this.state.selectedWalkthrough);
        if (!availability.enabled) {
            this.setState({ captionNotice: availability.message });
            return false;
        }
        if (getWalkthroughSlideNumber(this.getCurrentWalkthrough()) === 0) {
            this.setState({ captionNotice: 'Select at least one topic to show tour slides.' });
            return false;
        }
        return true;
    }

    private selectionForTour(name: string): TourSelection | undefined {
        const item = this.getTourListItem(name);
        const requirement = inferTourSelectionRequirement(item || { type: 'custom' });
        return selectionForRequirement(requirement, this.getSelectionSnapshot());
    }

    private emptySelectionForTour(name: string): TourSelection {
        const item = this.getTourListItem(name);
        const requirement = inferTourSelectionRequirement(item || { type: 'custom' });
        switch (requirement) {
            case 'one-node':
                return { kind: 'one-node', nodeIds: [] as unknown as [string] };
            case 'two-nodes':
                return { kind: 'two-nodes', nodeIds: [] as unknown as [string, string] };
            case 'graph':
                return { kind: 'subgraph', nodeIds: [] };
            case 'two-subgraphs':
                return { kind: 'two-subgraphs', groups: { a: [], b: [] } };
            case 'path':
                return { kind: 'path', nodeIds: [] };
            default:
                return { kind: 'none', nodeIds: [] };
        }
    }

    setDatasetModalVisible(visible: boolean) {
        this.setState({ datasetModalVisible: visible });
        const { datasetStatus, selectedExampleDataset } = this.state;
        if (visible && (datasetStatus === 'idle' || datasetStatus === 'error')) {
            this.loadExampleDataset(selectedExampleDataset ?? defaultExampleDataset);
        }
    }

    handleDatasetModalConfirm() {
        if (this.state.isLiteVersion) {
            this.setState({ datasetModalVisible: false, customizationModalVisible: false });
        } else {
            this.setState({ datasetModalVisible: false, customizationModalVisible: true });
        }
    }

    setCustomizationModalVisible(visible: boolean) {
        this.setState({ customizationModalVisible: visible });
    }

    handleCustomizationModalBack() {
        this.setState({ customizationModalVisible: false, datasetModalVisible: true });
    }

    handleCustomizationModalConfirm(terminology: Terminology) {
        const id = this.state.selectedExampleDataset?.value;
        if (id && !this.terminologyPreferences.save(id, terminology) && typeof window !== 'undefined') {
            message.warning('Browser storage is unavailable. These terms will only be kept in this tab.');
        }
        this.directRenderer?.setTerminology(terminology);
        this.setState({ terminology, customizationModalVisible: false });
    }

    handleVistorianLinkTypeFilterChange(types: string[]) {
        const filter = Array.from(new Set(types));
        this.setState({ vistorianLinkTypeFilter: filter });
    }

    handleWalkthroughEditorVisible(visible: boolean) {
        this.setState({ editorVisible: visible && this.state.selectedWalkthrough !== 'none' });
    }

    async loadExampleDataset(example: ExampleDataset) {
        const source = exampleDatasets.find(({ id }) => id === example.value);
        if (!source) {
            notification.error({ message: `Unknown example dataset: ${example.value}` });
            return;
        }
        this.leaveStatsRun();
        const loadGeneration = ++this.datasetLoadGeneration;
        notification.close('related-walkthrough');
        notification.close('walkthrough-start');
        notification.close('walkthrough-end');
        this.walkthroughRequest?.abort();
        this.narrowedTopicsFor = undefined;
        this.outline = undefined;
        this.customProjection = undefined;
        this.pageCache = undefined;
        this.appliedPages = undefined;
        this.tourSession = undefined;
        this.vistorianGraph = undefined;
        this.visualizationRevision = undefined;
        this.vistorianTimeRange = undefined;
        this.directRenderer?.dispose();
        this.directRenderer = undefined;
        this.networkIds = undefined;
        this.directNetwork = undefined;

        this.setState({
            ...emptyTourState(),
            selectedExampleDataset: example,
            terminology: this.terminologyPreferences.load(source.id),
            nodeFileName: source.format === 'flowmap' ? source.nodeFileName : '',
            linkFileName: source.linkFileName,
            datasetCapabilities: createEmptyDatasetCapabilities(),
            datasetStatus: 'loading',
            pathDraftNodeIds: [],
            selectionSnapshot: emptySelectionSnapshot(),
        });
        try {
            const data = await loadExampleData(source);
            if (loadGeneration !== this.datasetLoadGeneration) return;

            const { nodes, links } = data;
            const isVistorian = data.format === 'event-list';
            // Origin/destination flows are directed for incoming and outgoing tour metrics.
            const datasetCapabilities = analyzeDatasetCapabilities(
                isVistorian ? data.dataset : { directed: true },
                nodes,
                links,
            );
            datasetCapabilities.eventNetwork = isVistorian;
            if (isVistorian) {
                const { createVistorianGraph } = await import(
                    /* webpackChunkName: "vistorian-core" */ '../vistorian/legacy-core'
                );
                if (loadGeneration !== this.datasetLoadGeneration) return;
                const graph = createVistorianGraph(data.dataset);
                this.bindDirectNetwork(data.network, nodes, links);
                this.vistorianGraph = graph;
            } else {
                this.tourSession = sourceSession(nodes, links, datasetCapabilities.hasDirectedLinks, 'flow');
            }
            this.vistorianHighlightNodeIds = [];
            const withTimeInfo = !!this.vistorianGraph && hasTemporalData(this.vistorianGraph);
            this.setState(
                {
                    nodeData: nodes,
                    linkData: links,
                    totalNodeNumber: nodes.length,
                    totalLinkNumber: links.length,
                    vistorianDataset: isVistorian ? data.dataset : {},
                    isVistorian,
                    withGeography: !isVistorian,
                    withTimeInfo,
                    flowmapHighlightNodeIds: isVistorian ? [] : nodes.map((node) => node.id),
                    vistorianLinkTypeFilter: [],
                    datasetCapabilities,
                    datasetStatus: 'ready',
                    captionNotice: '',
                },
                () => {
                    // React creates the network container when switching away from the map.
                    if (!isVistorian || loadGeneration !== this.datasetLoadGeneration) return;
                    d3.select('#network').selectAll('*').remove();
                    void this.mountDirectRenderer(data.network);
                },
            );
        } catch (error) {
            if (loadGeneration !== this.datasetLoadGeneration) return;
            const description = error instanceof Error ? error.message : String(error);
            const message = `Unable to load ${source.label} dataset`;
            console.error(message, error);
            notification.error({ message, description });
            this.setState({
                datasetStatus: 'error',
                selectionSnapshot: emptySelectionSnapshot(),
                captionNotice: description,
            });
        }
    }

    handleDatasetButtonClick() {
        this.setDatasetModalVisible(true);
    }

    handleResetButtonClick() {
        const currentSnapshot = this.getSelectionSnapshot();
        const emptySnapshot: SelectionSnapshot = {
            latestNodeIds: [],
            latestSelectionSource: 'click',
            recentSubgraphs: [],
            pathDraftNodeIds: [],
            recentSelections: currentSnapshot.recentSelections,
        };
        // NetPanorama toggles the next click against the viewer's current selection.
        this.setDirectRendererSelection([]);
        this.vistorianHighlightNodeIds = [];
        const emptyTourSelection: TourSelection =
            this.state.tourSelection.kind === 'two-subgraphs'
                ? { kind: 'two-subgraphs', groups: { a: [], b: [] } }
                : this.state.tourSelection.kind === 'path'
                ? { kind: 'path', nodeIds: [] }
                : this.state.tourSelection.kind === 'two-nodes'
                ? { kind: 'two-nodes', nodeIds: [] as unknown as [string, string] }
                : this.state.tourSelection.kind === 'one-node'
                ? { kind: 'one-node', nodeIds: [] as unknown as [string] }
                : this.state.tourSelection.kind === 'subgraph'
                ? { kind: 'subgraph', nodeIds: [] }
                : { kind: 'none', nodeIds: [] };
        if (this.state.selectedWalkthrough === 'two-subgraphs-comparison') {
            this.setState({
                flowmapHighlightNodeIds: [],
                tourSelection: { kind: 'two-subgraphs', groups: { a: [], b: [] } },
                selectionPhase: 'group-a',
                pathDraftNodeIds: [],
                selectionSnapshot: emptySnapshot,
                captionNotice: '',
            });
        } else if (this.state.selectedWalkthrough === 'follow-a-path') {
            this.setState(
                {
                    flowmapHighlightNodeIds: [],
                    tourSelection: { kind: 'path', nodeIds: [] },
                    selectionPhase: 'path',
                    pathModeActive: true,
                    pathDraftNodeIds: [],
                    selectionSnapshot: emptySnapshot,
                    captionNotice: '',
                },
                () => this.updateFollowPathSlides([]),
            );
        } else if (
            this.state.selectedWalkthrough === 'two-nodes-comparison' ||
            this.state.selectedWalkthrough === 'possible-paths-between-two-nodes'
        ) {
            this.setState({
                flowmapHighlightNodeIds: [],
                tourSelection: { kind: 'two-nodes', nodeIds: [] as unknown as [string, string] },
                selectionPhase: 'single',
                pathDraftNodeIds: [],
                selectionSnapshot: emptySnapshot,
                captionNotice: '',
            });
        } else {
            this.setState({
                flowmapHighlightNodeIds: [...this.getTourSession().nodeById.keys()],
                tourSelection: emptyTourSelection,
                selectionPhase: 'single',
                pathModeActive: false,
                pathDraftNodeIds: [],
                selectionSnapshot: emptySnapshot,
                captionNotice: '',
            });
        }
    }

    handleWalkthroughDataChange(source: Walkthrough, onImported?: () => void) {
        this.walkthroughRequest?.abort();
        if (source.name === 'custom' && source !== this.state.customWalkthroughData) this.customRevision++;
        // Register the new template before attempting to open it. If opening fails,
        // the previously playing tour keeps its own working outline.
        if (onImported && this.state.selectedWalkthrough !== 'custom') {
            this.setState({ customWalkthroughData: source }, onImported);
            return;
        }
        this.leaveStatsRun();
        const visible = this.filterWalkthroughForDataset(source, this.state.isVistorian);
        this.setState(
            {
                walkthroughSourceData: source,
                walkthroughData: visible,
                customWalkthroughData: source.name === 'custom' ? source : this.state.customWalkthroughData,
                selectedWalkthroughTopics: getWalkthroughTopics(visible),
                totalSlideNumber: getWalkthroughSlideNumber(visible),
                currentSectionIndex: -1,
                currentSlideIndex: -1,
                currentExtensionIndex: -1,
                currentSlidePosition: 0,
                selectedSlideName: 'none',
            },
            onImported,
        );
    }

    // A temporarily empty or narrower outline must not turn a user filter into “all topics”.
    private narrowedTopicsFor?: Walkthrough;

    handleWalkthroughTopicChange(checkedValues: string[]) {
        const all = getWalkthroughTopics(this.state.walkthroughData);
        this.narrowedTopicsFor = all.every((topic) => checkedValues.includes(topic))
            ? undefined
            : this.state.walkthroughSourceData;
        const walkthrough = getFilteredWalkthroughDataByTopic(this.state.walkthroughData, checkedValues);
        const positions = getWalkthroughSlidePositions(walkthrough);
        const currentName = this.getCurrentSlideName();
        const matchingIndex = positions.findIndex((position) => position.slide.name === currentName);
        const nextIndex = currentName && positions.length ? Math.max(0, matchingIndex) : -1;
        this.setCurrentTourPosition(nextIndex, walkthrough, {
            selectedWalkthroughTopics: checkedValues,
            captionNotice: '',
        });
    }

    handleSectionIndexChange(sectionIndex: number) {
        this.setState({ currentSectionIndex: sectionIndex });
    }

    handleSlideIndexChange(slideIndex: number) {
        this.setState({ currentSlideIndex: slideIndex });
    }

    handleExtensionIndexChange(extensionIndex: number) {
        this.setState({ currentExtensionIndex: extensionIndex });
    }

    /** Programmatic page windows never become a user brush. Leaving the tour restores the dataset extent. */
    private restoreTimeline(): void {
        this.vistorianTimeRange = undefined;
        if (!this.directRenderer) return;
        applyNetworkFrame(this.directRenderer, { range: this.userWindow(), halos: {}, clusters: {}, inactive: [] });
    }

    private userWindow() {
        if (this.vistorianTimeRange) return this.vistorianTimeRange;
        let range = this.networkIds?.fullRange;
        if (!range && this.vistorianGraph && hasTemporalData(this.vistorianGraph)) {
            const summary = getTemporalSummary(this.vistorianGraph);
            if (summary.periods.length) range = [summary.startDate.getTime(), summary.endDate.getTime()];
        }
        return range;
    }

    private isLeavingTemporalTour(next: string): boolean {
        return (
            this.state.isVistorian &&
            this.state.selectedWalkthrough === 'temporal-network-exploration' &&
            next !== 'temporal-network-exploration'
        );
    }

    handleSelectedWalkthroughChange(walkthroughName: string): boolean {
        clearSelectionFeedback(message);

        if (walkthroughName === 'none') {
            this.leaveStatsRun();
            this.walkthroughRequest?.abort();
            if (this.isLeavingTemporalTour(walkthroughName)) this.restoreTimeline();
            this.setState(
                {
                    ...emptyTourState(),
                    selectionSnapshot: this.state.isVistorian
                        ? { ...this.getSelectionSnapshot(), latestNodeIds: [], latestSelectionSource: 'click' }
                        : this.getSelectionSnapshot(),
                },
                () => notification.close('walkthrough-start'),
            );
            this.setDirectRendererSelection([]);
            this.vistorianHighlightNodeIds = [];
            return true;
        }

        const availability = this.getTourAvailability(walkthroughName);
        if (!availability.enabled) {
            if (walkthroughName !== 'custom' || ['none', 'custom'].includes(this.state.selectedWalkthrough)) {
                this.setState({ captionNotice: availability.message });
            }
            if (typeof document !== 'undefined') {
                message.info({ key: 'message-selection-required', content: availability.message, duration: 4 });
            }
            return false;
        }

        this.leaveStatsRun();
        this.walkthroughRequest?.abort();
        // Choosing the path tour also finishes a valid draft, just like the canvas control.
        if (walkthroughName === 'follow-a-path' && this.state.pathModeActive) {
            this.handlePathModeChange(false);
        }
        if (walkthroughName === 'custom') {
            if (this.isLeavingTemporalTour(walkthroughName)) this.restoreTimeline();
            const initialSelection = this.selectionForTour(walkthroughName);
            const customData = this.visibleCustomTour();
            this.narrowedTopicsFor = undefined;
            this.appliedPages = undefined;
            const topics = getWalkthroughTopics(customData);
            this.setState(
                {
                    selectedWalkthrough: walkthroughName,
                    walkthroughSourceData: this.state.customWalkthroughData,
                    walkthroughData: customData,
                    selectedWalkthroughTopics: topics,
                    totalSlideNumber: getWalkthroughSlideNumber(customData),
                    currentSectionIndex: -1,
                    currentSlideIndex: -1,
                    currentExtensionIndex: -1,
                    pathModeActive: false,
                    tourSelection: initialSelection || { kind: 'none', nodeIds: [] },
                    captionNotice: '',
                    currentSlidePosition: 0,
                },
                () => this.showWalkthroughStart(),
            );
            return true;
        }

        const request = new AbortController();
        this.walkthroughRequest = request;
        const filePath = assetUrl(`assets/walkthroughs/${walkthroughName}.json`);
        fetch(filePath, { signal: request.signal })
            .then((response) => response.json())
            .then((data) => {
                if (request.signal.aborted) return;
                this.walkthroughRequest = undefined;
                const isVistorian = this.state.isVistorian;
                const nextSelection =
                    this.selectionForTour(walkthroughName) || this.emptySelectionForTour(walkthroughName);
                const selectedIds =
                    nextSelection.kind === 'two-subgraphs'
                        ? [...nextSelection.groups.a, ...nextSelection.groups.b]
                        : 'nodeIds' in nextSelection
                        ? [...nextSelection.nodeIds]
                        : [];

                // Restore the full time window only when the next tour is ready to replace the temporal slide.
                if (this.isLeavingTemporalTour(walkthroughName)) this.restoreTimeline();
                this.appliedPages = this.pagesForSelection(data, nextSelection);
                const filteredWalkthroughData =
                    this.appliedPages?.walkthrough ?? this.filterWalkthroughForDataset(data, isVistorian);
                const topics = getWalkthroughTopics(filteredWalkthroughData);
                this.setState(
                    {
                        selectedWalkthrough: walkthroughName,
                        walkthroughSourceData: data,
                        walkthroughData: filteredWalkthroughData,
                        selectedWalkthroughTopics: topics,
                        totalSlideNumber: getWalkthroughSlideNumber(filteredWalkthroughData),
                        currentSectionIndex: -1,
                        currentSlideIndex: -1,
                        currentExtensionIndex: -1,
                        selectionPhase:
                            nextSelection.kind === 'two-subgraphs'
                                ? 'group-a'
                                : nextSelection.kind === 'path'
                                ? 'path'
                                : 'single',
                        pathModeActive: false,
                        pathDraftNodeIds: [...this.state.pathDraftNodeIds],
                        tourSelection: nextSelection,
                        flowmapHighlightNodeIds: selectedIds,
                        selectionSnapshot: isVistorian
                            ? {
                                  ...this.getSelectionSnapshot(),
                                  latestNodeIds: selectedIds,
                                  latestSelectionSource: nextSelection.kind === 'path' ? 'path' : 'click',
                              }
                            : this.getSelectionSnapshot(),
                        captionNotice:
                            filteredWalkthroughData.children.length ||
                            walkthroughName === 'temporal-network-exploration'
                                ? ''
                                : 'This tour is not supported by the current dataset.',
                        currentSlidePosition: 0,
                    },
                    () => {
                        if (request.signal.aborted) return;
                        // Subgraph membership is rendered by tour focus independently of node clicks.
                        const pickedIds = isVistorian && nextSelection.kind === 'two-subgraphs' ? [] : selectedIds;
                        this.vistorianHighlightNodeIds = [...pickedIds];
                        this.setDirectRendererSelection(pickedIds);
                        this.showWalkthroughStart();
                    },
                );
            })
            .catch((error) => {
                if (request.signal.aborted) return;
                this.walkthroughRequest = undefined;
                console.error('Error:', error);
                this.setState({ captionNotice: error instanceof Error ? error.message : String(error) });
            });
        return true;
    }

    private outline?: { source: Walkthrough; topics: string[]; visible: Walkthrough };

    private getCurrentWalkthrough(): Walkthrough {
        const { walkthroughData: source, selectedWalkthroughTopics: topics } = this.state;
        if (topics === undefined) return source;
        if (this.outline?.source === source && this.outline.topics === topics) return this.outline.visible;
        const visible = getFilteredWalkthroughDataByTopic(source, topics);
        this.outline = { source, topics, visible };
        return visible;
    }

    private getCurrentPageIndex(walkthrough = this.getCurrentWalkthrough()): number {
        return getWalkthroughSlidePositions(walkthrough).findIndex(
            (position) =>
                position.sectionIndex === this.state.currentSectionIndex &&
                position.slideIndex === this.state.currentSlideIndex &&
                position.extensionIndex === this.state.currentExtensionIndex,
        );
    }

    private setCurrentTourPosition(
        index: number,
        walkthrough = this.getCurrentWalkthrough(),
        updates: Partial<AppState> = {},
    ) {
        const positions = getWalkthroughSlidePositions(walkthrough);
        const position = positions[index];
        const selectedSlideName = position?.slide.name || 'none';
        const visited = updates.visitedSlides ?? this.state.visitedSlides;
        const visitedSlides =
            position && !visited.includes(selectedSlideName) ? [...visited, selectedSlideName] : visited;
        this.setState(
            {
                ...updates,
                currentSectionIndex: position?.sectionIndex ?? -1,
                currentSlideIndex: position?.slideIndex ?? -1,
                currentExtensionIndex: position?.extensionIndex ?? -1,
                currentSlidePosition: position ? index + 1 : 0,
                totalSlideNumber: positions.length,
                selectedSlideName,
                visitedSlides,
            } as AppState,
            () => {
                // The previous outline can still receive a click during a tour request.
                if (this.walkthroughRequest && !this.walkthroughRequest.signal.aborted) return;
                if (this.getDatasetStatus() !== 'ready' || this.state.selectedWalkthrough !== walkthrough.name) return;
                this.stats.select({
                    dataset: this.state.selectedExampleDataset?.value ?? defaultExampleDataset.value,
                    tour: walkthrough.name,
                    index,
                    pages: positions.map(({ sectionIndex, slide, extensionIndex }) => ({
                        section: walkthrough.children[sectionIndex].name,
                        slide: slide.name,
                        kind: extensionIndex >= 0 ? 'slide-extension' : addedFrom(slide) ? 'section-extension' : 'main',
                    })),
                });
                this.syncStatsVisibility();
            },
        );
    }

    handleSelectedSlideChange(slideName: string) {
        if (!this.ensureCurrentTourReady()) return;
        const walkthrough = this.getCurrentWalkthrough();
        const index = getWalkthroughSlidePositions(walkthrough).findIndex(
            (position) => position.slide.name === slideName,
        );
        if (index < 0) {
            // Legacy tree callbacks passed the bare name. Only resolve unambiguous matches.
            const matches = this.state.bookmarkWalkthroughData.children[0]?.children.filter(
                (p) => p.name === slideName,
            );
            const saved = matches?.length === 1 && bookmarkOf(matches[0]);
            if (saved) this.handleBookmarkSelect(saved.key);
            return;
        }
        notification.close('walkthrough-start');
        this.setCurrentTourPosition(index, walkthrough);
    }

    handleVisitedSlidesChange(slides: string[]) {
        this.setState({ visitedSlides: slides });
    }

    handleStarButtonClick() {
        const walkthroughData = this.getCurrentWalkthrough();
        const sectionIndex = this.state.currentSectionIndex;
        const slideIndex = this.state.currentSlideIndex;
        if (!walkthroughData['children'].length || sectionIndex < 0 || slideIndex < 0) {
            return;
        }

        const currentSection = walkthroughData['children'][sectionIndex];
        if (!currentSection['children'].length || !currentSection['children'][slideIndex]) {
            return;
        }

        const baseSlide = currentSection['children'][slideIndex];
        const extensionIndex = this.state.currentExtensionIndex;
        const currentSlide =
            extensionIndex > -1 && baseSlide.children?.[extensionIndex]
                ? baseSlide.children[extensionIndex]
                : baseSlide;
        const address = addressOf(
            walkthroughData,
            currentSection,
            baseSlide,
            extensionIndex >= 0 ? currentSlide : undefined,
            this.customRevision,
        );
        this.setState({
            bookmarkWalkthroughData: toggleBookmark(this.state.bookmarkWalkthroughData, currentSlide, address),
        });
    }

    private handleBookmarkSelect = (key: string) => {
        const saved = this.state.bookmarkWalkthroughData.children[0].children.find(
            (item) => bookmarkOf(item)?.key === key,
        );
        const address = saved && bookmarkOf(saved);
        if (!saved || !address) return;
        const reject = (content: string) => {
            message.info({ key: 'bookmark-unavailable', content, duration: 4 });
        };
        const same = address.tour === this.state.selectedWalkthrough;
        const source =
            address.tour === 'custom'
                ? address.revision === this.customRevision && this.state.customWalkthroughData
                : same
                ? this.state.walkthroughSourceData
                : tourCatalog.find((item) => item.name === address.tour);
        if (!source || source.name !== address.tour) return reject('The original tour has been replaced or removed.');
        const availability = this.getTourAvailability(source.name);
        if (!availability.enabled) return reject(availability.message);
        const selection = this.selectionForTour(source.name);
        if (!selection) return reject(this.label('Select the required nodes again before opening this bookmark.'));

        // Resolve against the target before changing the active tour, time window or selection.
        const request = (id: string) => this.currentPageRequest(id, selection, undefined, source.name);
        const pages = this.pagesForSelection(source, selection, same ? this.state.walkthroughData : undefined);
        const working = same
            ? this.state.walkthroughData
            : pages?.walkthrough ?? this.filterWalkthroughForDataset(source, this.state.isVistorian);
        const restored = restoreBookmark(
            cloneDeep(working),
            saved,
            address,
            this.state.datasetCapabilities,
            (id) => request(id)?.canExpand() ?? false,
        );
        if (!restored) return reject('This bookmark is unavailable for the current selection or filters.');
        const topics = (same && this.moreAboutTopicFilter()) || getWalkthroughTopics(restored);
        const visible = getFilteredWalkthroughDataByTopic(restored, topics);
        const index = bookmarkIndex(visible, address);
        if (index < 0) return reject('This bookmark is hidden by the current topic filter.');
        const page = request(saved.name)?.evaluate('bookmark');
        if (!page || page.kind !== 'ready')
            return reject(
                page
                    ? formatCaption(page, this.state.terminology)
                    : unavailableSlideMessage(saved.name, this.state.terminology),
            );

        this.walkthroughRequest?.abort();
        if (!same) {
            this.leaveStatsRun();
            this.narrowedTopicsFor = undefined;
        }
        if (this.isLeavingTemporalTour(source.name)) this.restoreTimeline();
        notification.close('walkthrough-start');
        this.appliedPages = pages;
        this.setCurrentTourPosition(index, visible, {
            selectedWalkthrough: source.name,
            walkthroughSourceData: source,
            walkthroughData: restored,
            selectedWalkthroughTopics: topics,
            visitedSlides: same ? this.state.visitedSlides : [],
            selectionPhase:
                selection.kind === 'two-subgraphs' ? 'group-a' : selection.kind === 'path' ? 'path' : 'single',
            tourSelection: selection,
            pathModeActive: false,
            captionNotice: '',
        });
    };

    handleWalkthroughStartButtonClick() {
        clearSelectionFeedback(message);
        const ready = this.ensureCurrentTourReady();
        const walkthrough = this.getCurrentWalkthrough();
        if (getWalkthroughSlideNumber(walkthrough) === 0) {
            notification.close('walkthrough-start');
            this.setCurrentTourPosition(-1, walkthrough);
            return;
        }
        if (!ready) return;
        if (['two-subgraphs', 'two-nodes', 'path'].includes(this.state.tourSelection.kind)) {
            const selectionError = validateSelection(this.state.tourSelection.kind, this.state.tourSelection);
            if (selectionError) {
                this.setState({ captionNotice: this.label(selectionError) });
                return;
            }
        }
        notification.close('walkthrough-start');
        if (this.getCurrentPageIndex(walkthrough) < 0) this.setCurrentTourPosition(0, walkthrough);
    }

    handlePreviousSlideButtonClick() {
        if (!this.ensureCurrentTourReady()) return;
        const index = this.getCurrentPageIndex();
        if (index > 0) this.setCurrentTourPosition(index - 1);
    }

    handleNextSlideButtonClick() {
        if (!this.ensureCurrentTourReady()) return;
        const walkthrough = this.getCurrentWalkthrough();
        const index = this.getCurrentPageIndex(walkthrough);
        if (index + 1 < getWalkthroughSlideNumber(walkthrough)) {
            this.setCurrentTourPosition(index + 1, walkthrough);
        } else {
            this.stats.complete();
            this.showWalkthroughEnd();
        }
    }

    handlePreviousSectionButtonClick() {
        if (!this.ensureCurrentTourReady()) return;
        const positions = getWalkthroughSlidePositions(this.getCurrentWalkthrough());
        const index = positions.findIndex(
            (position) =>
                position.sectionIndex === this.state.currentSectionIndex - 1 &&
                position.slideIndex === 0 &&
                position.extensionIndex === -1,
        );
        if (index >= 0) this.setCurrentTourPosition(index);
    }

    handleNextSectionButtonClick() {
        if (!this.ensureCurrentTourReady()) return;
        const positions = getWalkthroughSlidePositions(this.getCurrentWalkthrough());
        const index = positions.findIndex(
            (position) =>
                position.sectionIndex === this.state.currentSectionIndex + 1 &&
                position.slideIndex === 0 &&
                position.extensionIndex === -1,
        );
        if (index >= 0) this.setCurrentTourPosition(index);
        else this.showWalkthroughEnd();
    }

    private moreAboutTopicFilter(): string[] | undefined {
        const { walkthroughData, selectedWalkthroughTopics } = this.state;
        if (!selectedWalkthroughTopics) return undefined;
        if (this.narrowedTopicsFor && this.narrowedTopicsFor === this.state.walkthroughSourceData) {
            return selectedWalkthroughTopics;
        }
        return getWalkthroughTopics(walkthroughData).every((topic) => selectedWalkthroughTopics.includes(topic))
            ? undefined
            : selectedWalkthroughTopics;
    }

    private currentExtensionEligibility() {
        const { tourSelection } = this.state;
        if (!tourSelection) return undefined;
        const pages = this.pagesForSelection(
            this.state.walkthroughSourceData,
            tourSelection,
            this.state.walkthroughData,
        );
        return (id: string) => (!pages || pages.eligible(id)) && !!this.currentPageRequest(id)?.canExpand();
    }

    /** Recheck additions only. An identically named main page can be valid even for a count of zero. */
    private pruneStaleExtensions(): boolean {
        const { walkthroughData, walkthroughSourceData } = this.state;
        if (!walkthroughData || walkthroughData.name !== walkthroughSourceData?.name || this.isPathModeActive())
            return false;
        // Dynamic tours re-materialize their own additions with the current selection.
        if (this.appliedPages?.walkthrough.name === this.state.selectedWalkthrough) return false;
        const eligible = this.currentExtensionEligibility();
        if (!eligible) return false;
        const next = pruneExtensions(walkthroughSourceData, walkthroughData, eligible);
        if (next === walkthroughData) return false;
        this.restoreTourPosition(next);
        return true;
    }

    private moreAboutContext() {
        return {
            walkthrough: this.state.walkthroughData,
            topics: this.moreAboutTopicFilter(),
            capabilities: this.state.datasetCapabilities,
            eligible: this.currentExtensionEligibility(),
            source: this.state.walkthroughSourceData,
        };
    }

    private getMoreAboutCandidates(visible = this.getCurrentWalkthrough()) {
        const { currentSectionIndex, currentSlideIndex, currentExtensionIndex } = this.state;
        const section = visible.children[currentSectionIndex];
        const base = section?.children[currentSlideIndex];
        const slide = currentExtensionIndex < 0 ? base : base?.children?.[currentExtensionIndex];
        if (!slide) return { slide: [], section: [] };
        return recommendMore({ ...this.moreAboutContext(), section, slide });
    }

    private expandMoreAbout(level: 'slide' | 'section') {
        if (!this.ensureCurrentTourReady()) return;
        const visible = this.getCurrentWalkthrough();
        const candidates = this.getMoreAboutCandidates(visible)[level];
        if (!candidates.length) return;

        const walkthroughData = cloneDeep(this.state.walkthroughData);
        const shown = visible.children[this.state.currentSectionIndex];
        const section = walkthroughData.children.find((item) => item.name === shown.name);
        if (!section) return;
        const currentName = this.getCurrentSlideName();
        if (level === 'section') {
            section.children.push(...candidates.map((page) => addition(page, currentName)));
        } else {
            const parentName = shown.children[this.state.currentSlideIndex].name;
            const parent = section.children.find((item) => item.name === parentName);
            if (!parent) return;
            // Keep the outline one level deep, including when expanding a child.
            const children = parent.children || [];
            const at =
                parentName === currentName
                    ? children.length
                    : children.findIndex((child) => child.name === currentName) + 1;
            children.splice(at, 0, ...candidates.map((page) => addition(page, parentName)));
            parent.children = children;
        }
        // A newly introduced topic joins an unfiltered tour only. Narrowed filters are preserved.
        const selectedWalkthroughTopics = this.moreAboutTopicFilter() ?? getWalkthroughTopics(walkthroughData);
        const updated = getFilteredWalkthroughDataByTopic(walkthroughData, selectedWalkthroughTopics);
        const index = getWalkthroughSlidePositions(updated).findIndex(({ slide }) => slide.name === currentName);
        this.setCurrentTourPosition(index, updated, { walkthroughData, selectedWalkthroughTopics });
    }

    handleSlideExtensionButtonClick() {
        this.expandMoreAbout('slide');
    }

    handleSectionExtensionButtonClick() {
        this.expandMoreAbout('section');
    }

    handleRelatedWalkthroughLinkClick(event: any) {
        const walkthroughName = event.currentTarget.value;
        const changed = this.handleSelectedWalkthroughChange(walkthroughName);
        if (changed === false) return;
        notification.close('related-walkthrough');
        notification.close('walkthrough-end');
        this.setState({
            visitedSlides: [],
            currentSectionIndex: -1,
            currentSlideIndex: -1,
            currentExtensionIndex: -1,
        });
    }

    private isPathModeActive(): boolean {
        return this.state.pathModeActive === true;
    }

    handlePathModeChange(active: boolean) {
        const currentPath = this.state.tourSelection.kind === 'path' ? this.state.tourSelection.nodeIds : [];
        const existingDraft = this.state.pathDraftNodeIds || [];
        const draft = existingDraft.length ? existingDraft : currentPath;
        const usesPathSelection = this.state.selectedWalkthrough === 'none' || this.state.tourSelection.kind === 'path';
        const completedSelection: TourSelection =
            !active && draft.length > 0 && usesPathSelection
                ? { kind: 'path', nodeIds: [...draft] }
                : this.state.tourSelection;
        const selectedIds = active
            ? [...draft]
            : completedSelection.kind === 'two-subgraphs'
            ? [...completedSelection.groups.a, ...completedSelection.groups.b]
            : [...completedSelection.nodeIds];
        const currentSnapshot = this.getSelectionSnapshot();
        this.setState(
            {
                pathModeActive: active,
                pathDraftNodeIds: active ? [...draft] : [...existingDraft],
                flowmapHighlightNodeIds: selectedIds,
                tourSelection: completedSelection,
                selectionSnapshot: {
                    ...currentSnapshot,
                    latestNodeIds: [...selectedIds],
                    latestSelectionSource:
                        active || usesPathSelection
                            ? 'path'
                            : completedSelection.kind === 'subgraph'
                            ? 'lasso'
                            : 'click',
                    pathDraftNodeIds: [...draft],
                },
            },
            () => {
                const ids = this.state.flowmapHighlightNodeIds;
                this.vistorianHighlightNodeIds = [...ids];
                this.setDirectRendererSelection(ids);
            },
        );
    }

    handlePathNodeSelect(nodeId: string) {
        if (!this.isPathModeActive()) return;
        const current = this.state.pathDraftNodeIds || [];
        const directed = this.state.datasetCapabilities.hasDirectedLinks;
        const result = current.includes(nodeId)
            ? { accepted: true, nodeIds: truncatePath(current, nodeId) }
            : appendPathNode(
                  current,
                  nodeId,
                  this.getVisibleTourLinks(),
                  directed,
                  this.getTourSession().view(this.tourScope()),
              );
        if (!result.accepted) {
            if (typeof document !== 'undefined') {
                message.info({
                    key: 'message-path-selection',
                    content: this.label('Choose one of the highlighted neighbouring nodes.'),
                    duration: 2,
                });
            }
            return;
        }
        this.commitPathDraft(result.nodeIds);
    }

    private commitPathDraft(next: string[], viewerIds?: readonly string[]) {
        const extendedPath = next.length > this.state.pathDraftNodeIds.length;
        this.vistorianHighlightNodeIds = [...next];
        // NetPanorama toggles the clicked stop off. A path keeps that stop and drops the suffix.
        if (!viewerIds || viewerIds.length !== next.length || next.some((id, i) => id !== viewerIds[i])) {
            this.setDirectRendererSelection(next);
        }
        const nextTourSelection: TourSelection =
            this.state.selectedWalkthrough === 'follow-a-path'
                ? { kind: 'path', nodeIds: next }
                : this.state.tourSelection;
        const currentSnapshot = this.getSelectionSnapshot();
        this.setState(
            {
                captionNotice: '',
                flowmapHighlightNodeIds: next,
                pathDraftNodeIds: next,
                tourSelection: nextTourSelection,
                selectionSnapshot: {
                    ...currentSnapshot,
                    latestNodeIds: [...next],
                    latestSelectionSource: 'path',
                    pathDraftNodeIds: [...next],
                    recentSelections: extendedPath
                        ? appendRecentSelection(currentSnapshot.recentSelections, 'path', next)
                        : currentSnapshot.recentSelections,
                },
            },
            () => {
                if (this.state.selectedWalkthrough === 'follow-a-path') this.updateFollowPathSlides(next);
            },
        );
    }

    handleNodeSelectionChange(ids: string[], source: 'click' | 'lasso' = 'lasso') {
        clearSelectionFeedback(message);
        if (this.isPathModeActive()) {
            const previous = this.state.pathDraftNodeIds;
            const result = reconcilePathSelection(
                previous,
                ids,
                this.getVisibleTourLinks(),
                this.state.datasetCapabilities.hasDirectedLinks,
                this.getTourSession().view(this.tourScope()),
            );
            if (result.accepted) {
                this.commitPathDraft(result.nodeIds, ids);
            } else {
                this.setDirectRendererSelection(previous);
                if (typeof document !== 'undefined') {
                    message.info({
                        key: 'message-path-selection',
                        content: this.label('Choose one highlighted neighbouring node at a time.'),
                        duration: 2,
                    });
                }
            }
            return;
        }
        const walkthrough = this.state.selectedWalkthrough;
        if (walkthrough === 'follow-a-path') {
            // A completed path can only be changed by explicitly re-entering the editor.
            this.setDirectRendererSelection(this.vistorianHighlightNodeIds ?? []);
            return;
        }

        const { nodeById } = this.getTourSession();
        const picked = ids.filter((id) => nodeById.has(id));
        const previous = this.getSelectionSnapshot();
        const snapshot = (live: string[], groups?: string[][]): SelectionSnapshot => ({
            ...previous,
            latestNodeIds: [...live],
            latestSelectionSource: source,
            recentSubgraphs:
                groups ??
                (source === 'lasso'
                    ? appendRecentSubgraph(previous.recentSubgraphs, picked)
                    : previous.recentSubgraphs),
            recentSelections: live.length
                ? appendRecentSelection(previous.recentSelections, source, live)
                : previous.recentSelections,
        });

        if (walkthrough === 'two-subgraphs-comparison') {
            this.vistorianHighlightNodeIds = [...picked];
            if (this.state.isVistorian && source === 'click') {
                // A network click changes the live selection without redefining the two regions.
                this.setState({ flowmapHighlightNodeIds: picked, selectionSnapshot: snapshot(picked) });
                return;
            }
            const { selectionPhase, tourSelection } = this.state;
            const current = tourSelection.kind === 'two-subgraphs' ? tourSelection.groups : { a: [], b: [] };
            const groups = selectionPhase === 'group-b' ? { a: current.a, b: picked } : { a: picked, b: current.b };
            this.setState({
                flowmapHighlightNodeIds: picked,
                tourSelection: { kind: 'two-subgraphs', groups },
                selectionPhase: selectionPhase === 'group-a' ? 'group-b' : selectionPhase,
                selectionSnapshot: snapshot(
                    picked,
                    [groups.a, groups.b].filter((group) => group.length).map((group) => [...group]),
                ),
                captionNotice: '',
            });
            return;
        }

        let tourSelection = this.state.tourSelection;
        let selected = picked;
        let live = picked;
        if (walkthrough === 'two-nodes-comparison' || walkthrough === 'possible-paths-between-two-nodes') {
            const pair = picked.slice(-2) as [string, string];
            selected = pair;
            if (source === 'click') live = pair;
            // A started tour remembers the last complete pair during replacement.
            if (this.state.currentSlideIndex < 0 || pair.length === 2)
                tourSelection = { kind: 'two-nodes', nodeIds: pair };
        } else if (
            walkthrough === 'ego-network-analysis' ||
            (walkthrough === 'custom' &&
                inferTourSelectionRequirement(this.getTourListItem(walkthrough) ?? { type: 'custom' }) === 'one-node')
        ) {
            selected = picked.slice(-1);
            if (source === 'click') live = selected;
            tourSelection = { kind: 'one-node', nodeIds: selected as [string] };
        } else {
            if (walkthrough === 'subgraph-overview') tourSelection = { kind: 'subgraph', nodeIds: picked };
            if (walkthrough === 'none') tourSelection = { kind: 'none', nodeIds: [] };
            // An empty map selection displays all locations without adding them to selection history.
            if (!this.state.isVistorian && !ids.length) selected = [...nodeById.keys()];
        }
        this.vistorianHighlightNodeIds = [...(walkthrough === 'subgraph-overview' ? picked : selected)];
        if (live.length !== picked.length) this.setDirectRendererSelection(live);
        this.setState({
            flowmapHighlightNodeIds: selected,
            tourSelection,
            selectionSnapshot: snapshot(live),
            captionNotice: '',
        });
    }

    updateFollowPathSlides(pathIds: string[]) {
        if (this.state.selectedWalkthrough !== 'follow-a-path') return;
        this.refreshTourPages({ kind: 'path', nodeIds: pathIds });
    }

    handleSelectionClear(target: 'path' | 'undo') {
        if (target === 'undo') {
            const source = this.state.pathModeActive
                ? this.state.pathDraftNodeIds
                : this.state.tourSelection.kind === 'path'
                ? this.state.tourSelection.nodeIds
                : [];
            if (source.length) {
                const nodeIds = source.slice(0, -1);
                const nextTourSelection: TourSelection =
                    this.state.tourSelection.kind === 'path' ? { kind: 'path', nodeIds } : this.state.tourSelection;
                this.setState({
                    flowmapHighlightNodeIds: nodeIds,
                    pathDraftNodeIds: nodeIds,
                    tourSelection: nextTourSelection,
                    selectionSnapshot: {
                        ...this.getSelectionSnapshot(),
                        latestNodeIds: [...nodeIds],
                        latestSelectionSource: 'path',
                        pathDraftNodeIds: [...nodeIds],
                    },
                });
                this.vistorianHighlightNodeIds = nodeIds;
                this.setDirectRendererSelection(nodeIds);
                if (this.state.selectedWalkthrough === 'follow-a-path') this.updateFollowPathSlides(nodeIds);
            }
            return;
        }
        if (target === 'path') {
            const nextTourSelection: TourSelection =
                this.state.tourSelection.kind === 'path' ? { kind: 'path', nodeIds: [] } : this.state.tourSelection;
            this.setState({
                flowmapHighlightNodeIds: [],
                pathDraftNodeIds: [],
                tourSelection: nextTourSelection,
                selectionSnapshot: {
                    ...this.getSelectionSnapshot(),
                    latestNodeIds: [],
                    latestSelectionSource: 'path',
                    pathDraftNodeIds: [],
                },
            });
            this.vistorianHighlightNodeIds = [];
            this.setDirectRendererSelection([]);
            if (this.state.selectedWalkthrough === 'follow-a-path') this.updateFollowPathSlides([]);
            return;
        }
    }

    showWalkthroughStart() {
        if (getWalkthroughSlideNumber(this.state.walkthroughData) === 0) {
            notification.close('walkthrough-start');
            this.setState({ currentSlidePosition: 0, currentSlideIndex: -1, currentSectionIndex: -1 });
            return;
        }
        notification.open({
            className: 'walkthrough-start-notice',
            key: 'walkthrough-start',
            duration: 0,
            getContainer: () => document.querySelector('#content-canvas') as HTMLElement,
            placement: 'topLeft',
            message: (
                <Space>
                    <Text>Tour:</Text>
                    <Title className="!mb-0" level={4}>
                        {formatTitle(
                            this.state.walkthroughData.title,
                            this.state.terminology,
                            this.state.walkthroughData.name === 'custom',
                        )}
                    </Title>
                </Space>
            ),
            description: (
                <Space direction="vertical" size="middle">
                    <Text>
                        {formatTitle(
                            this.state.walkthroughData.abstract,
                            this.state.terminology,
                            this.state.walkthroughData.name === 'custom',
                        )}
                    </Text>
                    <Button
                        size="large"
                        type="primary"
                        block={true}
                        onClick={this.handleWalkthroughStartButtonClick}
                        icon={<PlayCircleOutlined className="relative -top-1" />}>
                        Click to start
                    </Button>
                </Space>
            ),
            style: {
                width: 400,
            },
            onClose: () => {
                this.handleWalkthroughStartButtonClick();
            },
        });
    }

    private availableRelatedTours(type?: string, availability?: Record<string, TourAvailability>) {
        return walkthroughList.filter(
            (item) =>
                item.type === type &&
                item.name !== this.state.selectedWalkthrough &&
                (availability?.[item.name] ?? this.getTourAvailability(item.name)).enabled,
        );
    }

    showWalkthroughEnd() {
        const { title, walkthroughType } = this.state.walkthroughData;
        const related = this.availableRelatedTours(walkthroughType);
        notification.success({
            className: '!right-[calc(50vw-216px)] !top-[25vh]',
            key: 'walkthrough-end',
            duration: related.length ? 0 : 4,
            message: `${formatTitle(
                title,
                this.state.terminology,
                this.state.walkthroughData.name === 'custom',
            )} completed`,
            description: related.length ? (
                <Space direction="vertical">
                    <Text>Related tours</Text>
                    {related.map((item) => (
                        <div key={item.name}>
                            <Button
                                type="link"
                                className="!text-base !font-medium !p-0"
                                value={item.name}
                                onClick={this.handleRelatedWalkthroughLinkClick}>
                                {this.label(item.title)}
                            </Button>
                            <Paragraph>{this.label(item.abstract)}</Paragraph>
                        </div>
                    ))}
                </Space>
            ) : undefined,
        });
    }

    showRelatedWalkthrough() {
        const tour = this.getCurrentWalkthrough();
        const current = getWalkthroughSlidePositions(tour)[this.getCurrentPageIndex(tour)];
        const related = this.availableRelatedTours(current?.slide.return);
        if (!related.length) return;
        notification.info({
            className: '!bottom-[5vh]',
            key: 'related-walkthrough',
            message: 'Related tours',
            description: (
                <Space direction="vertical">
                    {related.map((item) => (
                        <Tooltip key={item.name} title={this.label(item.abstract)}>
                            <Button type="link" value={item.name} onClick={this.handleRelatedWalkthroughLinkClick}>
                                {`[${this.label(item.type)}] ${this.label(item.title)}`}
                            </Button>
                        </Tooltip>
                    ))}
                </Space>
            ),
            duration: 0,
            icon: <BulbFilled className="!text-[#1890ff]" />,
            btn: (
                <Button type="primary" size="small" onClick={() => notification.close('related-walkthrough')}>
                    Close
                </Button>
            ),
            placement: 'bottomRight',
        });
    }

    handleTutorialButtonClick() {
        // Intro.js accepts HTML. Escape user terminology before passing it to the tutorial.
        const instruction = (text: string) => escape(this.label(text));
        introJs()
            .setOptions({
                steps: [
                    {
                        title: 'Dataset',
                        element: document.querySelector('#panel-dataset') as Element,
                        intro: 'You may load example dataset to try out functions in the system.',
                    },
                    {
                        title: 'Tour',
                        element: document.querySelector('#walkthrough-select') as Element,
                        intro: 'You may select a tour to guide your data exploration.',
                    },
                    {
                        title: 'Filter your tour ',
                        element: document.querySelector('#btn-config') as Element,
                        intro: 'You may customize your tour by filtering topics in a tour.',
                    },
                    {
                        title: 'Tour outline',
                        element: document.querySelector('#outlines') as Element,
                        intro: 'This part will be the outline of the tour. And you can click to select any interesting fact about the dataset',
                        position: 'right',
                    },
                    {
                        title: 'Progress bar for the tour',
                        element: document.querySelector('#progress-bar') as Element,
                        intro: 'The progress of the tour will be show here',
                    },
                    {
                        title: 'Export your tour',
                        element: document.querySelector('#btn-export') as Element,
                        intro: 'You may click this button to export your customized tour.',
                    },
                    {
                        title: 'Edit your tour',
                        element: document.querySelector('#btn-walkthrough-edit') as Element,
                        intro: 'You may click this button to edit the current tour.',
                    },
                    {
                        title: 'Main view',
                        element: document.querySelector('#content-canvas') as Element,
                        intro: this.state.isVistorian
                            ? instruction('Click nodes to select them. Click a selected node again to remove it.')
                            : instruction('Draw a region with the map selection tool to select a group of nodes.'),
                    },
                    {
                        title: 'Navigation buttons',
                        element: document.querySelector('#btn-slide-next') as Element,
                        intro: 'You can switch slides by clicking the previous/next buttons.',
                    },
                    {
                        title: 'Bookmark interested slides',
                        element: document.querySelector('#btn-star') as Element,
                        intro: 'You may bookmark the current slide by clicking this button. The bookmarked slides will be stored in the "Bookmarks" tab on the left tour outline panel.',
                    },
                    {
                        title: instruction('Reset node selection'),
                        element: document.querySelector('#btn-reset') as Element,
                        intro: instruction('You may click this button to reset the node selection.'),
                    },
                    {
                        title: 'Navigation',
                        element: document.querySelector('#control-button-group') as Element,
                        intro: 'You may also navigate and explore different slides through these control buttons.',
                    },
                    {
                        title: 'Navigation buttons',
                        element: document.querySelector('.btn-section') as Element,
                        intro: 'Buttons for navigating between sections of the tour.',
                    },
                    {
                        title: 'Navigation buttons',
                        element: document.querySelector('.btn-slide') as Element,
                        intro: 'Buttons for navigating between slides.',
                    },
                    {
                        title: 'Slide extension',
                        element: document.querySelector('#btn-slide-extension') as Element,
                        intro: 'This button is for extending the current slide.',
                    },
                    {
                        title: 'Section extension',
                        element: document.querySelector('#btn-section-extension') as Element,
                        intro: 'This button allows you to know more about the current section.',
                    },
                    {
                        title: 'Related tour',
                        element: document.querySelector('#btn-related-walkthrough') as Element,
                        intro: 'Based on the displayed results, you may switch to other related tour.',
                    },
                    {
                        title: 'Contact us',
                        element: document.querySelector('#btn-contact') as Element,
                        intro: 'Finally, please feel free to contact us if you have any questions or suggestions.',
                    },
                ],
            })
            .start();
    }

    handleStatsButtonClick() {
        this.stats.setVisible(false);
        const snapshot = this.stats.snapshot();
        this.setState({
            statsPreview: {
                summary: snapshot.summary,
                json: JSON.stringify(snapshot, null, 2),
                filename: `network-narratives-stats-${snapshot.exportedAt.replace(/:/g, '-')}.json`,
            },
        });
    }

    private renderStatsModal() {
        const { statsPreview } = this.state;
        const summary = statsPreview?.summary;
        const download = () => {
            if (!statsPreview) return;
            const blob = new Blob([statsPreview.json], { type: 'application/json;charset=utf-8' });
            FileSaver.saveAs(blob, statsPreview.filename);
        };

        return (
            <Modal
                title="Tour statistics"
                className="stats-modal"
                width={680}
                zIndex={1100}
                centered
                destroyOnClose
                open={!!statsPreview}
                onCancel={() => this.setState({ statsPreview: undefined })}
                cancelText="Close"
                onOk={download}
                okText="Download JSON"
                okButtonProps={{ icon: <DownloadOutlined /> }}>
                {summary && (
                    <dl className="stats-summary">
                        {[
                            ['Tours', summary.toursStarted],
                            ['Slides', summary.uniqueSlides],
                            ['Visits', summary.visitCount],
                            ['Viewing time', `${summary.durationMs / 1000} s`],
                        ].map(([label, value]) => (
                            <div key={label}>
                                <dt>{label}</dt>
                                <dd>{value}</dd>
                            </div>
                        ))}
                    </dl>
                )}
                <pre className="stats-preview" role="region" aria-label="Tour statistics JSON" tabIndex={0}>
                    {statsPreview?.json}
                </pre>
            </Modal>
        );
    }

    handleVersionSwitchChange(checked: boolean) {
        if (checked) {
            d3.selectAll('.lite-version').style('visibility', 'visible');
            this.setState({ isLiteVersion: false, mapDrawingControlVisible: true });
        } else {
            d3.selectAll('.lite-version').style('visibility', 'hidden');
            this.setState({ isLiteVersion: true, mapDrawingControlVisible: false });
        }
    }

    handleContactButtonClick() {
        Modal.info({
            title: 'Contact us',
            width: 600,
            icon: <MailOutlined />,
            content: (
                <Space direction="vertical">
                    <Paragraph>Please feel free to contact us if you have any questions or suggestions :)</Paragraph>
                    <Space>
                        <Text>
                            <Link href="https://wenchao.li" target="_blank">
                                Wenchao Li
                            </Link>
                            :
                        </Text>
                        <Link href="mailto:wenchao.li@connect.ust.hk" target="_blank">
                            wenchao.li@connect.ust.hk
                        </Link>
                    </Space>
                    <Space>
                        <Text>Benjamin Bach: </Text>
                        <Link href="mailto:bbach@ed.ac.uk" target="_blank">
                            bbach@ed.ac.uk
                        </Link>
                    </Space>
                    <Space>
                        <Text>James Scott-Brown: </Text>
                        <Link href="mailto:jscottb@ed.ac.uk" target="_blank">
                            jscottb@ed.ac.uk
                        </Link>
                    </Space>
                </Space>
            ),
        });
    }

    onSiderResize = (width: number) => {
        this.setState({ siderWidth: width });
    };

    onEditorResize = (_event: React.SyntheticEvent, { size }: ResizeCallbackData) => {
        this.setState({ editorWidth: size.width });
    };

    private getCurrentSlideName(): string {
        const { state } = this;
        const currentWalkthroughData = this.getCurrentWalkthrough();
        const section = currentWalkthroughData.children[state.currentSectionIndex];
        const slide = section?.children[state.currentSlideIndex];
        if (!slide) return '';
        if (slide.children && state.currentExtensionIndex > -1) {
            return slide.children[state.currentExtensionIndex]?.name || '';
        }
        return slide.name;
    }

    private getVisualizationRevision(): VisualizationRevision<ResolvedPage> {
        const selectedIds = this.state.isVistorian
            ? this.vistorianHighlightNodeIds
            : this.state.flowmapHighlightNodeIds;
        const name = this.state.captionNotice ? '' : this.getCurrentSlideName();
        // Selection or filters can invalidate a page before the outline has refreshed.
        const blocked =
            this.directRenderer &&
            resolveDefinition(name) &&
            !this.getTourAvailability(this.state.selectedWalkthrough).enabled;
        return {
            datasetKey: this.state.vistorianDataset,
            rendererKey: this.directRenderer,
            slideName: blocked ? '' : name,
            selectedIds: [...selectedIds],
            selectionKey: JSON.stringify([
                this.state.tourSelection,
                this.state.selectionPhase,
                this.state.pathModeActive,
                this.state.pathDraftNodeIds,
                this.state.vistorianLinkTypeFilter,
            ]),
            timeRange: this.vistorianTimeRange ? [...this.vistorianTimeRange] : undefined,
            directed: this.state.datasetCapabilities.hasDirectedLinks,
        };
    }

    private tourSession?: TourSession;

    private getTourSession(): TourSession {
        const { nodeData: nodes, linkData: edges, datasetCapabilities } = this.state;
        const directed = datasetCapabilities.hasDirectedLinks;
        const previous = this.tourSession;
        const graph =
            this.state.isVistorian && (this.state.withTimeInfo || datasetCapabilities.hasTime)
                ? this.vistorianGraph
                : undefined;
        if (
            previous &&
            previous.nodes === nodes &&
            previous.edges === edges &&
            previous.directed === directed &&
            previous.temporalGraph === graph
        ) {
            return previous;
        }
        this.tourSession = sourceSession(nodes, edges, directed, this.directNetwork ? 'events' : 'flow', graph);
        return this.tourSession;
    }

    private tourScope(fullHistory = false): Scope {
        const types = this.state.vistorianLinkTypeFilter ?? [];
        if (!this.state.isVistorian) return { kind: 'visible', types: [] };
        if (fullHistory) return { kind: 'history', types };
        const range = this.vistorianTimeRange;
        const full = this.networkIds?.fullRange;
        // The temporal tour restores the complete date extent when it exits.
        if (range && full && Math.min(...range) === full[0] && Math.max(...range) === full[1]) {
            return { kind: 'visible', types };
        }
        return { kind: 'visible', types, range };
    }

    private getVisibleTourLinks(): LinkItem[] {
        if (!this.state.linkData) return [];
        if (!this.state.isVistorian) return this.state.linkData;
        return this.getTourSession().links(this.tourScope());
    }

    private pageScope(tourName: string, fullHistory: boolean): Scope {
        const scope = this.tourScope(fullHistory);
        return !fullHistory && this.isLeavingTemporalTour(tourName) ? { kind: 'visible', types: scope.types } : scope;
    }

    private currentPageRequest(
        slideName: string,
        selection = this.state.tourSelection,
        canExpandSlide?: boolean,
        target?: string,
    ) {
        const { walkthroughSourceData, datasetCapabilities } = this.state;
        const tourName = target ?? this.state.selectedWalkthrough;
        const editing = !target && slideName === 'path-node-count' && this.isPathModeActive();
        // The editor and its selection handlers must see the same visible events, even over a temporal page.
        const fullHistory =
            !editing && (tourName === 'temporal-network-exploration' || slideName.startsWith('temporal-'));
        // A custom outline may mix ego and region pages. The typed selection is only the initial pick.
        const live =
            tourName === 'custom' ||
            tourName === 'bookmarked-slides' ||
            (!target && walkthroughSourceData?.walkthroughType === 'custom');
        const query = {
            tourName,
            ...(editing
                ? { ids: this.state.pathDraftNodeIds }
                : pageSelection(slideName, selection, live ? this.getSelectionSnapshot() : undefined)),
            editing,
            hasMeaningfulLinkWeights: datasetCapabilities.hasMeaningfulLinkWeights,
            hasGeography: this.state.withGeography,
            canExpandSlide: slideName === 'alternative-path-1' ? canExpandSlide : undefined,
        };
        return pageRequest(slideName, this.getTourSession(), this.pageScope(tourName, fullHistory), query);
    }

    private selectCurrentPage(
        slideName = this.getCurrentSlideName(),
        selection = this.state.tourSelection,
        canExpandSlide?: boolean,
    ): ResolvedPage | undefined {
        const preview =
            slideName === 'pair-selection' ||
            slideName === 'subgraph-selection' ||
            (slideName === 'path-node-count' && this.isPathModeActive());
        if (!slideName || (!preview && this.state.captionNotice) || this.getDatasetStatus() !== 'ready')
            return undefined;
        if (slideName === 'alternative-path-1' && canExpandSlide === undefined)
            canExpandSlide = this.getMoreAboutCandidates().slide.length > 0;
        return this.currentPageRequest(slideName, selection, canExpandSlide)?.evaluate();
    }

    private getSlideLinks(): LinkItem[] {
        const kind = this.state.tourSelection?.kind;
        return this.isPathModeActive() || kind === 'two-nodes' || kind === 'two-subgraphs' || kind === 'path'
            ? this.getVisibleTourLinks()
            : this.state.linkData;
    }

    private getCanvasFocus(slideName: string): { slideName: string; selection: TourSelection } {
        const selection = this.state.tourSelection;
        if (this.isPathModeActive()) {
            return { slideName: 'path-node-count', selection: { kind: 'path', nodeIds: this.state.pathDraftNodeIds } };
        }
        if (selection?.kind === 'two-nodes') {
            // The tour remembers its last complete pair while a replacement is being picked.
            const liveIds = this.state.selectionSnapshot?.latestNodeIds;
            if (liveIds && liveIds.length !== 2) {
                const partialPair = (liveIds.length < 2 ? liveIds : []) as [string, string];
                return { slideName: 'pair-selection', selection: { kind: 'two-nodes', nodeIds: partialPair } };
            }
            return { slideName: slideName || 'pair-selection', selection };
        }
        if (
            selection?.kind === 'two-subgraphs' &&
            (!slideName || !selection.groups.a.length || !selection.groups.b.length)
        ) {
            return { slideName: 'subgraph-selection', selection };
        }
        return { slideName: slideName || (selection?.kind === 'path' ? 'path-node-count' : ''), selection };
    }

    /** Commit the selected scene only to the viewer bound to this dataset. */
    private applyVisualizationIfNeeded(): void {
        const renderer = this.directRenderer;
        const ids = this.networkIds;
        if (!this.state.isVistorian || !this.state.nodeData.length || !renderer || !ids) {
            this.visualizationRevision = undefined;
            return;
        }
        const revision = this.getVisualizationRevision();
        const canvas = this.getCanvasFocus(revision.slideName);
        const page = this.selectCurrentPage(canvas.slideName, canvas.selection);
        revision.pageKey = page;
        if (!shouldApplyVisualization(this.visualizationRevision, revision)) return;
        const previous = this.visualizationRevision;
        this.visualizationRevision = revision;
        const leavingWindow = previous?.pageKey?.scene.time && !page?.scene.time;
        if (!page) {
            if (previous?.pageKey)
                applyNetworkFrame(renderer, {
                    clusters: {},
                    halos: {},
                    inactive: [],
                    range: leavingWindow ? this.userWindow() : undefined,
                });
            return;
        }
        const frame = projectNetwork(page.scene, page.view, ids);
        // Before Start, the selected path is a preview over the full background.
        if (!revision.slideName && frame.focus) frame.focus.contextLinkIds = undefined;
        applyNetworkFrame(renderer, leavingWindow ? { ...frame, range: this.userWindow() } : frame);
    }

    private bindDirectNetwork(network: CanonicalNetwork, nodes: NodeItem[], edges: LinkItem[]) {
        this.networkIds = createNetworkIds(network, nodes, edges);
        this.directNetwork = network;
    }

    private setDirectRendererSelection(nodeIds: readonly string[]): void {
        if (!this.directRenderer) return;
        const mapping = this.networkIds?.nodes.internalToExternal;
        this.directRenderer.setSelection(mapping ? mapIds(nodeIds, mapping) : [...nodeIds], []);
    }

    private async mountDirectRenderer(network: CanonicalNetwork) {
        const renderer = new DirectRenderer({
            assetBaseUrl: assetUrl('vistorian2'),
            containerId: 'network',
            template: 'nodelink',
            showLabels: network.nodes.length <= 1000,
            renderer: network.nodes.length > 1000 || network.links.length > 2000 ? 'canvas' : 'svg',
            onSelection: (ids) => {
                if (this.directRenderer !== renderer || !this.networkIds) return;
                const mappedIds = mapIds(ids, this.networkIds.nodes.externalToInternal);
                this.handleNodeSelectionChange(mappedIds, 'click');
            },
            onTimeRange: (range) => {
                if (
                    this.directRenderer === renderer &&
                    (range[0] !== this.vistorianTimeRange?.[0] || range[1] !== this.vistorianTimeRange?.[1])
                ) {
                    this.vistorianTimeRange = range;
                    this.forceUpdate();
                }
            },
            onLinkTypeFilterChange: (types) => {
                if (this.directRenderer === renderer) this.handleVistorianLinkTypeFilterChange(types);
            },
            onError: (error) => console.warn('Vistorian 2.0 renderer error', error),
        });
        this.directRenderer = renderer;
        try {
            renderer.setTerminology(this.state.terminology);
            await renderer.mount(network);
        } catch (error) {
            // A dataset switch disposes the previous renderer while its async
            // runtime or viewer promise may still be settling. Do not report
            // an error for a renderer that no longer owns the active dataset.
            if (this.directRenderer !== renderer) return;
            const normalizedError = error instanceof Error ? error : new Error(String(error));
            console.error('Unable to render network', {
                dataset: network.id,
                renderer: 'direct',
                errorType: normalizedError.name,
                message: normalizedError.message,
            });
            renderer.dispose();
            this.directRenderer = undefined;
            notification.error({
                message: `Unable to render ${this.state.selectedExampleDataset?.label ?? network.id} network`,
                description: normalizedError.message,
            });
        }
    }

    render() {
        const linkVisData = this.state.datasetModalVisible ? linkDistribution(this.state.linkData) : [];

        const { currentSectionIndex, currentSlideIndex, currentExtensionIndex } = this.state;
        const nodes = this.state.nodeData;
        const links = this.getSlideLinks();
        const tourAvailability = this.getTourAvailabilityMap();
        const pathAvailability = tourAvailability['follow-a-path'];
        const pathControls =
            this.state.mapDrawingControlVisible &&
            (pathAvailability.enabled || pathAvailability.reason === 'path-invalid')
                ? {
                      terminology: this.state.terminology,
                      nodeIds: this.state.pathDraftNodeIds,
                      nodeLabels: this.nodeLabels(this.state.pathDraftNodeIds),
                      directed: this.state.datasetCapabilities.hasDirectedLinks,
                      valid: pathAvailability.enabled,
                      onClear: this.handleSelectionClear,
                  }
                : undefined;
        const currentWalkthroughData = this.getCurrentWalkthrough();
        let currentSlideTitle = 'the slide';
        let currentSectionTitle = 'the section';
        let sectionSlideTitle = '';
        let slideExtensible = false;
        let sectionExtensible = false;
        let walkthroughExtensible = false; // for related walkthrough
        let activeBookmarkKey: string | undefined;
        let isBookmarked = false;
        let slideText: ReactNode = 'Please select a tour on the left panel.';
        let slideName = '';
        let resolvedPage: ResolvedPage | undefined;
        const editingPath = this.isPathModeActive();
        const recentSelections = editingPath
            ? [{ source: 'path' as const, nodeIds: this.state.pathDraftNodeIds }]
            : visibleSelections(this.getSelectionSnapshot());
        const showBookmark = this.state.selectedWalkthrough !== 'none' && this.state.currentSlideIndex >= 0;
        const currentAvailability =
            !editingPath && this.state.selectedWalkthrough !== 'none'
                ? tourAvailability[this.state.selectedWalkthrough] ??
                  this.getTourAvailability(this.state.selectedWalkthrough)
                : undefined;
        const isTourReady = currentAvailability?.enabled === true && currentWalkthroughData.children.length > 0;
        const moreAbout = isTourReady ? recommendMore.forOutline(this.moreAboutContext()) : undefined;
        const currentPageIndex = this.getCurrentPageIndex(currentWalkthroughData);
        const canGoPreviousSlide = isTourReady && currentPageIndex > 0;
        // The final Next action opens the existing completion notification without advancing.
        const canGoNextSlide = isTourReady && currentPageIndex >= 0;
        const canGoPreviousSection = isTourReady && currentSectionIndex > 0;
        const canGoNextSection =
            isTourReady && currentSectionIndex >= 0 && currentSectionIndex + 1 < currentWalkthroughData.children.length;

        if (this.getDatasetStatus() === 'idle') {
            slideText = 'Please load a dataset to enable tours.';
        } else if (this.getDatasetStatus() === 'loading') {
            slideText = 'Loading dataset…';
        } else if (this.getDatasetStatus() === 'error') {
            slideText = this.state.captionNotice || 'Unable to load the selected dataset.';
        } else if (currentAvailability && !currentAvailability.enabled) {
            slideText = currentAvailability.message;
        } else if (this.state.captionNotice) {
            slideText = this.state.captionNotice;
        } else if (this.state.isVistorian && this.state.selectedWalkthrough === 'none' && !editingPath) {
            slideText = this.networkSelectionHint(pathAvailability.enabled);
        } else if (this.state.selectedWalkthrough !== 'none' && currentWalkthroughData.children.length === 0) {
            slideText = 'Select at least one topic to show tour slides.';
        }

        // A selection change renders once before componentDidUpdate can remove invalid pages.
        const currentBase = currentWalkthroughData.children[currentSectionIndex]?.children[currentSlideIndex];
        const current = currentExtensionIndex >= 0 ? currentBase?.children?.[currentExtensionIndex] : currentBase;
        // A main comparison can truthfully report zero even when the same optional detail is ineligible.
        const stalePage =
            isTourReady &&
            current &&
            (addedFrom(current)
                ? this.currentExtensionEligibility()?.(current.name) === false
                : this.appliedPages?.walkthrough.name === this.state.selectedWalkthrough &&
                  this.pagesForSelection(
                      this.state.walkthroughSourceData,
                      this.state.tourSelection,
                      this.state.walkthroughData,
                  )?.eligible(current.name) === false);
        if (
            isTourReady &&
            !stalePage &&
            !this.state.captionNotice &&
            currentWalkthroughData['children'].length &&
            currentSectionIndex > -1
        ) {
            const currentSection = currentWalkthroughData['children'][currentSectionIndex];
            const custom = currentWalkthroughData.name === 'custom';
            currentSectionTitle = formatTitle(currentSection.title, this.state.terminology, custom);
            if (currentSection['children'].length && currentSlideIndex > -1) {
                let currentSlide = currentSection['children'][currentSlideIndex];
                if (currentSlide['children'] && currentExtensionIndex > -1) {
                    // Extension
                    currentSlide = currentSlide['children'][currentExtensionIndex];
                }
                currentSlideTitle = formatSlideTitle(
                    currentSlide,
                    this.state.terminology,
                    custom && !addedFrom(currentSlide),
                );
                sectionSlideTitle = `${currentSectionTitle}: ${currentSlideTitle}`;

                // Button status
                activeBookmarkKey = addressOf(
                    currentWalkthroughData,
                    currentSection,
                    currentBase,
                    currentExtensionIndex >= 0 ? currentSlide : undefined,
                    this.customRevision,
                ).key;
                isBookmarked =
                    this.state.bookmarkWalkthroughData.children[0]?.children.some(
                        (item) => bookmarkOf(item)?.key === activeBookmarkKey,
                    ) ?? false;
                const candidates = moreAbout!.candidates(currentSection, currentSlide);
                slideExtensible = candidates.slide.length > 0;
                sectionExtensible = candidates.section.length > 0;
                walkthroughExtensible = this.availableRelatedTours(currentSlide.return, tourAvailability).length > 0;

                slideName = currentSlide['name'];
                resolvedPage = this.selectCurrentPage(slideName, this.state.tourSelection, slideExtensible);
                slideText = resolvedPage
                    ? formatCaption(resolvedPage, this.state.terminology)
                    : unavailableSlideMessage(slideName, this.state.terminology);
            }
        }

        const canvasFocus = this.getCanvasFocus(slideName);
        const canvasPage =
            canvasFocus.slideName === slideName
                ? resolvedPage
                : this.selectCurrentPage(canvasFocus.slideName, canvasFocus.selection);
        if (editingPath && canvasPage) slideText = formatCaption(canvasPage, this.state.terminology);
        const pageRevision = JSON.stringify([
            editingPath,
            this.state.selectedWalkthrough,
            currentSectionIndex,
            currentSlideIndex,
            currentExtensionIndex,
        ]);
        const expandableSlides = moreAbout?.expandableSlides() ?? new Set<string>();
        // Walkthrough progress
        let slideProgressPercent = 0;
        const { currentSlidePosition, totalSlideNumber } = this.state;
        if (totalSlideNumber > 0) {
            slideProgressPercent = Number(((currentSlidePosition / totalSlideNumber) * 100).toFixed(1));
        }

        return (
            <Layout className="h-screen">
                <Header className="w-screen !h-10 !leading-[2.5rem] !px-4 !bg-slate-800 ">
                    <Row justify="space-between">
                        <Col>
                            <BiNetworkChart className="inline-block text-2xl text-white relative -top-1 mr-1" />
                            <Space size="middle">
                                <Text className="relative top-0.5 px-1 text-2xl !text-white font-bold">
                                    NetworkNarratives
                                </Text>
                                <Button
                                    size="small"
                                    type="dashed"
                                    ghost={true}
                                    className="!text-white"
                                    icon={<QuestionCircleOutlined className="relative !-top-0.5" />}
                                    onClick={this.handleTutorialButtonClick}>
                                    Tutorial
                                </Button>
                                <Button
                                    size="small"
                                    type="dashed"
                                    ghost={true}
                                    className="!text-white"
                                    icon={<NodeIndexOutlined className="relative !-top-0.5" />}
                                    href={appUrl('tours/')}
                                    target="_blank">
                                    Tours
                                </Button>
                            </Space>
                        </Col>
                        <Col>
                            <Space size="small">
                                <Switch
                                    checkedChildren="Full"
                                    unCheckedChildren="Lite"
                                    defaultChecked={true}
                                    onChange={this.handleVersionSwitchChange}
                                />
                                <Button
                                    size="small"
                                    type="dashed"
                                    ghost={true}
                                    className="!text-white"
                                    title="Preview tour statistics"
                                    aria-haspopup="dialog"
                                    onClick={this.handleStatsButtonClick}>
                                    Stats
                                </Button>
                                <Button
                                    id="btn-contact"
                                    size="small"
                                    type="dashed"
                                    ghost={true}
                                    className="!text-white"
                                    icon={<MailOutlined className="relative !-top-0.5" />}
                                    onClick={this.handleContactButtonClick}>
                                    Contact us
                                </Button>
                            </Space>
                        </Col>
                    </Row>
                </Header>
                <Layout className="container mx-auto">
                    <ConfigurationResizable
                        terminology={this.state.terminology}
                        width={this.state.siderWidth}
                        onWidthCommit={this.onSiderResize}
                        datasetType="local"
                        datasetId={this.state.selectedExampleDataset?.value}
                        datasetTitle={this.state.selectedExampleDataset?.label ?? ''}
                        walkthroughData={this.state.walkthroughData}
                        visibleWalkthrough={currentWalkthroughData}
                        bookmarkWalkthroughData={this.state.bookmarkWalkthroughData}
                        customWalkthroughData={this.state.customWalkthroughData}
                        selectedTopics={this.state.selectedWalkthroughTopics}
                        expandableSlides={expandableSlides}
                        selectedSlide={this.state.selectedSlideName}
                        visitedSlides={this.state.visitedSlides}
                        selectedWalkthrough={this.state.selectedWalkthrough}
                        pathModeActive={this.state.pathModeActive}
                        tourAvailability={tourAvailability}
                        onDatasetButtonClick={this.handleDatasetButtonClick}
                        onWalkthroughEditButtonClick={this.handleWalkthroughEditorVisible}
                        onWalkthroughDataChange={this.handleWalkthroughDataChange}
                        onTopicChange={this.handleWalkthroughTopicChange}
                        onSectionIndexChange={this.handleSectionIndexChange}
                        onSlideIndexChange={this.handleSlideIndexChange}
                        onExtensionIndexChange={this.handleExtensionIndexChange}
                        onSelectedWalkthroughChange={this.handleSelectedWalkthroughChange}
                        onSelectedSlideChange={this.handleSelectedSlideChange}
                        onBookmarkSelect={this.handleBookmarkSelect}
                        activeBookmarkKey={activeBookmarkKey}
                        onVisitedSlidesChange={this.handleVisitedSlidesChange}
                    />
                    <Layout className="p-2">
                        <Content id="layout-content" className="h-full !bg-white">
                            <Card
                                size="small"
                                title={
                                    <Text className="!font-medium">
                                        {sectionSlideTitle}
                                        <TourSlideInfo
                                            terminology={this.state.terminology}
                                            key={pageRevision}
                                            slideName={slideName}
                                            eventNetwork={
                                                resolvedPage?.view.history?.isEventNetwork ?? this.state.isVistorian
                                            }
                                        />
                                    </Text>
                                }>
                                <Row className="h-full">
                                    <Col id="content-canvas" span={24} className="h-[75%]">
                                        {this.state.withGeography && (
                                            <div id="map" className="h-full bg-gray-100">
                                                <React.Suspense fallback={<div className="h-full w-full" />}>
                                                    {this.state.nodeData.length !== 0 ? (
                                                        <GeoFlow
                                                            terminology={this.state.terminology}
                                                            mapDrawingControlVisible={
                                                                this.state.mapDrawingControlVisible
                                                            }
                                                            locations={nodes}
                                                            flows={links}
                                                            slideName={canvasFocus.slideName}
                                                            resolvedPage={canvasPage}
                                                            activeTourSlide={Boolean(slideName)}
                                                            cameraRevision={pageRevision}
                                                            selectedLocationIds={
                                                                this.state.pathModeActive
                                                                    ? this.state.pathDraftNodeIds
                                                                    : this.state.flowmapHighlightNodeIds
                                                            }
                                                            onNodeSelectionChange={this.handleNodeSelectionChange}
                                                            selectionMode={
                                                                this.state.pathModeActive
                                                                    ? 'path'
                                                                    : this.state.tourSelection.kind
                                                            }
                                                            tourSelection={canvasFocus.selection}
                                                            directed={this.state.datasetCapabilities.hasDirectedLinks}
                                                            pathModeActive={this.state.pathModeActive}
                                                            pathControls={pathControls}
                                                            onPathModeChange={this.handlePathModeChange}
                                                            onPathNodeSelect={this.handlePathNodeSelect}
                                                            onResetSelection={this.handleResetButtonClick}
                                                        />
                                                    ) : (
                                                        <EmptyBasemap />
                                                    )}
                                                </React.Suspense>
                                            </div>
                                        )}
                                        {!this.state.withGeography && <div id="network" className="h-full"></div>}
                                        {!this.state.withGeography && (
                                            // Same vertical stack, inset and order as the Geo map controls.
                                            <div
                                                className="network-path-controls lite-version"
                                                aria-label="Selection controls">
                                                {pathControls && (
                                                    <PathControls
                                                        {...pathControls}
                                                        active={this.state.pathModeActive}
                                                        onToggle={() =>
                                                            this.handlePathModeChange(!this.state.pathModeActive)
                                                        }
                                                    />
                                                )}
                                                <Tooltip
                                                    title={
                                                        this.state.pathDraftNodeIds.length
                                                            ? this.label('Reset node selection and clear path')
                                                            : this.label('Reset node selection')
                                                    }
                                                    placement="left">
                                                    <Button
                                                        id="btn-reset"
                                                        aria-label={this.label('Reset node selection')}
                                                        className="map-selection-button"
                                                        icon={<SyncOutlined className="!text-white" />}
                                                        onClick={this.handleResetButtonClick}
                                                    />
                                                </Tooltip>
                                            </div>
                                        )}
                                        <div id="slide-interaction">
                                            <Button
                                                size="large"
                                                disabled={!canGoPreviousSlide}
                                                id="btn-slide-back"
                                                className="lite-version !w-9"
                                                icon={<LeftOutlined className="!text-2xl" />}
                                                onClick={this.handlePreviousSlideButtonClick}
                                            />
                                            {nodes.length === 0 && (
                                                <Button
                                                    size="large"
                                                    icon={<DatabaseOutlined />}
                                                    onClick={this.handleDatasetButtonClick}>
                                                    Select example dataset
                                                </Button>
                                            )}
                                            <Button
                                                size="large"
                                                disabled={!canGoNextSlide}
                                                id="btn-slide-next"
                                                className="lite-version !w-9"
                                                icon={<RightOutlined className="!text-2xl" />}
                                                onClick={this.handleNextSlideButtonClick}
                                            />
                                        </div>
                                        {!editingPath && showBookmark && (
                                            <div
                                                id="canvas-utility-controls"
                                                className="lite-version"
                                                aria-label="Canvas actions">
                                                <Button
                                                    size="large"
                                                    disabled={false}
                                                    id="btn-star"
                                                    aria-label={
                                                        isBookmarked
                                                            ? 'Remove the bookmark of the current slide'
                                                            : 'Create a bookmark for the current slide'
                                                    }
                                                    className="canvas-bookmark-button"
                                                    icon={
                                                        isBookmarked ? (
                                                            <Tooltip
                                                                title="Remove the bookmark of the current slide"
                                                                placement="right">
                                                                <FaBookmark className="!text-2xl" />
                                                            </Tooltip>
                                                        ) : (
                                                            <Tooltip
                                                                title="Create a bookmark for the current slide"
                                                                placement="right">
                                                                <FaRegBookmark className="!text-2xl" />
                                                            </Tooltip>
                                                        )
                                                    }
                                                    onClick={this.handleStarButtonClick}
                                                />
                                            </div>
                                        )}
                                        {recentSelections.length > 0 && (
                                            <div
                                                id="selection-history"
                                                className="lite-version"
                                                role="region"
                                                aria-label="Recent selections">
                                                {recentSelections.map((selection, index) => {
                                                    const count = selection.nodeIds.length;
                                                    return (
                                                        <div
                                                            className="selection-history-row"
                                                            key={`${selection.source}-${selection.nodeIds.join(
                                                                '\u0000',
                                                            )}`}>
                                                            <span className="selection-history-stamp">
                                                                {index === 0 ? 'NOW' : 'LAST'}
                                                            </span>
                                                            <span
                                                                className={`selection-history-type is-${selection.source}`}>
                                                                {this.label(getSelectionHistoryLabel(selection.source))}
                                                            </span>
                                                            <span className="selection-history-count">
                                                                : {count}{' '}
                                                                {plainText(noun('node', count), this.state.terminology)}
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </Col>
                                    {!this.state.pathModeActive && slideName && (
                                        <TourFocusLegend
                                            terminology={this.state.terminology}
                                            entries={canvasPage?.scene.legend ?? []}
                                        />
                                    )}
                                    <Divider className="!m-0" />
                                    <Col span={24} className="slide-caption lite-version py-0.5">
                                        <div
                                            key={pageRevision}
                                            className="slide-caption-scroll flex flex-col overflow-y-auto text-2xl"
                                            role="region"
                                            aria-label="Slide caption"
                                            tabIndex={0}>
                                            <div className="my-auto shrink-0 font-bold whitespace-pre-line">
                                                {slideText}
                                            </div>
                                        </div>
                                    </Col>
                                    <Divider className="!m-0 lite-version" />
                                    <Col span={24} className="h-[14%] lite-version">
                                        <Space className="w-full py-2 px-4" direction="vertical">
                                            <div id="progress-bar" className="w-full !pr-4">
                                                <Progress
                                                    percent={slideProgressPercent}
                                                    showInfo={true}
                                                    format={() => `[${currentSlidePosition} / ${totalSlideNumber}]`}
                                                />
                                            </div>
                                            <div id="control-button-group" className="h-full w-full flex">
                                                <Space className="w-9/12 m-auto" direction="vertical" size="small">
                                                    <Space className="w-full flex justify-around" size="large">
                                                        <Button
                                                            size="small"
                                                            disabled={!canGoPreviousSection}
                                                            type="primary"
                                                            className="btn-section w-48 2xl:!h-8 !border-0 !bg-sky-300 hover:!bg-sky-200 disabled:!bg-[#f5f5f5] disabled:!border-[#d9d9d9] disabled:!border"
                                                            icon={
                                                                <FastBackwardFilled className="text-lg relative !-top-[2px]" />
                                                            }
                                                            onClick={this.handlePreviousSectionButtonClick}>
                                                            Previous section
                                                        </Button>
                                                        <Button
                                                            size="small"
                                                            disabled={!canGoPreviousSlide}
                                                            type="primary"
                                                            className="btn-slide w-48 2xl:!h-8"
                                                            icon={
                                                                <StepBackwardFilled className="text-lg relative !-top-[2px]" />
                                                            }
                                                            onClick={this.handlePreviousSlideButtonClick}>
                                                            Previous slide
                                                        </Button>
                                                        <Button
                                                            size="small"
                                                            disabled={!canGoNextSlide}
                                                            type="primary"
                                                            className="btn-slide w-48 2xl:!h-8"
                                                            icon={
                                                                <StepForwardFilled className="text-lg relative !-top-0.5" />
                                                            }
                                                            onClick={this.handleNextSlideButtonClick}>
                                                            Next slide
                                                        </Button>
                                                        <Button
                                                            size="small"
                                                            disabled={!canGoNextSection}
                                                            type="primary"
                                                            className="btn-section w-48 2xl:!h-8 !border-0 !bg-sky-300 hover:!bg-sky-200 disabled:!bg-[#f5f5f5] disabled:!border-[#d9d9d9] disabled:!border"
                                                            icon={
                                                                <FastForwardFilled className="text-lg relative !-top-0.5" />
                                                            }
                                                            onClick={this.handleNextSectionButtonClick}>
                                                            Next section
                                                        </Button>
                                                    </Space>
                                                    <Space className="w-full flex justify-around" size="large">
                                                        <Button
                                                            id="btn-slide-extension"
                                                            size="small"
                                                            disabled={!slideExtensible}
                                                            type="primary"
                                                            ghost={true}
                                                            className="w-72 2xl:!h-8"
                                                            icon={
                                                                <PlusCircleFilled className="text-base relative !-top-1" />
                                                            }
                                                            onClick={this.handleSlideExtensionButtonClick}>
                                                            {`More about [${textEllipse(currentSlideTitle, 20)}]`}
                                                        </Button>
                                                        <Button
                                                            id="btn-section-extension"
                                                            size="small"
                                                            disabled={!sectionExtensible}
                                                            type="primary"
                                                            ghost={true}
                                                            className="w-72 2xl:!h-8"
                                                            icon={
                                                                <DownCircleFilled className="text-base relative !-top-1" />
                                                            }
                                                            onClick={this.handleSectionExtensionButtonClick}>
                                                            {`More about [${textEllipse(currentSectionTitle, 20)}]`}
                                                        </Button>
                                                        <Button
                                                            id="btn-related-walkthrough"
                                                            size="small"
                                                            disabled={!walkthroughExtensible}
                                                            type="primary"
                                                            ghost={true}
                                                            className="w-48 2xl:!h-8"
                                                            icon={<BulbFilled className="text-base relative !-top-1" />}
                                                            onClick={this.showRelatedWalkthrough}>
                                                            Related tours
                                                        </Button>
                                                    </Space>
                                                </Space>
                                            </div>
                                        </Space>
                                    </Col>
                                </Row>
                            </Card>
                        </Content>
                    </Layout>
                    {this.renderStatsModal()}
                    <Modal
                        title="Select Dataset"
                        key="dataset-modal"
                        className="!pt-0"
                        centered={true}
                        open={this.state.datasetModalVisible}
                        onOk={this.handleDatasetModalConfirm}
                        onCancel={() => this.setDatasetModalVisible(false)}
                        footer={[
                            <Button
                                type="primary"
                                ghost={true}
                                key="confirm"
                                disabled={this.state.datasetStatus !== 'ready'}
                                onClick={this.handleDatasetModalConfirm}
                                icon={<CheckCircleOutlined className="relative !-top-[3px]" />}>
                                Confirm
                            </Button>,
                        ]}>
                        <Tabs className="!-mt-6" defaultActiveKey="example">
                            <TabPane tab="Example Dataset" key="example">
                                <Space direction="vertical" className="w-full">
                                    <Select<ExampleDataset>
                                        id="select-data"
                                        className="!w-3/6 !block"
                                        placeholder="Select a dataset"
                                        labelInValue
                                        value={this.state.selectedExampleDataset}
                                        loading={this.state.datasetStatus === 'loading'}
                                        onChange={this.loadExampleDataset}>
                                        <OptGroup key="network-geo" label="Network with geographic data">
                                            {datasetOptions('flowmap')}
                                        </OptGroup>
                                        <OptGroup key="network-only" label="Network only (Vistorian)">
                                            {datasetOptions('event-list')}
                                        </OptGroup>
                                    </Select>
                                    <Space className="w-full">
                                        <Text>{this.label('Node data file:')}</Text>
                                        <Text strong={true}>{this.state.nodeFileName}</Text>
                                    </Space>
                                    <Space className="w-full">
                                        <Text>{this.label('Link data file:')}</Text>
                                        <Text strong={true}>{this.state.linkFileName}</Text>
                                    </Space>
                                </Space>
                            </TabPane>
                        </Tabs>
                        <Divider className="!my-2" />
                        <Space direction="vertical" className="w-full">
                            <Space className="w-full">
                                <Text>{this.label('Total nodes:')}</Text>
                                <Text strong={true}>{this.state.totalNodeNumber}</Text>
                            </Space>
                            <Space className="w-full">
                                <Text>{this.label('Total links:')}</Text>
                                <Text strong={true}>{this.state.totalLinkNumber}</Text>
                            </Space>
                            <Text>{this.label('Link weight distribution:')}</Text>
                            <div className="h-24 w-full rounded-sm border-solid border border-gray-200">
                                <React.Suspense fallback={null}>
                                    {this.state.datasetModalVisible && linkVisData.length > 0 && (
                                        <Column
                                            data={linkVisData}
                                            xField="_lid"
                                            yField="weight"
                                            xAxis={{
                                                label: null,
                                            }}
                                            yAxis={{
                                                tickCount: 4,
                                                grid: null,
                                            }}
                                            tooltip={{
                                                showTitle: false,
                                            }}
                                            minColumnWidth={1}
                                            padding={'auto'}
                                            appendPadding={[4, 0, 0, 4]}
                                            color={'#1890ff'}
                                        />
                                    )}
                                </React.Suspense>
                            </div>
                        </Space>
                    </Modal>
                    {this.state.customizationModalVisible && (
                        <TerminologyModal
                            key={this.state.selectedExampleDataset?.value}
                            dataset={exampleDatasets.find(({ id }) => id === this.state.selectedExampleDataset?.value)}
                            nodeCount={this.state.totalNodeNumber}
                            firstName={this.state.nodeData[0]?.name}
                            terminology={this.state.terminology}
                            onConfirm={this.handleCustomizationModalConfirm}
                            onCancel={() => this.setCustomizationModalVisible(false)}
                            onBack={this.handleCustomizationModalBack}
                        />
                    )}
                </Layout>
                <Resizable
                    height={0}
                    resizeHandles={['w']}
                    width={this.state.editorWidth}
                    handle={
                        <span
                            className="react-resizable-handle drawer-handle"
                            onClick={(e) => {
                                e.stopPropagation();
                            }}
                        />
                    }
                    minConstraints={[400, 10]}
                    maxConstraints={[800, Infinity]}
                    onResize={this.onEditorResize}>
                    <PanelEditor
                        drawerWidth={this.state.editorWidth}
                        isVisible={this.state.editorVisible}
                        walkthroughData={currentWalkthroughData}
                        onWalkthroughEditorClose={this.handleWalkthroughEditorVisible}
                    />
                </Resizable>
            </Layout>
        );
    }
}

export default App;
