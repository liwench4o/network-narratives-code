import { termKeys, type TermKey, type Terminology } from '../interfaces';

const pluralize: (word: string) => string = require('pluralize');
export const defaultTerminology: Readonly<Terminology> = Object.freeze({
    network: 'network',
    subgraph: 'subgraph',
    node: 'node',
    link: 'link',
    weight: 'weight',
});

interface Term {
    readonly key: TermKey;
    readonly plural: boolean;
    readonly capitalized?: boolean;
    readonly article?: string;
}
type Parts = readonly (string | Term)[];
export type Copy = string | Parts;

export interface CaptionFields {
    readonly caption: string;
    readonly captionParts?: Parts;
}

export function noun(key: TermKey, count = 1): Copy {
    return [{ key, plural: count !== 1 }];
}

const nouns = new RegExp('\\b(?:(a) )?(' + termKeys.join('|') + ')(s?)\\b', 'gi');

/** Only use for application-owned English text, never for interpolated values or imported titles. */
export function systemCopy(source: string): Copy {
    const parts: (string | Term)[] = [];
    let start = 0;
    for (const match of source.matchAll(nouns)) {
        if (match.index > start) parts.push(source.slice(start, match.index));
        parts.push({
            article: match[1],
            key: match[2].toLowerCase() as TermKey,
            plural: !!match[3],
            capitalized: /^[A-Z]/.test(match[2]),
        });
        start = match.index + match[0].length;
    }
    if (!start) return source;
    if (start < source.length) parts.push(source.slice(start));
    return parts;
}

/** Only literal template segments supply nouns. A name or ID passed via interpolation stays opaque. */
export function copy(strings: TemplateStringsArray, ...values: (Copy | number)[]): Copy {
    const parts: (string | Term)[] = [];
    const append = (value: Copy | number) => {
        if (typeof value === 'object') parts.push(...value);
        else if (value !== '') parts.push(String(value));
    };
    strings.forEach((literal, i) => {
        append(systemCopy(literal));
        if (i < values.length) append(values[i]);
    });
    return parts;
}

export function termText(terms: Terminology, key: TermKey, count = 1): string {
    const singular = terms[key]?.trim() || key;
    if (count === 1) return singular;
    const override = terms.plurals?.[key]?.trim();
    if (override) return override;
    if (singular === key) return key + 's';
    // Other scripts can opt in with a manual plural.
    return /[a-z]$/i.test(singular) ? pluralize(singular) : singular;
}

// Common English spellings in phrases such as “a node” and “an actor”.
function vowelSound(word: string) {
    return /^(?:[aeiou]|hour|honest|heir)/i.test(word) && !/^(?:user|use|uni[^nmd]|euro|one\b)/i.test(word);
}

export function plainText(input: Copy, terms: Terminology = defaultTerminology): string {
    if (typeof input === 'string') return input;
    return input
        .map((part) => {
            if (typeof part === 'string') return part;
            const word = termText(terms, part.key, part.plural ? 2 : 1);
            const label = part.capitalized ? word.charAt(0).toUpperCase() + word.slice(1) : word;
            if (!part.article) return label;
            return part.article + (vowelSound(word) ? 'n ' : ' ') + label;
        })
        .join('');
}

export function captionFields(input: Copy): CaptionFields {
    return typeof input === 'string' ? { caption: input } : { caption: plainText(input), captionParts: input };
}

export function usesDefaultTerms(terms: Terminology): boolean {
    return !terms.plurals && termKeys.every((key) => terms[key] === defaultTerminology[key]);
}

export function formatCaption(page: CaptionFields, terms: Terminology): string {
    return page.captionParts && !usesDefaultTerms(terms) ? plainText(page.captionParts, terms) : page.caption;
}

/** Titles and descriptions from user imports are always shown verbatim. */
export function formatTitle(title: string, terms?: Terminology, custom = false): string {
    return custom || !terms || usesDefaultTerms(terms) ? title : plainText(systemCopy(title), terms);
}

// Keep path titles composable through outline copies and bookmarks without exporting metadata to JSON.
const titleParts = Symbol('titleParts');
type SlideTitle = { title: string; [titleParts]?: Copy };

export function slideTitleFields(template: Copy): SlideTitle {
    return { title: plainText(template), [titleParts]: template };
}

export function formatSlideTitle(slide: SlideTitle, terms?: Terminology, custom = false): string {
    const template = slide[titleParts];
    return template ? plainText(template, terms) : formatTitle(slide.title, terms, custom);
}

/** Accept the five known keys only, including when reloading saved preferences. */
export function normalizeTerminology(input: unknown): Terminology {
    const result = { ...defaultTerminology };
    if (!input || typeof input !== 'object') return result;
    const source = input as Partial<Terminology>;
    for (const key of termKeys) {
        const singular = source[key];
        const plural = source.plurals?.[key];
        if (typeof singular !== 'string' || !singular.trim()) continue;
        result[key] = singular.trim();
        if (typeof plural === 'string' && plural.trim()) (result.plurals ??= {})[key] = plural.trim();
    }
    return result;
}
