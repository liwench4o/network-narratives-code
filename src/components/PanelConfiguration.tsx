import { appUrl } from '../asset-url';
import '../css/PanelConfiguration.css';

import React from 'react';
import {
    Button,
    Card,
    Checkbox,
    Col,
    Divider,
    Input,
    message,
    Popconfirm,
    Popover,
    Radio,
    type RadioChangeEvent,
    Row,
    Space,
    Tabs,
    Tooltip,
    Tree,
    Typography,
    Upload,
} from 'antd';
import {
    DatabaseOutlined,
    DownOutlined,
    EditOutlined,
    ExportOutlined,
    FileAddOutlined,
    FileOutlined,
    FileTwoTone,
    FilterOutlined,
    ImportOutlined,
    PlusCircleOutlined,
    RollbackOutlined,
    UnorderedListOutlined,
} from '@ant-design/icons';
import { CheckboxValueType } from 'antd/lib/checkbox/Group';
import walkthroughListData from '../../assets/walkthroughs/walkthrough-list.json';
import {
    canonicalSlideTopics,
    type Slide,
    type Terminology,
    type TreeWidgetData,
    type Walkthrough,
    type WalkthroughListItem,
} from '../interfaces';
import FileSaver from 'file-saver';
import { addedFrom, bookmarkOf } from '../tour/bookmarks';
import { formatSlideTitle, formatTitle } from '../tour/terminology';
import { getAllParentKeys, getFilteredWalkthroughDataByTopic, getWalkthroughTopics } from '../walkthrough-util';
import { FaRegBookmark } from 'react-icons/fa';
import { inferTourSelectionRequirement, isMapOnlyTour, type TourAvailability } from '../tour-availability';
const { TabPane } = Tabs;
const { Link, Text } = Typography;

const walkthroughList = walkthroughListData as unknown as WalkthroughListItem[];
const topicLabels = new Set<string>(canonicalSlideTopics);

export interface PanelConfigurationProps {
    terminology?: Terminology;
    datasetId?: string;
    datasetTitle: string;
    datasetType: string;
    walkthroughData: Walkthrough;
    visibleWalkthrough?: Walkthrough;
    bookmarkWalkthroughData: Walkthrough;
    customWalkthroughData: Walkthrough;
    selectedTopics: string[];
    expandableSlides?: ReadonlySet<string>;
    selectedSlide: string;
    visitedSlides: string[];
    selectedWalkthrough: string;
    pathModeActive?: boolean;
    tourAvailability?: Record<string, TourAvailability>;
    onDatasetButtonClick(): void;
    onWalkthroughEditButtonClick(isVisible: boolean): void;
    onWalkthroughDataChange(walkthroughData: Walkthrough, onImported?: () => void): void;
    onSectionIndexChange(sectionIndex: number): void;
    onSlideIndexChange(slideIndex: number): void;
    onExtensionIndexChange(extensionIndex: number): void;
    onSelectedWalkthroughChange(selectedKey: string): boolean | void;
    onSelectedSlideChange(selectedSlide: string): void;
    onBookmarkSelect?(key: string): void;
    activeBookmarkKey?: string;
    onVisitedSlidesChange(slides: string[]): void;
    onTopicChange(checkedTopics: CheckboxValueType[]): void;
}

interface PanelConfigurationState {
    allWalkthroughTopics: string[];
    tabKey: string;
    walkthroughTreeExpandedKeys: string[];
    bookmarkTreeExpandedKeys?: React.Key[];
    autoExpandParent: boolean;
    exportFileName: string;
}

function readCustomTour(text: string): Walkthrough {
    const source: Walkthrough = JSON.parse(text);
    const strings = (values: unknown) => Array.isArray(values) && values.every((v) => typeof v === 'string');
    const validSectionRules = (rules: Walkthrough['children'][number]['moreAbout']) =>
        rules === undefined ||
        (rules &&
            typeof rules === 'object' &&
            [rules.sources, rules.allow, rules.exclude].every((value) => value === undefined || strings(value)) &&
            (rules.groups === undefined || (Array.isArray(rules.groups) && rules.groups.every(strings))));
    const validSlides = (pages: Walkthrough['children'][number]['children']): boolean =>
        Array.isArray(pages) &&
        pages.every(
            (page) =>
                typeof page?.name === 'string' &&
                typeof page.title === 'string' &&
                strings(page.topic) &&
                (page.requires === undefined || strings(page.requires)) &&
                (page.moreAbout === undefined || strings(page.moreAbout)) &&
                (page.children === undefined || validSlides(page.children)),
        );
    if (
        typeof source?.title !== 'string' ||
        !Array.isArray(source.children) ||
        !source.children.every(
            (section) =>
                typeof section?.name === 'string' &&
                typeof section.title === 'string' &&
                validSectionRules(section.moreAbout) &&
                validSlides(section.children),
        )
    ) {
        throw new Error('Invalid tour structure');
    }
    return { ...source, name: 'custom', walkthroughType: source.walkthroughType || 'custom' };
}

