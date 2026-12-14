import { appUrl } from '../asset-url';
import type { Terminology } from '../interfaces';
import { defaultTerminology, normalizeTerminology, usesDefaultTerms } from './terminology';

const storageKey = (id: string) => 'network-narratives:terminology:v1:' + appUrl(id);

/** Keep the current tab usable even when browser storage is unavailable or full. */
export class TerminologyPreferences {
    private readonly session = new Map<string, Terminology>();

    load(id: string): Terminology {
        const current = this.session.get(id);
        if (current) return current;
        try {
            const saved = window.localStorage.getItem(storageKey(id));
            if (saved) return normalizeTerminology(JSON.parse(saved));
        } catch {
            // A blocked store or an invalid entry must not prevent loading the dataset.
        }
        return { ...defaultTerminology };
    }

    save(id: string, terms: Terminology): boolean {
        this.session.set(id, terms);
        try {
            if (!usesDefaultTerms(terms)) {
                window.localStorage.setItem(storageKey(id), JSON.stringify(terms));
            } else {
                window.localStorage.removeItem(storageKey(id));
            }
            return true;
        } catch {
            return false;
        }
    }
}
