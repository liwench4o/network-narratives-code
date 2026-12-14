import networkOverview from '../assets/walkthroughs/network-overview.json';
import subgraphOverview from '../assets/walkthroughs/subgraph-overview.json';
import communityExploration from '../assets/walkthroughs/community-exploration.json';
import centralityExploration from '../assets/walkthroughs/centrality-exploration.json';
import twoSubgraphsComparison from '../assets/walkthroughs/two-subgraphs-comparison.json';
import twoNodesComparison from '../assets/walkthroughs/two-nodes-comparison.json';
import egoNetworkAnalysis from '../assets/walkthroughs/ego-network-analysis.json';
import possiblePaths from '../assets/walkthroughs/possible-paths-between-two-nodes.json';
import followAPath from '../assets/walkthroughs/follow-a-path.json';
import temporalNetworkExploration from '../assets/walkthroughs/temporal-network-exploration.json';
import type { Walkthrough } from './interfaces';

// Keep the section corpus independent of selections, topic filters and expanded pages.
export const tourCatalog: Walkthrough[] = [
    networkOverview,
    subgraphOverview,
    communityExploration,
    centralityExploration,
    twoSubgraphsComparison,
    twoNodesComparison,
    egoNetworkAnalysis,
    possiblePaths,
    followAPath,
    temporalNetworkExploration,
] as Walkthrough[];
