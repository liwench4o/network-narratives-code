import { expect, it, vi } from 'vitest';
import { elements } from './helpers/elements';
import App from '../src/components/App';
import TerminologyModal from '../src/components/TerminologyModal';
import { defaultTerminology } from '../src/tour/terminology';
import { getTourAvailability } from '../src/tour-availability';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

function mount<T extends { state: any; setState: any }>(instance: T) {
    instance.setState = (update: any) => {
        const next = typeof update === 'function' ? update(instance.state) : update;
        instance.state = { ...instance.state, ...next };
    };
    return instance;
}

function open(app: App) {
    app.handleDatasetModalConfirm();
    const dialog = elements(app.render()).find((el) => el.type === TerminologyModal)!;
    const modal = mount(new TerminologyModal(dialog.props));
    const input = (id: string) => elements(modal.render()).find((el) => el.props.id === 'term-' + id)!.props;
    const edit = (id: string, value: string) => input(id).onChange({ target: { value } });
    const button = (key: string) => elements(modal.render().props.footer).find((el) => el.key === key)!.props;
    return { modal, input, edit, button };
}

it('keeps edits isolated until Confirm and discards them on close or Back', () => {
    const app = mount(new App({}));
    const original = app.state.terminology;
    const first = open(app);
    first.edit('node', 'city');
    expect(first.input('node-plural').placeholder).toBe('cities');
    expect(app.state.terminology).toBe(original);
    first.modal.render().props.onCancel();
    expect(app.state.customizationModalVisible).toBe(false);
    const second = open(app);
    expect(second.input('node').value).toBe('node');
    second.edit('node', 'person');
    second.button('back').onClick();
    expect(app.state.datasetModalVisible).toBe(true);
    expect(original.node).toBe('node');
    const third = open(app);
    third.edit('node', '  person ');
    third.edit('node-plural', ' participants ');
    third.edit('link', '    ');
    third.button('confirm').onClick();
    expect(app.state.terminology).toEqual({ ...defaultTerminology, node: 'person', plurals: { node: 'participants' } });
    expect(app.state.terminology).not.toBe(original);
    expect(app.state.customizationModalVisible).toBe(false);
    const fourth = open(app);
    expect(fourth.input('node-plural').value).toBe('participants');
    fourth.button('reset').onClick();
    expect(fourth.input('node').value).toBe('node');
    expect(fourth.input('node-plural').value).toBe('');
    expect(app.state.terminology.node).toBe('person');
    fourth.button('confirm').onClick();
    expect(app.state.terminology).toEqual(defaultTerminology);
});

it('formats availability and selection prompts without rewriting imported titles or selected names', () => {
    const app = mount(new App({}));
    const terminology = { ...defaultTerminology, node: 'city', network: 'dataset' };
    app.setState({ terminology, datasetStatus: 'ready', nodeData: [{ id: 'a', _nid: 0, name: 'Network Rail' }] });
    const context = {
        terminology,
        datasetStatus: 'ready',
        hasVisibleSlides: true,
        snapshot: app.state.selectionSnapshot,
        links: [],
        capabilities: app.state.datasetCapabilities,
    } as const;
    const item = { name: 'two-nodes-comparison', title: 'Compare Two Nodes', type: 'two-nodes' };
    expect(getTourAvailability(item, context).message).toContain('Compare Two Cities requires exactly 2 cities');
    expect(getTourAvailability({ ...item, name: 'custom', title: 'Network Rail' }, context).message).toContain(
        'Network Rail requires exactly 2 cities',
    );
    app.setState({ selectionSnapshot: { ...app.state.selectionSnapshot, latestNodeIds: ['a'] } });
    const caption = elements(app.render()).find((el) => el.props['aria-label'] === 'Slide caption')!;
    expect(caption.props.children.props.children).toContain(
        'Network Rail is selected. Choose Ego-dataset Analysis or select a second city.',
    );
});

it('previews the current dataset and applies its optional preset only after confirmation', () => {
    const app = mount(new App({}));
    app.setState({
        selectedExampleDataset: { value: 'commuters', label: 'Netherlands Commuters' },
        totalNodeNumber: 388,
        nodeData: [{ id: '1', _nid: 0, name: 'Network Rail' }],
    });
    const { input, edit, modal, button } = open(app);
    const preview = () => elements(modal.render()).find((el) => el.props['aria-live'] === 'polite')!.props.children;
    const preset = elements(modal.render()).find((el) => el.props.children === 'Use dataset terms')!;
    preset.props.onClick();
    expect(input('node').value).toBe('municipality');
    expect(input('link').value).toBe('flow');
    expect(preview()).toContain('388 municipalities');
    edit('node', 'city');
    edit('network', 'dataset');
    expect(preview()).toContain('This dataset contains 388 cities.');
    expect(preview()).toContain('Network Rail');
    edit('node-plural', 'towns');
    expect(preview()).toContain('388 towns');
    expect(app.state.terminology.node).toBe('node');
    button('confirm').onClick();
    expect(app.state.terminology.node).toBe('city');
});
