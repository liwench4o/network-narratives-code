import type { Section, SlideTopic, Walkthrough } from './interfaces';

type TopicVector = Map<SlideTopic, number>;

interface SectionMatch {
    key: string;
    score: number;
    section: Section;
}

export function sectionKey(tourName: string, sectionName: string): string {
    return `${tourName}/${sectionName}`;
}

/** Build once from the original templates so expanding or filtering a tour cannot change the corpus. */
export function createSectionIndex(tours: readonly Walkthrough[]) {
    const documents = new Map<string, { section: Section; vector: TopicVector }>();
    for (const tour of tours) {
        for (const section of tour.children) {
            const vector: TopicVector = new Map();
            for (const slide of section.children) {
                for (const topic of new Set(slide.topic)) {
                    vector.set(topic, (vector.get(topic) ?? 0) + 1);
                }
            }
            documents.set(sectionKey(tour.name, section.name), { section, vector });
        }
    }

    const frequency: TopicVector = new Map();
    for (const { vector } of documents.values()) {
        for (const topic of vector.keys()) frequency.set(topic, (frequency.get(topic) ?? 0) + 1);
    }

    // Normalize once so the dot product yields cosine similarity. Empty sections stay empty.
    for (const { vector } of documents.values()) {
        for (const [topic, count] of vector) {
            const idf = 1 + Math.log((documents.size + 1) / (frequency.get(topic)! + 1));
            vector.set(topic, count * idf);
        }
        const length = Math.hypot(...vector.values());
        if (length > 0) {
            for (const [topic, weight] of vector) vector.set(topic, weight / length);
        }
    }

    return {
        rank(key: string): SectionMatch[] {
            const source = documents.get(key)?.vector;
            if (!source?.size) return [];
            const matches: SectionMatch[] = [];
            for (const [candidateKey, { vector, section }] of documents) {
                if (candidateKey === key) continue;
                let score = 0;
                for (const [topic, weight] of source) score += weight * (vector.get(topic) ?? 0);
                if (score > 0) matches.push({ key: candidateKey, score: Math.min(score, 1), section });
            }
            return matches.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
        },
    };
}
