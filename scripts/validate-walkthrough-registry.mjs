import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const walkthroughDir = path.join(root, 'assets', 'walkthroughs');

const expectedTours = [
    ['network-overview', 'overall', 14],
    ['subgraph-overview', 'subgraph', 16],
    ['community-exploration', 'overall', 7],
    ['centrality-exploration', 'overall', 8],
    ['two-subgraphs-comparison', 'two-subgraphs', 13],
    ['two-nodes-comparison', 'two-nodes', 7],
    ['ego-network-analysis', 'one-node', 14],
    ['possible-paths-between-two-nodes', 'two-nodes', 6],
    ['follow-a-path', 'path', 7],
    ['temporal-network-exploration', 'temporal', 13],
];
const expectedNames = expectedTours.map(([name]) => name);
const expectedTypes = new Map(expectedTours.map(([name, type]) => [name, type]));
const expectedCounts = new Map(expectedTours.map(([name, , count]) => [name, count]));
const validSlideRequirements = new Set([
    'nodes',
    'links',
    'directed-links',
    'meaningful-link-weights',
    'time',
    'node-geography',
    'density',
    'degree',
    'clusterable',
]);
const validSlideTopics = new Set([
    'geography',
    'statistics',
    'weight',
    'density',
    'connectivity',
    'outliers',
    'node-neighbors',
    'overview',
    'nodes',
    'links',
    'temporal',
]);
const errors = [];

function readJson(file, label) {
    if (!fs.existsSync(file)) {
        errors.push(`${label}: missing file ${path.relative(root, file)}`);
        return undefined;
    }
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        errors.push(`${label}: invalid JSON (${error.message})`);
        return undefined;
    }
}

function validateRegistry(list, label) {
    if (!Array.isArray(list)) {
        errors.push(`${label}: expected an array`);
        return [];
    }
    const names = list.map((item) => item && item.name);
    const duplicateNames = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
    if (duplicateNames.length) errors.push(`${label}: duplicate tour names ${duplicateNames.join(', ')}`);
    if (names.length !== expectedNames.length) {
        errors.push(`${label}: expected ${expectedNames.length} tours, found ${names.length}`);
    }
    if (names.join('|') !== expectedNames.join('|')) {
        errors.push(`${label}: tour order/names must be ${expectedNames.join(', ')}`);
    }
    for (const [index, item] of list.entries()) {
        if (!item || typeof item !== 'object') {
            errors.push(`${label}[${index}]: expected an object`);
            continue;
        }
        for (const field of ['name', 'title', 'type', 'abstract']) {
            if (typeof item[field] !== 'string' || item[field].trim() === '') {
                errors.push(`${label}[${index}]: missing non-empty ${field}`);
            }
        }
        if (item.name && expectedTypes.has(item.name) && item.type !== expectedTypes.get(item.name)) {
            errors.push(
                `${label}:${item.name}: type ${JSON.stringify(item.type)} does not match ${expectedTypes.get(
                    item.name,
                )}`,
            );
        }
    }
    return list;
}

const registry = validateRegistry(
    readJson(path.join(walkthroughDir, 'walkthrough-list.json'), 'walkthrough-list.json'),
    'walkthrough-list.json',
);

const registeredSections = new Map();

