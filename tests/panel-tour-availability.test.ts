import { elements } from './helpers/elements';
import { Radio, Tooltip } from 'antd';
import { describe, expect, it, vi } from 'vitest';
import PanelConfiguration, { PanelConfigurationProps } from '../src/components/PanelConfiguration';
import type { Walkthrough } from '../src/interfaces';
import tourList from '../assets/walkthroughs/walkthrough-list.json';

const emptyTour: Walkthrough = {
    name: 'custom',
    title: 'Custom tour',
    abstract: 'Custom overview.',
    walkthrough: 'walkthrough',
    walkthroughType: 'overall',
    children: [],
};
function renderTour(
    name: string,
    availability?: PanelConfigurationProps['tourAvailability'],
    selected = 'none',
    overrides: Partial<PanelConfigurationProps> = {},
) {
    const noChange = () => undefined;
    const panel = new PanelConfiguration({
        datasetTitle: 'Netherlands Commuters',
        datasetType: 'local',
        walkthroughData: emptyTour,
        bookmarkWalkthroughData: emptyTour,
        customWalkthroughData: emptyTour,
        selectedTopics: [],
        selectedSlide: '',
        visitedSlides: [],
        selectedWalkthrough: selected,
        tourAvailability: availability,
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
    });
    panel.state = { ...panel.state, isWalkthroughImported: true };
    const rendered = elements(panel.render());
    const radio = rendered.find((element) => element.type === Radio.Button && element.props.value === name)!;
    expect(radio).toBeDefined();
    const tooltip = elements(radio.props.children).find((element) => element.type === Tooltip)!;
    expect(tooltip).toBeDefined();
    const group = rendered.find((element) => element.type === Radio.Group)!;
    return { radio, tooltip, group };
}

describe('rendered tour availability explanations', () => {
    it.each(['subgraph-overview', 'two-subgraphs-comparison'])(
        'keeps %s disabled with the map requirement when switching to a network-only dataset',
        (name) => {
            const message = 'Switch to a map dataset to use this tour.';
            for (const selected of ['none', name]) {
                const { radio, tooltip } = renderTour(
                    name,
                    {
                        [name]: { enabled: false, reason: 'unsupported-dataset', message },
                    },
                    selected,
                );
                expect(radio.props.disabled).toBe(true);
                expect(tooltip.props.title).toBe(message);
            }
        },
    );

    it.each(['none', 'temporal-network-exploration'])(
        'shows the missing-time reason for Temporal when selected tour is %s',
        (selected) => {
            const message = 'Temporal Exploration requires time information. The current dataset has no time field.';
            const { radio, tooltip } = renderTour(
                'temporal-network-exploration',
                {
                    'temporal-network-exploration': { enabled: false, reason: 'unsupported-dataset', message },
                },
                selected,
            );
            expect(radio.props.disabled).toBe(selected === 'none');
            expect(tooltip.props.title).toBe(message);
        },
    );

    it('keeps the normal abstract for an available registered tour', () => {
        const { tooltip } = renderTour('network-overview', {
            'network-overview': { enabled: true, reason: 'ready', message: '' },
        });
        expect(tooltip.props.title).toBe(tourList.find((tour) => tour.name === 'network-overview')!.abstract);
    });

    it('keeps the normal abstract when availability has not been supplied', () => {
        const { tooltip } = renderTour('network-overview');
        expect(tooltip.props.title).toBe(tourList.find((tour) => tour.name === 'network-overview')!.abstract);
    });

    it('shows the unavailable reason for an imported custom tour', () => {
        const message = 'This custom tour requires two selected nodes.';
        const { radio, tooltip } = renderTour('custom', {
            custom: { enabled: false, reason: 'selection-count', message },
        });
        expect(radio.props.disabled).toBe(true);
        expect(tooltip.props.title).toBe(message);
    });

    it('keeps the abstract for an available imported custom tour', () => {
        const { tooltip } = renderTour('custom', {
            custom: { enabled: true, reason: 'ready', message: '' },
        });
        expect(tooltip.props.title).toBe(emptyTour.abstract);
    });
});

describe('entering Follow a Path from the tour picker', () => {
    it('blocks reentry when the selected route has been cleared', () => {
        const { radio } = renderTour(
            'follow-a-path',
            {
                'follow-a-path': { enabled: false, reason: 'path-invalid', message: 'Choose a path.' },
            },
            'follow-a-path',
            { pathModeActive: true },
        );
        expect(radio.props.disabled).toBe(true);
        expect(radio.props.onClick).toBeUndefined();
    });

    it('handles a normal tour change only once while a path is being built', () => {
        const onSelectedWalkthroughChange = vi.fn();
        const onVisitedSlidesChange = vi.fn();
        const { radio, group } = renderTour('follow-a-path', undefined, 'none', {
            pathModeActive: true,
            onSelectedWalkthroughChange,
            onVisitedSlidesChange,
        });

        radio.props.onClick?.();
        group.props.onChange({ target: { value: 'follow-a-path' } });

        expect(onSelectedWalkthroughChange).toHaveBeenCalledExactlyOnceWith('follow-a-path');
        expect(onVisitedSlidesChange).toHaveBeenCalledExactlyOnceWith([]);
    });

    it.each([
        ['follow-a-path', false],
        ['network-overview', true],
    ])('does not reenter selected %s with path mode %s', (selected, pathModeActive) => {
        const onSelectedWalkthroughChange = vi.fn();
        const { radio } = renderTour(selected, undefined, selected, {
            pathModeActive,
            onSelectedWalkthroughChange,
        });

        radio.props.onClick?.();

        expect(onSelectedWalkthroughChange).not.toHaveBeenCalled();
    });

    it('reenters the selected Follow a Path and resets navigation while editing its path', () => {
        const callbacks = {
            onSelectedWalkthroughChange: vi.fn(),
            onVisitedSlidesChange: vi.fn(),
            onSectionIndexChange: vi.fn(),
            onSlideIndexChange: vi.fn(),
            onExtensionIndexChange: vi.fn(),
        };
        const { radio } = renderTour('follow-a-path', undefined, 'follow-a-path', {
            pathModeActive: true,
            ...callbacks,
        });

        radio.props.onClick?.();

        expect(callbacks.onSelectedWalkthroughChange).toHaveBeenCalledExactlyOnceWith('follow-a-path');
        expect(callbacks.onVisitedSlidesChange).toHaveBeenCalledExactlyOnceWith([]);
        expect(callbacks.onSectionIndexChange).toHaveBeenCalledExactlyOnceWith(-1);
        expect(callbacks.onSlideIndexChange).toHaveBeenCalledExactlyOnceWith(-1);
        expect(callbacks.onExtensionIndexChange).toHaveBeenCalledExactlyOnceWith(-1);
    });

    it('keeps navigation when the active draft cannot enter Follow a Path', () => {
        const onSelectedWalkthroughChange = vi.fn(() => false);
        const onVisitedSlidesChange = vi.fn();
        const { radio } = renderTour('follow-a-path', undefined, 'follow-a-path', {
            pathModeActive: true,
            onSelectedWalkthroughChange,
            onVisitedSlidesChange,
        });

        radio.props.onClick?.();

        expect(onSelectedWalkthroughChange).toHaveBeenCalledExactlyOnceWith('follow-a-path');
        expect(onVisitedSlidesChange).not.toHaveBeenCalled();
    });
});
