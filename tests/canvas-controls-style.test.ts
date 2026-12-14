import { readFileSync } from 'node:fs';
import { notification } from 'antd';
import { parse } from 'postcss';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import PathControls from '../src/components/PathControls';
import { tourCatalog } from '../src/tour-catalog';
import { elements } from './helpers/elements';
import { marieApp } from './helpers/marie-app';

const rules = new Map<string, Record<string, string>>();
parse(readFileSync(new URL('../src/css/App.css', import.meta.url), 'utf8')).walkRules((rule) => {
    for (const selector of rule.selectors) {
        const values = rules.get(selector) ?? {};
        rule.walkDecls((decl) => {
            values[decl.prop] = decl.value + (decl.important ? ' !important' : '');
        });
        rules.set(selector, values);
    }
});
const style = (selector: string) => rules.get(selector) ?? {};

it('shows the bookmark action only on a playing slide and toggles the saved page', async () => {
    const { app, load } = marieApp();
    const tour = tourCatalog.find((item) => item.name === 'network-overview')!;
    await load(tour);
    const bookmark = () => elements(app.render()).find((el) => el.props.id === 'btn-star');
    expect(bookmark()).toBeUndefined();
    app.state.selectedWalkthrough = tour.name;
    expect(bookmark()).toBeUndefined();

    const open = vi.spyOn(notification, 'open').mockImplementation(() => undefined);
    app.showWalkthroughStart();
    const [notice] = open.mock.calls[0];
    const canvas = {} as HTMLElement;
    vi.spyOn(document, 'querySelector').mockImplementation((selector) =>
        selector === '#content-canvas' ? canvas : null,
    );
    expect(notice).toMatchObject({ className: 'walkthrough-start-notice', placement: 'topLeft' });
    expect(notice.getContainer!()).toBe(canvas);
    elements(notice.description)
        .find((el) => el.props.children === 'Click to start')!
        .props.onClick();
    app.state.selectedWalkthrough = 'none';
    expect(bookmark()).toBeUndefined();
    app.state.selectedWalkthrough = tour.name;
    const create = bookmark()!;
    expect(create.props.className).toContain('canvas-bookmark-button');
    expect(create.props['aria-label']).toMatch(/create a bookmark/i);
    create.props.onClick();
    expect(app.state.bookmarkWalkthroughData.children[0].children[0].name).toBe(app.getCurrentSlideName());
    expect(bookmark()!.props['aria-label']).toMatch(/remove the bookmark/i);
    app.handlePathModeChange(true);
    expect(bookmark()).toBeUndefined();
    app.handlePathModeChange(false);
    bookmark()!.props.onClick();
    expect(app.state.bookmarkWalkthroughData.children[0].children).toEqual([]);
});

const reset = (tree: ReactNode) => elements(tree).find((el) => el.props['aria-label'] === 'Reset node selection');

it('shows a working reset on the network canvas and leaves geographic controls to the map', async () => {
    const { app, load } = marieApp();
    const viewer = await load();
    viewer.renderer.setSelection(['marie-node-2']);
    app.handleNodeSelectionChange(['2'], 'click');
    expect(viewer.state.selectedNodes.nodes).toHaveLength(1);
    expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['2']);
    const networkReset = reset(app.render())!;
    expect(networkReset.props.className).toContain('map-selection-button');
    networkReset.props.onClick();
    expect(app.state.selectionSnapshot.latestNodeIds).toEqual([]);
    expect(viewer.state.selectedNodes.nodes).toEqual([]);
    app.state.withGeography = true;
    expect(reset(app.render())).toBeUndefined();
});

it('keeps reset and polygon drawing available while editing a path on the map', () => {
    const onResetSelection = vi.fn();
    const onPathModeChange = vi.fn();
    const map = new GeoFlow({
        locations: [{ id: 'a', _nid: 0, name: 'A', lon: 4, lat: 52 }],
        flows: [],
        selectedLocationIds: ['a'],
        slideName: '',
        mapDrawingControlVisible: true,
        pathModeActive: true,
        pathControls: { nodeIds: ['a'], onClear: vi.fn() },
        onNodeSelectionChange: vi.fn(),
        onResetSelection,
        onPathModeChange,
    });
    map.setState = (update, done) => {
        Object.assign(map.state, update);
        done?.();
    };
    const controls = () => elements(map.render()).find((el) => el.props.className?.includes('map-selection-controls'));
    reset(controls())!.props.onClick();
    expect(onResetSelection).toHaveBeenCalledOnce();
    const path = elements(controls()).find((el) => el.type === PathControls)!;
    const toggle = elements(PathControls(path.props)).find((el) => el.props['aria-pressed'])!;
    expect(toggle.props.className).toContain('is-active');
    const polygon = () =>
        elements(controls()).find((el) => el.props.title === 'Filter by drawing a polygon')!.props.children;
    const draw = polygon();
    expect(draw.props.disabled).toBeFalsy();
    expect(draw.props.className).not.toContain('is-active');
    draw.props.onClick();
    expect(onPathModeChange).toHaveBeenCalledWith(false);
    expect(polygon().props.className).toContain('is-active');
});

it('sizes the bookmark, centers the start notice and gives both tools the same dark-blue active style', () => {
    expect(style('#canvas-utility-controls .canvas-bookmark-button')).toMatchObject({ width: '36px', height: '36px' });
    expect(style('#content-canvas > div > .ant-notification.ant-notification-topLeft')).toMatchObject({
        margin: '0 !important',
        'align-items': 'center',
        'justify-content': 'center',
    });
    expect(style('#content-canvas > div > .ant-notification > div')['justify-content']).toBe('center');
    const button = '#content-canvas .map-selection-button';
    expect(style(button)).toMatchObject({ color: '#fff !important', background: 'rgba(30, 41, 59, 0.75) !important' });
    for (const state of [':hover', ':focus-visible', '.is-active'])
        expect(style(button + state).background).toBe('#1e293b !important');
});