function validateTour(name, type, slideCount) {
    const file = path.join(walkthroughDir, `${name}.json`);
    const data = readJson(file, `${name}.json`);
    if (!data) return [];
    if (data.name !== name) errors.push(`${name}: JSON name is ${JSON.stringify(data.name)}`);
    if (data.walkthrough !== 'walkthrough') errors.push(`${name}: walkthrough must be "walkthrough"`);
    if (data.walkthroughType !== type) errors.push(`${name}: walkthroughType must be ${JSON.stringify(type)}`);
    if (!Array.isArray(data.children) || data.children.length === 0) {
        errors.push(`${name}: children must contain at least one section`);
        return [];
    }
    const slides = [];
    const slideNames = new Set();
    for (const [sectionIndex, section] of data.children.entries()) {
        if (!section || typeof section !== 'object') {
            errors.push(`${name}: section ${sectionIndex} is not an object`);
            continue;
        }
        if (typeof section.name !== 'string' || typeof section.title !== 'string') {
            errors.push(`${name}: section ${sectionIndex} requires name and title`);
        }
        const sectionId = `${name}/${section.name}`;
        if (registeredSections.has(sectionId)) errors.push(`${name}: duplicate section ID ${section.name}`);
        registeredSections.set(sectionId, section);
        if (section.walkthrough !== 'section')
            errors.push(`${name}:${section.name || sectionIndex}: walkthrough must be "section"`);
        if (!Array.isArray(section.children) || section.children.length === 0) {
            errors.push(`${name}:${section.name || sectionIndex}: children must contain slides`);
            continue;
        }
        for (const [slideIndex, slide] of section.children.entries()) {
            const location = `${name}:${section.name || sectionIndex}:${slide?.name || slideIndex}`;
            if (!slide || typeof slide !== 'object') {
                errors.push(`${location}: slide is not an object`);
                continue;
            }
            for (const field of ['name', 'title', 'scope', 'linkType', 'weightType', 'text']) {
                if (typeof slide[field] !== 'string') errors.push(`${location}: missing string field ${field}`);
            }
            if (slide.walkthrough !== 'slide') errors.push(`${location}: walkthrough must be "slide"`);
            if (!Array.isArray(slide.topic)) {
                errors.push(`${location}: topic must be an array`);
            } else {
                if (slide.topic.length === 0) errors.push(`${location}: topic must not be empty`);
                for (const topic of slide.topic) {
                    if (typeof topic !== 'string' || !validSlideTopics.has(topic)) {
                        errors.push(`${location}: unknown topic ${JSON.stringify(topic)}`);
                    }
                }
            }
            if (!Array.isArray(slide.requires)) {
                errors.push(`${location}: requires must be an array for registered slides`);
            } else {
                for (const requirement of slide.requires) {
                    if (typeof requirement !== 'string' || !validSlideRequirements.has(requirement)) {
                        errors.push(`${location}: unknown slide requirement ${JSON.stringify(requirement)}`);
                    }
                }
            }
            if (slideNames.has(slide.name)) errors.push(`${name}: duplicate slide ID ${slide.name}`);
            slideNames.add(slide.name);
            slides.push(slide);
        }
    }
    if (slides.length !== slideCount) errors.push(`${name}: expected ${slideCount} slides, found ${slides.length}`);
    return slides;
}

const allSlides = [];
for (const [name, type, count] of expectedTours) {
    const slides = validateTour(name, type, count);
    allSlides.push(...slides.map((slide) => ({ ...slide, tour: name })));
}

