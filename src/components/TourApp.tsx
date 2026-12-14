import { assetUrl, appUrl } from '../asset-url';
import '../css/TourApp.css';

import { Button, Col, Image, Layout, Row, Space, Typography } from 'antd';
import React from 'react';
import { BiNetworkChart } from 'react-icons/bi';
import { RollbackOutlined } from '@ant-design/icons';

const MonacoEditor = React.lazy(() => import('react-monaco-editor'));

const { Link, Paragraph, Text, Title } = Typography;
const { Header, Content } = Layout;

const exampleSpec = {
    id: 'network-overview',
    title: 'Network Overview',
    scope: 'overall',
    sections: [
        {
            id: 'section-general-info',
            title: 'General Information',
            slides: [
                {
                    id: 'node-number',
                    title: 'Number of nodes',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['nodes', 'statistics'],
                },
                {
                    id: 'link-number',
                    title: 'Number of links',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['links', 'statistics', 'connectivity'],
                },
                {
                    id: 'network-density',
                    title: 'Network density',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['density', 'statistics', 'connectivity'],
                },
            ],
        },
        {
            id: 'section-link-weight-info',
            title: 'Link Information',
            slides: [
                {
                    id: 'total-link-weight',
                    title: 'Total link weight',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'weighted',
                    topic: ['weight', 'links', 'statistics'],
                },
            ],
        },
        {
            id: 'section-node-centrality-info',
            title: 'Node Centrality',
            slides: [
                {
                    id: 'top-connected-nodes',
                    title: 'Top connected nodes (highest degree)',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['connectivity', 'nodes', 'outliers'],
                },
                {
                    id: 'most-connected-node',
                    title: 'Most connected node',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['outliers', 'nodes', 'connectivity'],
                },
                {
                    id: 'least-connected-nodes',
                    title: 'Least connected nodes (lowest degree)',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['connectivity', 'nodes', 'outliers'],
                },
            ],
        },
        {
            id: 'section-cluster-info',
            title: 'Clusters',
            slides: [
                {
                    id: 'node-cluster',
                    title: 'Node clusters',
                    scope: 'overall',
                    linkType: 'both',
                    weightType: 'both',
                    topic: ['connectivity', 'overview'],
                },
            ],
        },
    ],
};

const editorOptions = {
    readOnly: false,
    minimap: { enabled: false },
    automaticLayout: true,
};

class TourApp extends React.Component<Record<string, never>, { editorVisible: boolean; spec: string }> {
    state = { editorVisible: false, spec: JSON.stringify(exampleSpec, null, 2) };

