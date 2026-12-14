import React from 'react';
import type { Terminology } from '../interfaces';
import type { LegendItem } from '../tour/scene';
import { plainText } from '../tour/terminology';

interface Props {
    entries: readonly LegendItem[];
    terminology?: Terminology;
}

export default function TourFocusLegend({ entries, terminology }: Props) {
    if (!entries.length) return null;
    return (
        <ul className="tour-focus-legend" aria-label="Slide color key">
            {entries.map(({ label, labelTemplate, color, line }) => {
                const text = terminology && labelTemplate ? plainText(labelTemplate, terminology) : label;
                return (
                    <li key={label} title={text}>
                        <i
                            aria-hidden="true"
                            className={line ? 'line' : undefined}
                            style={{ backgroundColor: color }}
                        />
                        <span>{text}</span>
                    </li>
                );
            })}
        </ul>
    );
}