function convertToTreeData(
    walkthroughJson: Walkthrough,
    visitedKeys: string[],
    expandableSlides?: ReadonlySet<string>,
    terminology?: Terminology,
): TreeWidgetData[] {
    const custom = walkthroughJson.name === 'custom';
    const slideTitle = (slide: Slide) => formatSlideTitle(slide, terminology, custom && !addedFrom(slide));
    const walkthroughTreeData = [];
    for (const section of walkthroughJson['children']) {
        const sectionTitle = formatTitle(section.title, terminology, custom);
        const sectionKey = 'section:' + section.name;

        const sectionChildren = [];
        for (const slide of section['children']) {
            const extensible =
                expandableSlides?.has(slide.name) ?? (slide.moreAbout ? slide.moreAbout.length > 0 : slide.extensible);
            const slideKey = slide['name'];
            const visited = visitedKeys.includes(slideKey);

            if (slide['children']) {
                const slideChildren = [];
                for (const extensionSlide of slide['children']) {
                    const extensionKey = extensionSlide['name'];
                    const extensionVisited = visitedKeys.includes(extensionKey);
                    const extensionObject = {
                        title: (
                            <Space size="small">
                                <Text
                                    className={extensionVisited ? '!text-gray-400 !font-semibold' : '!font-semibold'}
                                    ellipsis={true}>
                                    <Space size={4}>
                                        <FileAddOutlined className="!text-xs relative !-top-1" />
                                        {slideTitle(extensionSlide)}
                                    </Space>
                                </Text>
                            </Space>
                        ),
                        key: extensionKey,
                    };
                    slideChildren.push(extensionObject);
                }

                const slideObject = {
                    title: (
                        <Space size="small">
                            <Text
                                className={visited ? '!text-gray-400 !font-semibold' : '!font-semibold'}
                                ellipsis={true}>
                                <Space size={4}>
                                    <FileOutlined className="!text-xs relative !-top-1" />
                                    {slideTitle(slide)}
                                </Space>
                            </Text>
                            {extensible ? <PlusCircleOutlined className="!text-gray-400 relative !-top-0.5" /> : null}
                        </Space>
                    ),
                    key: slideKey,
                    children: slideChildren,
                };
                sectionChildren.push(slideObject);
            } else {
                const slideObject = {
                    title: (
                        <Space size="small">
                            <Text
                                className={visited ? '!text-gray-400 !font-semibold' : '!font-semibold'}
                                ellipsis={true}>
                                <Space size={4}>
                                    <FileOutlined className="!text-xs relative !-top-1" />
                                    {slideTitle(slide)}
                                </Space>
                            </Text>
                            {extensible ? <PlusCircleOutlined className="!text-gray-400 relative !-top-0.5" /> : null}
                        </Space>
                    ),
                    key: slideKey,
                };
                sectionChildren.push(slideObject);
            }
        }

        const sectionObject = {
            title: (
                <Space size="small">
                    <Text>{sectionTitle}</Text>
                    <Text>{`(${section['children'].length})`}</Text>
                </Space>
            ),
            key: sectionKey,
            selectable: false,
            children: sectionChildren,
        };
        walkthroughTreeData.push(sectionObject);
    }
    return walkthroughTreeData;
}

