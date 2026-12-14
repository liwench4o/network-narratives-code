import { DownOutlined, ExportOutlined, FileOutlined, MinusSquareOutlined, PlusSquareOutlined } from '@ant-design/icons';
import { Button, Drawer, Select, Space, Tree, Typography } from 'antd';
import React from 'react';
import { TreeWidgetData, Walkthrough } from '../interfaces';
import slideList from '../../assets/walkthroughs/library.json';
import { getAllParentKeys, getWalkthroughTopics } from '../walkthrough-util';
import FileSaver from 'file-saver';

const { Option } = Select;
const { Text } = Typography;

const typedSlideList = slideList as unknown as Walkthrough;
const allTopics = getWalkthroughTopics(typedSlideList);

interface PanelEditorProps {
    drawerWidth: number;
    isVisible: boolean;
    walkthroughData: Walkthrough;
    onWalkthroughEditorClose(isVisible: boolean): void;
}

interface PanelEditorState {
    editorWalkthroughData: Walkthrough;
    editorTreeExpandedKeys: string[];
    editorTreeData: TreeWidgetData[];
    selectedSlideKey: string;
    selectedTopics: string[];
    selectedTopicSlideKey: string;
}

function convertToEditorTreeData(walkthroughData: Walkthrough): TreeWidgetData[] {
    const walkthroughTreeData = [];
    for (const section of walkthroughData['children']) {
        const sectionTitle = section['title'];
        const sectionKey = 'section:' + section.name;

        const sectionChildren = [];
        for (const slide of section['children']) {
            const slideKey = slide['name'];
            const slideChild = {
                title: (
                    <Text className="!font-semibold" ellipsis={true}>
                        <Space size={4}>
                            <FileOutlined className="!text-xs relative !-top-1" />
                            {slide['title']}
                        </Space>
                    </Text>
                ),
                key: slideKey,
            };
            sectionChildren.push(slideChild);
        }

        const sectionObject = {
            title: <Text>{sectionTitle}</Text>,
            key: sectionKey,
            selectable: false,
            children: sectionChildren,
        };
        walkthroughTreeData.push(sectionObject);
    }
    return walkthroughTreeData;
}

class PanelEditor extends React.PureComponent<PanelEditorProps, PanelEditorState> {
    constructor(props: PanelEditorProps) {
        super(props);
        this.handleEditorCloseButtonClick = this.handleEditorCloseButtonClick.bind(this);
        this.handleEditorExportButtonClick = this.handleEditorExportButtonClick.bind(this);
        this.handleEditorTreeSelect = this.handleEditorTreeSelect.bind(this);
        this.handleEditorTreeExpand = this.handleEditorTreeExpand.bind(this);
        this.handleEditorTopicSelectChange = this.handleEditorTopicSelectChange.bind(this);
        this.handleEditorSlideSelectChange = this.handleEditorSlideSelectChange.bind(this);
        this.handleSlideAddButtonClick = this.handleSlideAddButtonClick.bind(this);
        this.handleSlideRemoveButtonClick = this.handleSlideRemoveButtonClick.bind(this);
        this.onEditorTreeDrop = this.onEditorTreeDrop.bind(this);

        this.state = {
            editorWalkthroughData: Object(),
            editorTreeExpandedKeys: [],
            editorTreeData: [],
            selectedSlideKey: '',
            selectedTopics: [],
            selectedTopicSlideKey: '',
        };
    }

    componentDidUpdate(previousProps: PanelEditorProps) {
        if (previousProps.walkthroughData !== this.props.walkthroughData) {
            const walkthroughTreeData = convertToEditorTreeData(this.props.walkthroughData);
            const defaultExpandedKeys = getAllParentKeys(walkthroughTreeData);
            this.setState({
                // Edits and export metadata belong to the draft. The visible outline is shared by the app.
                editorWalkthroughData: {
                    ...this.props.walkthroughData,
                    children: this.props.walkthroughData.children.map((section) => ({
                        ...section,
                        children: [...section.children],
                    })),
                },
                editorTreeExpandedKeys: defaultExpandedKeys,
                editorTreeData: walkthroughTreeData,
            });
        }
    }

    handleEditorTreeSelect(selectedKeys: React.Key[]) {
        this.setState({ selectedSlideKey: selectedKeys[0] as string });
    }

    handleEditorTreeExpand(expandedKeys: React.Key[]) {
        this.setState({
            editorTreeExpandedKeys: expandedKeys as string[],
        });
    }

    handleEditorTopicSelectChange(value: string) {
        const topics = String(value).split(',');
        this.setState({ selectedTopics: topics });
    }

    handleEditorSlideSelectChange(value: string) {
        this.setState({ selectedTopicSlideKey: value });
    }

    handleEditorCloseButtonClick() {
        this.props.onWalkthroughEditorClose(false);
    }

    handleEditorExportButtonClick() {
        const exportData = this.state.editorWalkthroughData;
        exportData['name'] = 'custom';
        exportData['title'] = 'Edited Walkthrough';
        exportData['walkthroughType'] = 'custom';
        const blob = new Blob([JSON.stringify(exportData, null, 4)], {
            type: 'application/json',
        });
        FileSaver.saveAs(blob, 'edit-export.json');
    }

