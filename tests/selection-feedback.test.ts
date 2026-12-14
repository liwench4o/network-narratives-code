import { describe, expect, it } from 'vitest';
import { clearSelectionFeedback, SELECTION_MESSAGE_KEYS } from '../src/selection-feedback';

describe('selection feedback cleanup', () => {
    it('closes every selection-related message', () => {
        const destroyed: Array<string | undefined> = [];

        clearSelectionFeedback({
            destroy: (key?: string) => destroyed.push(key),
        });

        expect(destroyed).toEqual([...SELECTION_MESSAGE_KEYS]);
    });
});