function convertToBookmarkTreeData(walkthroughJson: Walkthrough, terminology?: Terminology): TreeWidgetData[] {
    const bookmarkTreeData = [];
    for (const section of walkthroughJson['children']) {
        const sectionTitle = section['title'];
        const sectionKey = 'section:' + section.name;

        const sectionChildren = [];
        for (const slide of section['children']) {
            const saved = bookmarkOf(slide);
            const custom = !saved || saved.tour === 'custom';
            const slideChild = {
                title: (
                    <Text className="!font-semibold">
                        {formatSlideTitle(slide, terminology, custom && !addedFrom(slide))}
                        {saved && <small> · {formatTitle(saved.title, terminology, custom)}</small>}
                    </Text>
                ),
                key: saved?.key ?? slide.name,
            };
            sectionChildren.push(slideChild);
        }

        const sectionObject = {
            title: (
                <Space size="small">
                    <Text>{sectionTitle}</Text>
                    <Text>{`(${section['children'].length})`}</Text>
                </Space>
            ),
            key: sectionKey,
            selectable: false,
            children: sectionChildren,
        };
        bookmarkTreeData.push(sectionObject);
    }
    return bookmarkTreeData;
}

class PanelConfiguration extends React.PureComponent<PanelConfigurationProps, PanelConfigurationState> {
    constructor(props: PanelConfigurationProps) {
        super(props);
        this.outlineTreeTabCallback = this.outlineTreeTabCallback.bind(this);
        this.handleReturnButtonClick = this.handleReturnButtonClick.bind(this);
        this.handleTopicCheckboxChange = this.handleTopicCheckboxChange.bind(this);
        this.handleWalkthroughImport = this.handleWalkthroughImport.bind(this);
        this.handleExportConfirm = this.handleExportConfirm.bind(this);
        this.handleExportInputChange = this.handleExportInputChange.bind(this);
        this.handleWalkthroughChange = this.handleWalkthroughChange.bind(this);
        this.handleTreeSlideSelect = this.handleTreeSlideSelect.bind(this);
        this.handleTreeExpand = this.handleTreeExpand.bind(this);
        this.handleEditButtonClick = this.handleEditButtonClick.bind(this);
        this.state = {
            allWalkthroughTopics: [],
            tabKey: 'default',
            walkthroughTreeExpandedKeys: [],
            autoExpandParent: true,
            exportFileName: 'custom-export',
        };
    }

    componentDidUpdate(previousProps: PanelConfigurationProps) {
        // A file selected for the previous dataset must not open a tour on the new one.
        if (previousProps.datasetId !== this.props.datasetId) this.importRevision++;
        if (previousProps.walkthroughData !== this.props.walkthroughData) {
            const walkthroughTreeData = convertToTreeData(this.props.walkthroughData, []);
            const defaultExpandedKeys = getAllParentKeys(walkthroughTreeData);
            const topics = getWalkthroughTopics(this.props.walkthroughData);
            this.setState({ allWalkthroughTopics: topics, walkthroughTreeExpandedKeys: defaultExpandedKeys });
        }
        if (
            this.state.bookmarkTreeExpandedKeys &&
            (this.props.bookmarkWalkthroughData.children[0]?.children.length ?? 0) >
                (previousProps.bookmarkWalkthroughData.children[0]?.children.length ?? 0)
        ) {
            this.setState({ bookmarkTreeExpandedKeys: undefined });
        }
    }

    outlineTreeTabCallback(key: string) {
        this.setState({
            tabKey: key,
            bookmarkTreeExpandedKeys: undefined,
            exportFileName: key === 'bookmark' ? 'bookmarked' : 'customized',
        });
    }

    handleReturnButtonClick() {
        window.location.reload();
    }

    handleTopicCheckboxChange(checkedValues: CheckboxValueType[]) {
        this.props.onTopicChange(checkedValues as string[]);
    }

    private importRevision = 0;

    async handleWalkthroughImport(file: Blob): Promise<false> {
        const revision = ++this.importRevision;
        try {
            const source = readCustomTour(await file.text());
            if (revision !== this.importRevision) return false;
            this.props.onWalkthroughDataChange(source, () => {
                if (revision === this.importRevision) this.selectWalkthrough('custom');
            });
        } catch {
            if (revision === this.importRevision)
                message.error('Unable to read this tour. Choose a valid tour JSON file.');
        }
        return false;
    }

    handleExportConfirm() {
        const currentTab = this.state.tabKey;
        const outputWalkthrough = {
            ...(currentTab === 'bookmark' ? this.props.bookmarkWalkthroughData : this.visibleOutline()),
            abstract: currentTab === 'bookmark' ? 'A list of bookmarked slides.' : 'Customized tour.',
        };
        const outputFileName = this.state.exportFileName;
        if (currentTab !== 'bookmark') {
            outputWalkthrough.selectionRequirement = inferTourSelectionRequirement({
                type: outputWalkthrough.walkthroughType,
                selectionRequirement: outputWalkthrough.selectionRequirement,
            });
        }
        outputWalkthrough['name'] = 'custom';
        outputWalkthrough['title'] = 'Custom Walkthrough';
        outputWalkthrough['walkthroughType'] = 'custom';

        const blob = new Blob([JSON.stringify(outputWalkthrough, null, 4)], {
            type: 'application/json',
        });
        FileSaver.saveAs(blob, `${outputFileName}.json`);
    }

