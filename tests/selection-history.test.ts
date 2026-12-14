import { describe, expect, it } from 'vitest';
import { appendRecentSelection, getSelectionHistoryLabel, SelectionHistoryEntry } from '../src/tour-availability';

function entry(source: SelectionHistoryEntry['source'], nodeIds: string[]): SelectionHistoryEntry {
    return { source, nodeIds };
}

describe('selection history', () => {
    it('does not add empty selections and keeps the existing history bounded', () => {
        const history = [entry('click', ['a'])];

        expect(appendRecentSelection(history, 'lasso', [])).toEqual(history);
    });

    it('keeps the latest two non-empty selections in chronological order', () => {
        const first = appendRecentSelection([], 'click', ['a']);
        const second = appendRecentSelection(first, 'lasso', ['b', 'c']);

        expect(appendRecentSelection(second, 'path', ['d', 'e', 'f'])).toEqual([
            entry('lasso', ['b', 'c']),
            entry('path', ['d', 'e', 'f']),
        ]);
    });

    it('deduplicates node ids and moves a repeated selection to the newest position', () => {
        const history = [entry('click', ['a']), entry('lasso', ['b', 'c'])];

        expect(appendRecentSelection(history, 'click', ['a', 'a'])).toEqual([
            entry('lasso', ['b', 'c']),
            entry('click', ['a']),
        ]);
    });

    it('uses compact labels for the history type chips', () => {
        expect(getSelectionHistoryLabel('click')).toBe('Nodes');
        expect(getSelectionHistoryLabel('lasso')).toBe('Lasso');
        expect(getSelectionHistoryLabel('path')).toBe('Path');
    });
});
