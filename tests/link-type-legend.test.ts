import { describe, expect, it } from 'vitest';
import { toggleLinkType } from '../src/vistorian/link-type-legend';

describe('link type legend visibility selection', () => {
    it('starts a subset from All and adds or removes types independently', () => {
        let selection = toggleLinkType([], 'Commerce');
        expect(selection).toEqual(['Commerce']);
        selection = toggleLinkType(selection, 'Finance');
        expect(selection).toEqual(['Commerce', 'Finance']);
        expect(toggleLinkType(selection, 'Commerce')).toEqual(['Finance']);
    });

    it('restores the All sentinel after clearing the last explicit selection', () => {
        expect(toggleLinkType(['Finance'], 'Finance')).toEqual([]);
    });

    it('treats an empty type as a real value, separate from All', () => {
        const selected = toggleLinkType([], '');
        expect(selected).toEqual(['']);
        expect(toggleLinkType(selected, 'Famille')).toEqual(['', 'Famille']);
        expect(toggleLinkType(selected, '')).toEqual([]);
    });
});