    handleExportInputChange(event: React.ChangeEvent<HTMLInputElement>) {
        this.setState({ exportFileName: event.target.value });
    }

    handleWalkthroughChange(e: RadioChangeEvent) {
        this.selectWalkthrough(e.target.value);
    }

    private selectWalkthrough(walkthroughName: string) {
        const changed = this.props.onSelectedWalkthroughChange(walkthroughName);
        if (changed === false) return;

        this.props.onVisitedSlidesChange([]);
        this.props.onSectionIndexChange(-1);
        this.props.onSlideIndexChange(-1);
        this.props.onExtensionIndexChange(-1);
    }

    handleTreeSlideSelect(selectedSlides: React.Key[]) {
        const selectedSlide = selectedSlides[selectedSlides.length - 1];
        if (selectedSlide === undefined) return;
        this.props.onSelectedSlideChange(String(selectedSlide));
    }

    handleTreeExpand(expandedKeys: React.Key[]) {
        this.setState({
            walkthroughTreeExpandedKeys: expandedKeys as string[],
        });
    }

    handleEditButtonClick() {
        this.props.onWalkthroughEditButtonClick(true);
    }

    private getTourTooltip(name: string, abstract: string): string {
        const availability = this.props.tourAvailability?.[name];
        return availability?.enabled === false
            ? availability.message
            : formatTitle(abstract, this.props.terminology, name === 'custom');
    }

    private isTourDisabled(item: Pick<WalkthroughListItem, 'name' | 'type' | 'selectionRequirement'>) {
        const availability = this.props.tourAvailability?.[item.name];
        return (
            availability?.enabled === false &&
            (item.name !== this.props.selectedWalkthrough ||
                availability.reason === 'path-invalid' ||
                (availability.reason === 'unsupported-dataset' && (item.name === 'custom' || isMapOnlyTour(item))))
        );
    }

    private visibleOutline() {
        const { visibleWalkthrough, walkthroughData, selectedTopics } = this.props;
        return visibleWalkthrough ?? getFilteredWalkthroughDataByTopic(walkthroughData, selectedTopics);
    }

