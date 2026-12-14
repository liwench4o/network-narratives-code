import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PanelConfiguration, { PanelConfigurationProps } from '../src/components/PanelConfiguration';
import PathControls, { PathControlsProps } from '../src/components/PathControls';
import type { Walkthrough } from '../src/interfaces';
import tourList from '../assets/walkthroughs/walkthrough-list.json';

const emptyTour: Walkthrough = {
    name: 'none',
    title: 'None',
    abstract: '',
    walkthrough: 'walkthrough',
    walkthroughType: 'overall',
    children: [],
};

function renderPanel(overrides: Partial<PanelConfigurationProps> = {}): string {
    const noChange = () => undefined;
    return renderToStaticMarkup(
        React.createElement(PanelConfiguration, {
            datasetTitle: 'Marie Boucher',
            datasetType: 'local',
            walkthroughData: emptyTour,
            bookmarkWalkthroughData: emptyTour,
            customWalkthroughData: emptyTour,
            selectedTopics: [],
            selectedSlide: '',
            visitedSlides: [],
            selectedWalkthrough: 'none',
            tourAvailability: {
                'follow-a-path': { enabled: false, reason: 'path-invalid', message: 'Select connected nodes.' },
            },
            onDatasetButtonClick: noChange,
            onWalkthroughEditButtonClick: noChange,
            onWalkthroughDataChange: noChange,
            onSectionIndexChange: noChange,
            onSlideIndexChange: noChange,
            onExtensionIndexChange: noChange,
            onCurrentSlidePositionChange: noChange,
            onSelectedWalkthroughChange: noChange,
            onSelectedSlideChange: noChange,
            onVisitedSlidesChange: noChange,
            onTopicChange: noChange,
            ...overrides,
        }),
    );
}

function toolButtons(props: PathControlsProps): React.ReactElement[] {
    function buttons(node: React.ReactNode): React.ReactElement[] {
        if (Array.isArray(node)) return node.flatMap(buttons);
        if (!React.isValidElement(node)) return [];
        if (node.props.onClick) return [node];
        return buttons(node.props.children);
    }
    return buttons(PathControls(props));
}

describe('configuration selection area', () => {
    describe.each(['Marie Boucher', 'Netherlands Commuters'])('%s', (datasetTitle) => {
        it.each(['none', ...tourList.map((tour) => tour.name)])(
            'keeps the outline without inserting selection tools for %s',
            (selectedWalkthrough) => {
                const markup = renderPanel({ datasetTitle, selectedWalkthrough });
                expect(markup).toContain('id="outlines"');
                expect(markup).not.toContain('px-4 py-2 lite-version');
                expect(markup).not.toMatch(/Save as [AB]|Picked \(|Select one node|Select two nodes|Select a subgraph/);
                expect(markup).not.toMatch(/Build a path|Build path|Edit path|Undo|Clear path|Path selected/);
            },
        );
    });
});

describe('canvas path controls', () => {
    function tooltip(nodeIds: string[], nodeLabels?: string[], directed = true) {
        const group = PathControls({ active: true, nodeIds, nodeLabels, directed, onToggle() {}, onClear() {} });
        return renderToStaticMarkup(group.props.children[0].props.title);
    }

    it('shows the route in order, using an ID only for an unnamed stop', () => {
        expect(tooltip(['2', '0', '1'], ['Marie Boucher', 'Hubert Antheaume', ''])).toContain(
            'Marie Boucher → Hubert Antheaume → 1',
        );
        expect(tooltip(['2', '0'])).toContain('2 → 0');
    });

    it('explains the outgoing link requirement only on directed graphs', () => {
        expect(tooltip([])).toMatch(/outgoing link/i);
        expect(tooltip(['2'], ['Marie Boucher'])).toMatch(/outgoing link/i);
        expect(tooltip([], [], false)).not.toMatch(/outgoing/i);
    });

    it('does not offer Finish when a filter removes a link from the route', () => {
        const buttons = toolButtons({
            active: true,
            nodeIds: ['2', '0'],
            valid: false,
            onToggle() {},
            onClear() {},
        });
        expect(buttons.map((button) => button.props['aria-label'])).toEqual([
            'Exit path mode',
            'Undo last node',
            'Clear path',
        ]);
    });

    it.each([
        { active: false, nodeIds: [], labels: ['Build a path'] },
        { active: false, nodeIds: ['a', 'b'], labels: ['Edit path'] },
        { active: true, nodeIds: [], labels: ['Exit path mode'] },
        { active: true, nodeIds: ['a'], labels: ['Exit path mode', 'Undo last node', 'Clear path'] },
        { active: true, nodeIds: ['a', 'b'], labels: ['Finish path', 'Undo last node', 'Clear path'] },
    ])('offers $labels with active=$active and nodes=$nodeIds', ({ active, nodeIds, labels }) => {
        const onToggle = vi.fn();
        const onClear = vi.fn();
        const buttons = toolButtons({ active, nodeIds, onToggle, onClear });
        expect(buttons.map((button) => button.props['aria-label'])).toEqual(labels);
        expect(buttons[0].props['aria-pressed']).toBe(active);
        buttons.forEach((button) => button.props.onClick());
        expect(onToggle).toHaveBeenCalledOnce();
        expect(onClear.mock.calls).toEqual(labels.length > 1 ? [['undo'], ['path']] : []);
    });
});