    render() {
        const { spec, editorVisible } = this.state;

        return (
            <Layout>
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
                                    icon={<RollbackOutlined className="relative !-top-1" />}
                                    href={appUrl('')}>
                                    Back
                                </Button>
                            </Space>
                        </Col>
                    </Row>
                </Header>
                <Content className="container mx-auto">
                    <Space className="w-full" direction="vertical" size={0}>
                        <Title level={2}>Tours in Network Narratives</Title>
                        <Paragraph>
                            <ul>
                                <li>
                                    <Link href="#network-overview">Network Overview</Link>
                                </li>
                                <li>
                                    <Link href="#subgraph-overview">Subgraph Overview</Link>
                                </li>
                                <li>
                                    <Link href="#community-exploration">Community Exploration</Link>
                                </li>
                                <li>
                                    <Link href="#centrality-exploration">Centrality Exploration</Link>
                                </li>
                                <li>
                                    <Link href="#subgraph-comparison">Subgraph Comparison</Link>
                                </li>
                                <li>
                                    <Link href="#compare-two-nodes">Compare Two Nodes</Link>
                                </li>
                                <li>
                                    <Link href="#ego-network-exploration">Ego-Network Exploration</Link>
                                </li>
                                <li>
                                    <Link href="#possible-paths">Possible Paths</Link>
                                </li>
                                <li>
                                    <Link href="#follow-a-path">Follow a Path</Link>
                                </li>
                                <li>
                                    <Link href="#temporal-network-exploration">Temporal Network Exploration</Link>
                                </li>
                            </ul>
                        </Paragraph>
                        <Paragraph>
                            {`The ten tours below are implemented in Network Narratives. You can select them from the side
                        menu. Some tours require a node, two nodes, two subgraphs, or an ordered path before the tour
                        can start.`}
                        </Paragraph>
                    </Space>
                    <Space className="w-full mb-4" id="network-overview" direction="vertical" size={4}>
                        <Title level={3}>Network Overview</Title>
                        <Paragraph>
                            {`Network Overview describes an entire network. It starts with four introductory slides, covering
                        the geographic extent (skipped for non-geographic networks), the number of nodes and links, and
                        the density. The second section focuses on links: it shows the total and average link weight as
                        well as the strongest and weakest links in the network. A third section provides details about
                        node centralities and the overall community structure (number of clusters).`}
                        </Paragraph>
                        <Image
                            preview={false}
                            loading="lazy"
                            width={750}
                            src={assetUrl('assets/images/tour-network-overview.png')}></Image>
                    </Space>
                    <Space className="w-full mb-4" id="subgraph-overview" direction="vertical" size={4}>
                        <Title level={3}>Subgraph Overview</Title>
                        <Paragraph>
                            {`Subgraph Overview is similar to Network Overview but focuses on a specific subgraph. It shows
                        the subgraph's size and the percentage of the network's nodes it comprises, important nodes,
                        density, and important links to the rest of the network. After selecting the templates, a user
                        is asked to select a subgraph using a lasso selection tool.`}
                        </Paragraph>
                        <Image
                            preview={false}
                            loading="lazy"
                            width={750}
                            src={assetUrl('assets/images/tour-subgraph-overview.png')}></Image>
                    </Space>
                    <Space className="w-full mb-4" id="community-exploration" direction="vertical" size={4}>
                        <Title level={3}>Community Exploration</Title>
                        <Paragraph>
                            {`This data tour explores and compares clusters in the network. It shows their sizes, connections,
                        and important nodes. For example, the Most connected cluster displays the cluster that has the
                        most connections with the others. For community detection, we use the algorithm by Newman [49].
                        More advanced multiple community detection algorithms can easily be included and used for
                        comparison (e.g., k-means with different values for k) and shown on different slides (e.g., one
                        slide per value of k).`}
                        </Paragraph>
                        <Image
                            preview={false}
                            loading="lazy"
                            width={750}
                            src={assetUrl('assets/images/tour-community-exploration.png')}></Image>
                    </Space>
                    <Space className="w-full mb-4" id="centrality-exploration" direction="vertical" size={4}>
                        <Title level={3}>Centrality Exploration</Title>
                        <Paragraph>
                            {`This data tour explores nodes based on different centrality measures (e.g., degree or
                        betweenness). For example, we compute the node with the highest centrality for both betweenness
                        and closeness. Possible extensions include comparing several centrality measures.`}
                        </Paragraph>
                        <Image
                            loading="lazy"
                            width={750}
                            src={assetUrl('assets/images/tour-centrality-exploration.png')}></Image>
                    </Space>
                    <Space className="w-full mb-4" id="subgraph-comparison" direction="vertical" size={4}>
                        <Title level={3}>Subgraph Comparison</Title>
                        <Paragraph>{`Select two non-overlapping groups. Compare their sizes and internal links side by side, then see which nodes and links stand out. The last section shows how the groups connect. For multiple weighted links, use More about on the link count to see their total weight.`}</Paragraph>
                    </Space>
                    <Space className="w-full mb-4" id="compare-two-nodes" direction="vertical" size={4}>
                        <Title level={3}>Compare Two Nodes</Title>
                        <Paragraph>{`Select two nodes to check how they connect, compare degree and rank, and see their shared neighbors. In a directed network the selection order matters. More about can reveal the lightest step on a route or the number of equally short paths.`}</Paragraph>
                    </Space>
                    <Space className="w-full mb-4" id="ego-network-exploration" direction="vertical" size={4}>
                        <Title level={3}>Ego-Network Exploration</Title>
                        <Paragraph>
                            {`This data tour explores the network around a selected node and its neighbors. The tour starts
                        with the selected node and its position within the entire network. The template then explores
                        the node's direct neighborhood (nodes, links, strong connections), then their mutual
                        connections, and finally, its neighbors' neighbors.`}
                        </Paragraph>
                        <Image
                            preview={false}
                            loading="lazy"
                            width={750}
                            src={assetUrl('assets/images/tour-ego-network-exploration.png')}></Image>
                    </Space>
                    <Space className="w-full mb-4" id="possible-paths" direction="vertical" size={4}>
                        <Title level={3}>Possible Paths</Title>
                        <Paragraph>{`Select two nodes to explore routes with the fewest hops. Use More about in the first section to compare their neighborhoods, or on the first alternative to see up to two more routes. The shortest-path count includes all equally short routes.`}</Paragraph>
                    </Space>
                    <Space className="w-full mb-4" id="follow-a-path" direction="vertical" size={4}>
                        <Title level={3}>Follow a Path</Title>
                        <Paragraph>{`Select connected nodes in order. Start with the whole path, then visit each stop to see its degree, outside neighbors and the link to the next stop. When weights vary along the path, use More about on the average to compare its strongest and weakest links.`}</Paragraph>
                    </Space>
                    <Space className="w-full mb-4" id="temporal-network-exploration" direction="vertical" size={4}>
                        <Title level={3}>Temporal Network Exploration</Title>
                        <Paragraph>{`Explore the full history, then compare up to three consecutive periods. Follow the most connected nodes and changes in participation. For event data, the trend counts events per 100 active node pairs. More about can show the first recorded date within the first period.`}</Paragraph>
                    </Space>
                    <Space className="w-full" direction="vertical" size={0}>
                        <Title level={2}>Example specification (the Network Overview tour)</Title>
                        {editorVisible ? (
                            <React.Suspense fallback={<div className="input-editor h-[450px] w-[750px]" />}>
                                <MonacoEditor
                                    className="input-editor"
                                    width={750}
                                    height={450}
                                    language="json"
                                    options={editorOptions}
                                    value={spec}
                                    onChange={(value) => this.setState({ spec: value })}
                                />
                            </React.Suspense>
                        ) : (
                            <>
                                <Button onClick={() => this.setState({ editorVisible: true })}>Edit example</Button>
                                <pre className="input-editor max-h-[450px] overflow-auto p-4 bg-gray-50">{spec}</pre>
                            </>
                        )}
                    </Space>
                </Content>
            </Layout>
        );
    }
}

export default TourApp;