    render() {
        const { terminology } = this.props;
        const customWalkthroughData = this.props.customWalkthroughData;
        const isWalkthroughImported = Boolean(customWalkthroughData?.name);
        const currentWalkthroughData = this.visibleOutline();
        const currentSlide = this.props.selectedSlide;
        const visitedKeys = this.props.visitedSlides;
        const walkthroughTreeData = convertToTreeData(
            currentWalkthroughData,
            visitedKeys,
            this.props.expandableSlides,
            terminology,
        );
        const bookmarkTreeData = convertToBookmarkTreeData(this.props.bookmarkWalkthroughData, terminology);
        const bookmarkExpandedKeys = this.state.bookmarkTreeExpandedKeys ?? getAllParentKeys(bookmarkTreeData);
        const showBookmarks = this.state.tabKey === 'bookmark';
        const exportButton = (
            <Popconfirm
                placement="right"
                title={
                    <Space direction="vertical">
                        <Text>File name:</Text>
                        <Input
                            size="small"
                            addonAfter=".json"
                            value={this.state.exportFileName}
                            onChange={this.handleExportInputChange}
                        />
                    </Space>
                }
                onConfirm={this.handleExportConfirm}
                okText="Confirm"
                cancelText="Cancel"
                icon={<FileTwoTone />}>
                <Button
                    type="primary"
                    ghost={true}
                    id="btn-export"
                    className={showBookmarks ? '!absolute top-0 right-0 z-10' : undefined}
                    size="small"
                    icon={<ExportOutlined className="relative !-top-0.5" />}>
                    Export
                </Button>
            </Popconfirm>
        );

        return (
            <Card id="configuration" className="h-full" size="small" title="Configuration">
                <Row className="h-full">
                    <Col span={24} className="h-24 p-4">
                        <Row id="panel-dataset" gutter={[0, 16]}>
                            <Col span={24}>
                                <Button
                                    id="btn-dataset"
                                    type="primary"
                                    ghost={true}
                                    onClick={this.props.onDatasetButtonClick}
                                    icon={<DatabaseOutlined className="text-xs relative !-top-1" />}>
                                    Select example dataset
                                </Button>
                                <Button
                                    className="float-right"
                                    size="small"
                                    id="btn-return"
                                    type="primary"
                                    ghost={true}
                                    onClick={this.handleReturnButtonClick}
                                    icon={<RollbackOutlined className="relative !-top-1" />}>
                                    Return
                                </Button>
                            </Col>
                            <Col span={24}>
                                <Space>
                                    <Text>Selected dataset:</Text>
                                    <Text>[{this.props.datasetType}]</Text>
                                    <Text strong={true}>{this.props.datasetTitle}</Text>
                                </Space>
                            </Col>
                        </Row>
                    </Col>
                    <Divider className="!m-0" />
                    <Col span={24} className="h-48 p-4 lite-version">
                        <Row id="walkthrough-select">
                            <Col span={24}>
                                <Text className="text-base font-bold">
                                    {'Select a '}
                                    <Link href={appUrl('tours/')} underline={true} target="_blank">
                                        Tour
                                    </Link>
                                    :
                                </Text>
                                <Space className="float-right">
                                    <Popover
                                        placement="right"
                                        title="Topics"
                                        trigger="click"
                                        content={
                                            <Checkbox.Group
                                                className="w-80"
                                                value={this.props.selectedTopics}
                                                onChange={this.handleTopicCheckboxChange}>
                                                <Row gutter={[8, 8]}>
                                                    {this.state.allWalkthroughTopics.map((item, optionIndex) => {
                                                        return (
                                                            <Col span={12} key={`col-checkbox-${optionIndex}`}>
                                                                <Checkbox
                                                                    key={`${currentWalkthroughData.name}-${item}`}
                                                                    value={item}>
                                                                    {formatTitle(
                                                                        item,
                                                                        terminology,
                                                                        !topicLabels.has(item),
                                                                    )}
                                                                </Checkbox>
                                                            </Col>
                                                        );
                                                    })}
                                                </Row>
                                            </Checkbox.Group>
                                        }>
                                        <Button
                                            id="btn-config"
                                            type="primary"
                                            ghost={true}
                                            size="small"
                                            icon={<FilterOutlined className="relative !-top-0.5" />}>
                                            Filter
                                        </Button>
                                    </Popover>
                                    <Upload
                                        name="walkthroughFile"
                                        showUploadList={false}
                                        accept=".json,application/json"
                                        beforeUpload={this.handleWalkthroughImport}>
                                        <Button
                                            id="btn-import"
                                            type="primary"
                                            ghost
                                            size="small"
                                            icon={<ImportOutlined className="relative !-top-0.5" />}>
                                            Import
                                        </Button>
                                    </Upload>
                                </Space>
                            </Col>
                            <Col span={24} className="mt-4">
                                <Radio.Group
                                    className="w-full overflow-y-auto h-[120px]"
                                    size="small"
                                    value={this.props.selectedWalkthrough}
                                    buttonStyle="solid"
                                    onChange={this.handleWalkthroughChange}>
                                    <Space className="w-full" direction="vertical" size={1}>
                                        <Radio.Button
                                            key="walkthrough-none"
                                            className="!border-white w-full"
                                            value="none">
                                            <span>None</span>
                                        </Radio.Button>
                                        {isWalkthroughImported && (
                                            <Radio.Button
                                                key="walkthrough-custom"
                                                className="!border-white w-full"
                                                value={customWalkthroughData['name']}
                                                disabled={this.isTourDisabled({
                                                    name: customWalkthroughData.name,
                                                    type: customWalkthroughData.walkthroughType,
                                                    selectionRequirement: customWalkthroughData.selectionRequirement,
                                                })}>
                                                <Tooltip
                                                    key={'tooltip-walkthrough-custom'}
                                                    placement="right"
                                                    title={this.getTourTooltip(
                                                        customWalkthroughData.name,
                                                        customWalkthroughData.abstract,
                                                    )}>
                                                    <Space>
                                                        <Text>[{customWalkthroughData['walkthroughType']}]</Text>
                                                        <Text>{customWalkthroughData['title']}</Text>
                                                    </Space>
                                                </Tooltip>
                                            </Radio.Button>
                                        )}
                                        {walkthroughList.map((item: WalkthroughListItem, walkthroughIndex: number) => {
                                            const disabled = this.isTourDisabled(item);
                                            return (
                                                <Radio.Button
                                                    key={`walkthrough-${walkthroughIndex}`}
                                                    className="!border-white w-full"
                                                    value={item['name']}
                                                    onClick={
                                                        !disabled &&
                                                        item.name === 'follow-a-path' &&
                                                        this.props.selectedWalkthrough === item.name &&
                                                        this.props.pathModeActive
                                                            ? () => this.selectWalkthrough(item.name)
                                                            : undefined
                                                    }
                                                    disabled={disabled}>
                                                    <Tooltip
                                                        key={`tooltip-walkthrough-${walkthroughIndex}`}
                                                        placement="right"
                                                        title={this.getTourTooltip(item.name, item.abstract)}>
                                                        <Space>
                                                            <Text>[{formatTitle(item.type, terminology)}]</Text>
                                                            <Text>{formatTitle(item.title, terminology)}</Text>
                                                        </Space>
                                                    </Tooltip>
                                                </Radio.Button>
                                            );
                                        })}
                                    </Space>
                                </Radio.Group>
                            </Col>
                        </Row>
                    </Col>
                    <Divider className="!m-0 lite-version" />
                    <Col span={24} className="h-full p-4 lite-version">
                        <Space direction="vertical">
                            <Text className="block">
                                Follow the tour, using the navigation panel on the right or the overviews below:
                            </Text>
                            <Tabs
                                className="h-full outline-tree-tabs"
                                id="outlines"
                                activeKey={this.state.tabKey}
                                onChange={this.outlineTreeTabCallback}
                                type="card"
                                size="small"
                                tabBarExtraContent={showBookmarks ? null : exportButton}>
                                <TabPane
                                    className="walkthrough-outline"
                                    tab={
                                        <Space size={4}>
                                            <UnorderedListOutlined className="!text-xs !mr-0 relative !-top-1" />
                                            Outline
                                        </Space>
                                    }
                                    key="default"
                                    forceRender={true}>
                                    <div
                                        id="walkthrough-svg"
                                        className="overflow-auto h-[calc(100vh-6rem-12rem-258px)]">
                                        <Tree
                                            showLine={{ showLeafIcon: false }}
                                            switcherIcon={<DownOutlined className="relative !-top-0.5" />}
                                            onExpand={this.handleTreeExpand}
                                            expandedKeys={this.state.walkthroughTreeExpandedKeys}
                                            selectedKeys={currentSlide !== 'none' ? [currentSlide] : []}
                                            treeData={walkthroughTreeData}
                                            onSelect={this.handleTreeSlideSelect}
                                        />
                                    </div>
                                </TabPane>
                                <TabPane
                                    className="walkthrough-outline"
                                    tab={
                                        <Space size={4}>
                                            <FaRegBookmark />
                                            Bookmarks
                                        </Space>
                                    }
                                    key="bookmark"
                                    forceRender={true}>
                                    <div
                                        id="bookmark-svg"
                                        className="relative overflow-auto h-[calc(100vh-96px-192px-258px)]">
                                        {showBookmarks && exportButton}
                                        <Tree
                                            showLine={{ showLeafIcon: false }}
                                            switcherIcon={<DownOutlined className="relative !-top-0.5" />}
                                            expandedKeys={bookmarkExpandedKeys}
                                            onExpand={(keys) => this.setState({ bookmarkTreeExpandedKeys: keys })}
                                            selectedKeys={
                                                this.props.activeBookmarkKey ? [this.props.activeBookmarkKey] : []
                                            }
                                            treeData={bookmarkTreeData}
                                            onSelect={(keys) => {
                                                const key = keys[keys.length - 1];
                                                if (key !== undefined)
                                                    (this.props.onBookmarkSelect ?? this.props.onSelectedSlideChange)(
                                                        String(key),
                                                    );
                                            }}
                                        />
                                    </div>
                                </TabPane>
                            </Tabs>
                            <Button
                                type="primary"
                                ghost={true}
                                id="btn-walkthrough-edit"
                                className="mt-2"
                                disabled={this.props.selectedWalkthrough === 'none'}
                                onClick={this.handleEditButtonClick}
                                icon={<EditOutlined className="relative !-top-0.5" />}>
                                Edit the tour
                            </Button>
                        </Space>
                    </Col>
                </Row>
            </Card>
        );
    }
}

export default PanelConfiguration;