    handleSlideAddButtonClick() {
        const { selectedTopicSlideKey, selectedSlideKey, editorWalkthroughData } = this.state;
        const slideObject = typedSlideList.children[0].children.find((slide) => slide.name === selectedTopicSlideKey);

        if (slideObject && editorWalkthroughData['children'].length) {
            if (selectedSlideKey.length) {
                // Add after the selected slide
                for (const section of editorWalkthroughData['children']) {
                    const slides = section['children'];
                    if (!slides.includes(slideObject)) {
                        for (let i = 0; i < slides.length; ++i) {
                            if (slides[i]['name'] === selectedSlideKey) {
                                section['children'].splice(i + 1, 0, slideObject);
                                const updatedTreeData = convertToEditorTreeData(editorWalkthroughData);
                                this.setState({
                                    editorWalkthroughData: editorWalkthroughData,
                                    editorTreeData: updatedTreeData,
                                });
                                break;
                            }
                        }
                    }
                }
            } else {
                // Add to the last by default
                const sections = editorWalkthroughData['children'];
                const lastSection = editorWalkthroughData['children'][sections.length - 1];
                if (!lastSection['children'].includes(slideObject)) {
                    editorWalkthroughData['children'][sections.length - 1]['children'].push(slideObject);
                    const updatedTreeData = convertToEditorTreeData(editorWalkthroughData);
                    this.setState({ editorWalkthroughData: editorWalkthroughData, editorTreeData: updatedTreeData });
                }
            }
        }
    }

    handleSlideRemoveButtonClick() {
        const selectedKey = this.state.selectedSlideKey;
        const walkthroughData = this.state.editorWalkthroughData;
        for (const section of walkthroughData['children']) {
            section['children'] = section['children'].filter((slide) => slide['name'] !== selectedKey);
        }
        const editedTreeData = convertToEditorTreeData(walkthroughData);

        this.setState({ editorWalkthroughData: walkthroughData, editorTreeData: editedTreeData });
    }

    onEditorTreeDrop(info: any) {
        const dropKey = info.node.key;
        const dragKey = info.dragNode.key;
        const dropPos = info.node.pos.split('-');
        const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);

        const loop = (data: any, key: any, callback: any) => {
            for (let i = 0; i < data.length; i++) {
                if (data[i].key === key) {
                    return callback(data[i], i, data);
                }
                if (data[i].children) {
                    loop(data[i].children, key, callback);
                }
            }
        };
        const data = [...this.state.editorTreeData];

        // Find dragObject
        let dragObj: any;
        loop(data, dragKey, (item: any, index: any, arr: any[]) => {
            arr.splice(index, 1);
            dragObj = item;
        });

        const belowExpandedNode = info.node.props?.children?.length && info.node.props.expanded && dropPosition === 1;
        if (!info.dropToGap || belowExpandedNode) {
            loop(data, dropKey, (item: any) => {
                item.children = item.children || [];
                item.children.push(dragObj);
            });
        } else {
            let ar: any[] = [];
            let i = 0;
            loop(data, dropKey, (_item: any, index: any, arr: any) => {
                ar = arr;
                i = index;
            });
            if (dropPosition === -1) {
                ar.splice(i, 0, dragObj);
            } else {
                ar.splice(i + 1, 0, dragObj);
            }
        }

        this.setState({ editorTreeData: data });
    }

    render() {
        const { editorTreeData, selectedTopics, editorWalkthroughData } = this.state;

        const used = new Set((editorWalkthroughData.children ?? []).flatMap((section) => section.children));
        const filteredSlides = typedSlideList.children[0].children.filter(
            (slide) => !used.has(slide) && slide.topic.some((topic) => selectedTopics.includes(topic)),
        );

        return (
            <Drawer
                title="Tour Editor"
                width={this.props.drawerWidth}
                placement="right"
                onClose={this.handleEditorCloseButtonClick}
                visible={this.props.isVisible}
                extra={
                    <Button
                        type="primary"
                        ghost={true}
                        onClick={this.handleEditorExportButtonClick}
                        icon={<ExportOutlined className="relative !-top-0.5" />}>
                        Export
                    </Button>
                }>
                <Space direction="vertical" className="w-full border border-gray-200 overflow-y-auto p-4">
                    <Select
                        className="w-full"
                        mode="multiple"
                        allowClear={true}
                        placeholder="Please select topics"
                        onChange={this.handleEditorTopicSelectChange}>
                        {allTopics.map((topicItem) => {
                            return <Option key={topicItem}>{topicItem}</Option>;
                        })}
                    </Select>
                    <Select
                        className="w-full"
                        allowClear={true}
                        placeholder="Please select a slide"
                        onChange={this.handleEditorSlideSelectChange}>
                        {filteredSlides.map((slideItem) => {
                            return (
                                <Option key={slideItem['name']} value={slideItem['name']} title={slideItem['name']}>
                                    {slideItem['title']}
                                </Option>
                            );
                        })}
                    </Select>
                    <Space>
                        <Button
                            type="primary"
                            ghost={true}
                            onClick={this.handleSlideAddButtonClick}
                            icon={<PlusSquareOutlined className="relative !-top-0.5" />}>
                            Add
                        </Button>
                        <Button
                            type="primary"
                            ghost={true}
                            onClick={this.handleSlideRemoveButtonClick}
                            icon={<MinusSquareOutlined className="relative !-top-0.5" />}>
                            Remove
                        </Button>
                    </Space>

                    <Tree
                        showLine={{ showLeafIcon: false }}
                        switcherIcon={<DownOutlined className="relative !-top-0.5" />}
                        onExpand={this.handleEditorTreeExpand}
                        expandedKeys={this.state.editorTreeExpandedKeys}
                        draggable={true}
                        blockNode={true}
                        onDrop={this.onEditorTreeDrop}
                        treeData={editorTreeData}
                        onSelect={this.handleEditorTreeSelect}
                    />
                </Space>
            </Drawer>
        );
    }
}

export default PanelEditor;
