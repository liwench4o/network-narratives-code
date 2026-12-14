import React from 'react';
import { notification, Popover, Space, Typography } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { eventRateTitles } from '../tour/density';
import type { Terminology } from '../interfaces';
import { formatTitle } from '../tour/terminology';

interface Reference {
    message: string;
    detail?: string;
    href: string;
}

const density = 'https://www.ibm.com/docs/en/spss-modeler/18.0.0?topic=networks-network-density';
const cluster = {
    message: 'Cluster Algorithm',
    detail: 'The implementation is based on the Clauset-Newman-Moore algorithm.',
    href: 'http://scaledinnovation.com/analytics/communities/communities.html',
};
const eventCluster = {
    ...cluster,
    detail: 'Clauset-Newman-Moore treats each connected pair of nodes as one undirected connection. Event totals count repeated events separately. After filtering, only nodes connected to another node participate.',
};
const references: Record<string, Reference> = {
    'network-density': {
        message: 'Network Density',
        detail: 'Network density is calculated as the number of links in this network, divided by the number of all possible links.',
        href: density,
    },
    'subgraph-density': {
        message: 'Density',
        detail: 'Density = Actual links in subgraph / Possible links in subgraph',
        href: density,
    },
    'node-cluster': cluster,
    'node-cluster-regional': cluster,
    'highest-betweenness-centrality': {
        message: 'Betweenness Centrality',
        href: 'https://en.wikipedia.org/wiki/Betweenness_centrality',
    },
    'highest-closeness-centrality': {
        message: 'Closeness Centrality',
        href: 'https://en.wikipedia.org/wiki/Closeness_centrality',
    },
};

function referenceDescription(reference: Reference, terminology?: Terminology) {
    return (
        <Space direction="vertical">
            {reference.detail && <Typography.Text>{formatTitle(reference.detail, terminology)}</Typography.Text>}
            <Typography.Link href={reference.href} target="_blank">
                Reference
            </Typography.Link>
        </Space>
    );
}

interface TourSlideInfoProps {
    slideName: string;
    eventNetwork?: boolean;
    terminology?: Terminology;
}

/** Keep network selection tools accessible when a new page has a reference. */
export default function TourSlideInfo({ slideName, eventNetwork, terminology }: TourSlideInfoProps) {
    const reference = eventNetwork && references[slideName] === cluster ? eventCluster : references[slideName];
    React.useEffect(() => {
        if (eventNetwork || !reference) return;
        const key = 'additional-info';
        notification.info({
            key,
            message: formatTitle(reference.message, terminology),
            description: referenceDescription(reference, terminology),
            duration: 5,
            icon: <QuestionCircleOutlined style={{ color: '#108ee9' }} />,
        });
        return () => notification.close(key);
    }, [reference, eventNetwork, terminology]);
    const rate = eventRateTitles[slideName];
    if (!eventNetwork || (!rate && !reference)) return null;
    const title = formatTitle(rate || reference.message, terminology);
    const population = formatTitle(
        slideName.startsWith('temporal-') ? 'active nodes in each period' : 'nodes in the network or subgraph',
        terminology,
    );
    return (
        <Popover
            title={title}
            trigger={['click']}
            placement="bottom"
            overlayStyle={{ maxWidth: 320 }}
            content={
                rate
                    ? `Divide the event count by the number of unordered pairs of distinct ${population} and multiply by 100. Repeated events count separately, so this rate can exceed 100.`
                    : referenceDescription(reference, terminology)
            }>
            <button type="button" className="ml-2 text-blue-600" aria-label={`About ${title}`}>
                <QuestionCircleOutlined />
            </button>
        </Popover>
    );
}
