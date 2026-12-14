import type { Terminology } from '../interfaces';
import { defaultTerminology, formatTitle } from '../tour/terminology';

/** Empty selection is the renderer's existing “show all types” sentinel. */
export function toggleLinkType(selected: string[], type: string): string[] {
    return selected.includes(type) ? selected.filter((value) => value !== type) : [...selected, type];
}

export interface LinkTypeLegend {
    setTerminology(terms: Terminology): void;
    setSelection(types: string[]): void;
    dispose(): void;
}

/** Enhance the pinned runtime's legend without changing its scale or graph spec. */
export function enhanceLinkTypeLegend(
    surface: HTMLElement | undefined,
    onChange: (types: string[]) => void,
    initialTerms: Terminology = defaultTerminology,
): LinkTypeLegend | undefined {
    if (!surface || typeof (surface as HTMLElement & { querySelector?: unknown }).querySelector !== 'function')
        return undefined;
    const body = surface.querySelector<HTMLElement>('#Netpan_linkType');
    const widget = body?.parentElement;
    const nativeHeader = widget?.firstElementChild;
    if (!body || !widget || !nativeHeader || !body.querySelector('svg')) return undefined;

    const doc = body.ownerDocument;
    const svgNS = 'http://www.w3.org/2000/svg';
    let selection: string[] = [];
    let decoratedSvg: SVGSVGElement | undefined;
    let rows: SVGGElement[] = [];
    let expanded = false;
    let disposed = false;

    const header = doc.createElement('button');
    header.type = 'button';
    header.className = 'vistorian-legend-heading';
    header.setAttribute('aria-controls', body.id);
    const heading = doc.createElement('span');
    const count = doc.createElement('span');
    count.className = 'vistorian-legend-count';
    const chevron = doc.createElement('span');
    chevron.className = 'vistorian-legend-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '⌄';
    header.append(heading, count, chevron);
    widget.replaceChild(header, nativeHeader);
    widget.classList.add('vistorian-link-type-legend');
    body.classList.add('vistorian-legend-body');

    const actions = doc.createElement('div');
    actions.className = 'vistorian-legend-actions';
    const all = doc.createElement('button');
    all.type = 'button';
    all.textContent = 'All';
    const clear = doc.createElement('button');
    clear.type = 'button';
    clear.textContent = 'Clear';
    actions.append(all, clear);
    const hint = doc.createElement('p');
    hint.className = 'vistorian-legend-hint';
    hint.textContent = 'Choose types to show';

    const setExpanded = (value: boolean) => {
        expanded = value;
        header.setAttribute('aria-expanded', String(value));
        widget.classList.toggle('is-expanded', value);
        widget.parentElement?.classList.toggle('vistorian-panel-expanded', value);
        body.style.display = value ? 'block' : 'none';
        body.style.height = 'auto';
    };
    const syncHeading = () => {
        const isAll = selection.length === 0;
        const selectedCount = isAll
            ? 0
            : rows.filter((row) => selection.includes(row.dataset.linkType as string)).length;
        count.textContent = isAll ? 'All' : `${selectedCount}/${rows.length}`;
        const status = isAll ? 'all types shown' : `${selectedCount} of ${rows.length} selected`;
        header.setAttribute('aria-label', `${heading.textContent}, ${status}`);
    };
    let groupLabel = '';
    const setTerminology = (terms: Terminology) => {
        if (disposed) return;
        heading.textContent = formatTitle('Link type', terms);
        all.setAttribute('aria-label', formatTitle('Show all link types', terms));
        clear.setAttribute('aria-label', formatTitle('Clear link type selection', terms));
        hint.title = formatTitle('Filtering links keeps the layout and degree unchanged.', terms);
        groupLabel = formatTitle('Link types to show', terms);
        decoratedSvg?.setAttribute('aria-label', groupLabel);
        syncHeading();
    };
    const sync = () => {
        syncHeading();
        const isAll = selection.length === 0;
        widget.classList.toggle('is-filtered', !isAll);
        all.setAttribute('aria-pressed', String(isAll));
        clear.disabled = isAll;
        for (const row of rows) {
            const selected = selection.includes(row.dataset.linkType as string);
            row.setAttribute('aria-checked', String(selected));
            row.classList.toggle('is-selected', selected);
            row.classList.toggle('is-muted', !isAll && !selected);
        }
    };
    const rebuild = () => {
        if (disposed) return;
        const svg = body.querySelector<SVGSVGElement>('svg');
        if (!svg || svg === decoratedSvg) return;
        const labels = Array.from(svg.querySelectorAll('text'));
        const symbols = Array.from(svg.querySelectorAll('line'));
        if (!labels.length || labels.length !== symbols.length) return;
        decoratedSvg = svg;
        rows = [];
        // Clone the scale symbols, excluding runtime listeners which overwrite
        // mark.opacity on hover and bypass the linkTypeFilter condition.
        svg.replaceChildren();
        svg.setAttribute('width', '152');
        svg.setAttribute('height', String(labels.length * 28));
        svg.setAttribute('viewBox', `0 0 152 ${labels.length * 28}`);
        svg.setAttribute('role', 'group');
        svg.setAttribute('aria-label', groupLabel);
        labels.forEach((label, index) => {
            const type = label.textContent ?? '';
            const row = doc.createElementNS(svgNS, 'g');
            row.classList.add('vistorian-legend-row');
            row.dataset.linkType = type;
            row.setAttribute('transform', `translate(0,${index * 28})`);
            row.setAttribute('role', 'checkbox');
            row.setAttribute('aria-label', type || '(empty)');
            row.setAttribute('tabindex', labels.length > 1 ? '0' : '-1');
            row.setAttribute('aria-disabled', String(labels.length <= 1));
            const background = doc.createElementNS(svgNS, 'rect');
            background.setAttribute('width', '152');
            background.setAttribute('height', '26');
            background.setAttribute('rx', '4');
            const symbol = symbols[index].cloneNode(true) as SVGLineElement;
            symbol.setAttribute('x1', '8');
            symbol.setAttribute('x2', '25');
            symbol.setAttribute('y1', '13');
            symbol.setAttribute('y2', '13');
            symbol.setAttribute('aria-hidden', 'true');
            const text = doc.createElementNS(svgNS, 'text');
            text.setAttribute('x', '33');
            text.setAttribute('y', '17');
            text.textContent = type || '(empty)';
            const check = doc.createElementNS(svgNS, 'text');
            check.classList.add('vistorian-legend-check');
            check.setAttribute('x', '134');
            check.setAttribute('y', '17');
            check.setAttribute('aria-hidden', 'true');
            check.textContent = '✓';
            row.append(background, symbol, text, check);
            svg.appendChild(row);
            rows.push(row);
        });
        actions.hidden = rows.length <= 1;
        hint.hidden = rows.length <= 1;
        body.prepend(actions);
        body.appendChild(hint);
        sync();
    };
    const change = (types: string[]) => {
        if (disposed) return;
        onChange(types);
    };
    const reset = () => change([]);
    const toggleExpanded = () => setExpanded(!expanded);
    const onClick = (event: Event) => {
        const row = (event.target as Element).closest<SVGGElement>('[data-link-type]');
        if (row && body.contains(row) && rows.length > 1) {
            event.stopPropagation();
            change(toggleLinkType(selection, row.dataset.linkType as string));
        }
    };
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setExpanded(false);
            header.focus();
        } else if (
            (event.key === 'Enter' || event.key === ' ') &&
            (event.target as Element).hasAttribute('data-link-type')
        ) {
            event.preventDefault();
            onClick(event);
        }
    };
    header.addEventListener('click', toggleExpanded);
    all.addEventListener('click', reset);
    clear.addEventListener('click', reset);
    body.addEventListener('click', onClick);
    widget.addEventListener('keydown', onKeyDown);
    setExpanded(false);
    setTerminology(initialTerms);
    rebuild();
    // Parameter changes may replace a legend SVG. Observe only direct children
    // so our own row styling cannot create a mutation/render loop.
    const observer = new MutationObserver(rebuild);
    observer.observe(body, { childList: true });

    return {
        setTerminology,
        setSelection(types) {
            selection = [...types];
            sync();
        },
        dispose() {
            disposed = true;
            observer.disconnect();
            header.removeEventListener('click', toggleExpanded);
            all.removeEventListener('click', reset);
            clear.removeEventListener('click', reset);
            body.removeEventListener('click', onClick);
            widget.removeEventListener('keydown', onKeyDown);
        },
    };
}
