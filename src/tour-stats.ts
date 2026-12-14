interface Page {
    section: string;
    slide: string;
    kind: 'main' | 'slide-extension' | 'section-extension';
}

interface Visit {
    order: number;
    durationMs: number;
}

interface Selection {
    dataset: string;
    tour: string;
    pages: Page[];
    index: number;
}

interface Run {
    dataset: string;
    tour: string;
    startedAt: string;
    status: 'in_progress' | 'completed' | 'interrupted';
    available: Set<string>;
    slides: Map<string, Page & { visits: Visit[] }>;
    visitCount: number;
}

const pageKey = ({ section, slide }: Page) => JSON.stringify([section, slide]);
const nowMs = () => Math.round(performance.now());
const round = (n: number) => Number(n.toFixed(2));

/** One session belongs to one mounted app. */
export class TourStats {
    private readonly sessionStartedAt = new Date().toISOString();
    private readonly runs: Run[] = [];
    private run?: Run;
    private currentKey?: string;
    private currentVisit?: Visit;
    private since?: number;
    private pending?: Selection;

    /** Navigation can happen in a hidden tab. Wait for the selected page to become visible. */
    select(selection: Selection) {
        this.pending = selection.pages[selection.index] ? selection : undefined;
        if (!this.pending) {
            this.stopVisit();
            this.currentKey = undefined;
        }
    }

    setVisible(visible: boolean) {
        if (!visible) {
            this.pause();
            return;
        }
        if (this.pending) {
            this.show(this.pending);
            this.pending = undefined;
        }
        if (this.currentVisit && this.since === undefined) this.since = nowMs();
    }

    private show({ dataset, tour, pages, index }: Selection) {
        const page = pages[index];
        if (this.run && (this.run.dataset !== dataset || this.run.tour !== tour)) this.leave();
        if (!this.run) {
            this.run = {
                dataset,
                tour,
                startedAt: new Date().toISOString(),
                status: 'in_progress',
                available: new Set(),
                slides: new Map(),
                visitCount: 0,
            };
            this.runs.push(this.run);
        }
        const run = this.run;
        // Use the union of navigable pages, even if a filter later removes a visited page.
        for (const item of pages) run.available.add(pageKey(item));
        const key = pageKey(page);
        if (this.currentKey === key) return;

        const now = nowMs();
        this.stopVisit(now);
        const slide = run.slides.get(key) ?? { ...page, visits: [] };
        const visit = { order: ++run.visitCount, durationMs: 0 };
        slide.visits.push(visit);
        run.slides.set(key, slide);
        this.currentKey = key;
        this.currentVisit = visit;
        this.since = now;
    }

    private pause(now = nowMs()) {
        if (this.currentVisit && this.since !== undefined) {
            this.currentVisit.durationMs += now - this.since;
            this.since = undefined;
        }
    }

    private stopVisit(now = nowMs()) {
        this.pause(now);
        this.currentVisit = undefined;
        this.pending = undefined;
    }

    complete() {
        this.stopVisit();
        // Keep the final key so another Next or an outline refresh cannot restart its timer.
        if (this.run) this.run.status = 'completed';
    }

    leave() {
        this.stopVisit();
        this.currentKey = undefined;
        if (this.run?.status === 'in_progress') this.run.status = 'interrupted';
        this.run = undefined;
    }

    /** Project the open interval at one instant without changing the recorded visits. */
    snapshot() {
        const now = nowMs();
        const durations: number[] = [];
        const tours = this.runs.map((run, index) => {
            let durationMs = 0;
            const slides = Array.from(run.slides.values(), ({ section, slide, kind, visits: recorded }) => {
                let total = 0;
                const visits = recorded.map((visit) => {
                    const extra = visit === this.currentVisit && this.since !== undefined ? now - this.since : 0;
                    const elapsed = visit.durationMs + extra;
                    durations.push(elapsed);
                    total += elapsed;
                    return { order: visit.order, durationMs: elapsed };
                });
                durationMs += total;
                return {
                    section,
                    slide,
                    kind,
                    visitCount: visits.length,
                    durationMs: total,
                    averageVisitMs: round(total / visits.length),
                    visits,
                };
            });
            return {
                run: index + 1,
                dataset: run.dataset,
                tour: run.tour,
                startedAt: run.startedAt,
                status: run.status,
                openVisitOrder: run === this.run && this.currentVisit ? this.currentVisit.order : null,
                durationMs,
                visitCount: run.visitCount,
                uniqueSlides: slides.length,
                availableSlides: run.available.size,
                coveragePercent: round((100 * slides.length) / run.available.size),
                slides,
            };
        });
        const durationMs = tours.reduce((sum, tour) => sum + tour.durationMs, 0);
        const uniqueSlides = tours.reduce((sum, tour) => sum + tour.uniqueSlides, 0);
        durations.sort((a, b) => a - b);
        const count = durations.length;
        const middle = Math.floor(count / 2);
        return {
            schemaVersion: 1,
            sessionStartedAt: this.sessionStartedAt,
            exportedAt: new Date().toISOString(),
            summary: {
                toursStarted: tours.length,
                toursCompleted: tours.filter((tour) => tour.status === 'completed').length,
                durationMs,
                visitCount: count,
                uniqueSlides,
                revisitCount: count - uniqueSlides,
                averageVisitMs: count ? round(durationMs / count) : null,
                medianVisitMs: count ? (durations[middle] + durations[count - 1 - middle]) / 2 : null,
            },
            tours,
        };
    }
}