const library = readJson(path.join(walkthroughDir, 'library.json'), 'library.json');
const librarySlides = new Map();
if (library) {
    if (
        library.name !== 'slide-library' ||
        library.walkthrough !== 'walkthrough' ||
        library.walkthroughType !== 'library'
    ) {
        errors.push('library.json: expected the slide-library walkthrough shape');
    }
    const sections = library.children;
    if (!Array.isArray(sections) || sections.length !== 1 || sections[0]?.name !== 'all-facts') {
        errors.push('library.json: expected one all-facts section');
    }
    for (const slide of sections?.[0]?.children || []) {
        if (!slide || typeof slide.name !== 'string') {
            errors.push('library.json: every entry in all-facts must have a name');
            continue;
        }
        if (!Array.isArray(slide.requires)) {
            errors.push(`library.json:${slide.name}: requires must be an array for extension candidates`);
        } else {
            for (const requirement of slide.requires) {
                if (typeof requirement !== 'string' || !validSlideRequirements.has(requirement)) {
                    errors.push(`library.json:${slide.name}: unknown slide requirement ${JSON.stringify(requirement)}`);
                }
            }
        }
        if (!Array.isArray(slide.topic)) {
            errors.push(`library.json:${slide.name}: topic must be an array`);
        } else {
            if (slide.topic.length === 0) errors.push(`library.json:${slide.name}: topic must not be empty`);
            for (const topic of slide.topic) {
                if (typeof topic !== 'string' || !validSlideTopics.has(topic)) {
                    errors.push(`library.json:${slide.name}: unknown topic ${JSON.stringify(topic)}`);
                }
            }
        }
        if (librarySlides.has(slide.name)) errors.push(`library.json: duplicate slide ID ${slide.name}`);
        librarySlides.set(slide.name, slide);
    }
    for (const slide of allSlides) {
        const librarySlide = librarySlides.get(slide.name);
        if (!librarySlide) errors.push(`${slide.tour}:${slide.name}: missing slide-library entry`);
        if (librarySlide && Array.isArray(librarySlide.requires)) {
            const libraryRequirements = new Set(librarySlide.requires);
            const missingRequirements = (slide.requires || []).filter(
                (requirement) => !libraryRequirements.has(requirement),
            );
            if (missingRequirements.length) {
                errors.push(
                    `${slide.tour}:${
                        slide.name
                    }: slide-library entry is missing requirements ${missingRequirements.join(', ')}`,
                );
            }
        }
        // Selection-specific slides must retain their scope in the library;
        // otherwise section-extension matching could inject them into an
        // unrelated tour.
        if (
            librarySlide &&
            ['two-nodes', 'two-subgraphs', 'path'].includes(slide.scope) &&
            librarySlide.scope !== slide.scope
        ) {
            errors.push(
                `${slide.tour}:${slide.name}: library scope ${JSON.stringify(
                    librarySlide.scope,
                )} does not match ${JSON.stringify(slide.scope)}`,
            );
        }
    }
}

// Resolve forward references only after all tour sections and library slides are indexed.
function validateReferences(ids, location, targets, self, seen = new Set()) {
    if (!Array.isArray(ids)) {
        errors.push(`${location}: expected an array`);
        return;
    }
    for (const id of ids) {
        if (typeof id !== 'string' || !id.trim()) {
            errors.push(`${location}: expected a non-empty reference`);
            continue;
        }
        if (!targets.has(id)) errors.push(`${location}: unknown reference ${id}`);
        if (id === self) errors.push(`${location}: self reference ${id}`);
        if (seen.has(id)) errors.push(`${location}: duplicate reference ${id}`);
        seen.add(id);
    }
}

for (const [sectionId, { moreAbout }] of registeredSections) {
    if (moreAbout === undefined) continue;
    const location = `${sectionId}.moreAbout`;
    if (!moreAbout || typeof moreAbout !== 'object' || Array.isArray(moreAbout)) {
        errors.push(`${location}: expected an object`);
        continue;
    }
    for (const [key, ids] of Object.entries(moreAbout)) {
        const field = `${location}.${key}`;
        if (key === 'sources') {
            validateReferences(ids, field, registeredSections, sectionId);
        } else if (key === 'allow' || key === 'exclude') {
            validateReferences(ids, field, librarySlides);
        } else if (key === 'groups') {
            if (!Array.isArray(ids)) {
                errors.push(`${field}: expected an array`);
                continue;
            }
            const grouped = new Set();
            ids.forEach((group, index) => {
                const label = `${field}[${index}]`;
                if (Array.isArray(group) && !group.length) errors.push(`${label}: empty group`);
                validateReferences(group, label, librarySlides, undefined, grouped);
            });
        } else {
            errors.push(`${location}: unknown field ${key}`);
        }
    }
}
for (const slide of [...allSlides, ...librarySlides.values()]) {
    if (slide.moreAbout !== undefined) {
        const location = `${slide.tour || 'library.json'}:${slide.name}.moreAbout`;
        validateReferences(slide.moreAbout, location, librarySlides, slide.name);
    }
}

if (errors.length) {
    console.error('Walkthrough registry validation failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
} else {
    console.log(`Validated ${registry.length} tours and ${allSlides.length} slides.`);
}
