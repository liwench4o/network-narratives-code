import React from 'react';

export function elements(node: React.ReactNode): React.ReactElement[] {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!React.isValidElement(node)) return [];
    return [node, ...elements(node.props.children)];
}
