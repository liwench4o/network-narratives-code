import React from 'react';
import { Button, Tooltip } from 'antd';
import { BranchesOutlined, ClearOutlined, UndoOutlined } from '@ant-design/icons';
import type { Terminology } from '../interfaces';
import { copy, plainText } from '../tour/terminology';

export interface PathControlsProps {
    terminology?: Terminology;
    active: boolean;
    nodeIds: string[];
    nodeLabels?: string[];
    directed?: boolean;
    valid?: boolean;
    onToggle(): void;
    onClear(target: 'undo' | 'path'): void;
}

export default function PathControls({
    terminology,
    active,
    nodeIds,
    nodeLabels,
    directed,
    valid,
    onToggle,
    onClear,
}: PathControlsProps) {
    const enterLabel = nodeIds.length ? 'Edit path' : 'Build a path';
    const exitLabel = nodeIds.length >= 2 && valid !== false ? 'Finish path' : 'Exit path mode';
    const label = active ? exitLabel : enterLabel;
    const showEditActions = active && nodeIds.length > 0;
    const path = nodeIds.map((id, index) => nodeLabels?.[index]?.trim() || id).join(' → ');
    const hint = plainText(
        directed ? copy`Each step follows an outgoing link.` : copy`Select connected nodes in order.`,
        terminology,
    );
    const undoLabel = plainText(copy`Undo last node`, terminology);

    return (
        <div className="canvas-path-controls" role="group" aria-label="Path controls">
            <Tooltip
                placement="left"
                align={showEditActions ? { offset: [-72, 0] } : undefined}
                trigger={['hover', 'focus']}
                title={
                    <>
                        <strong>{label}</strong>
                        {path && <div>{path}</div>}
                        {nodeIds.length < 2 && <div>{hint}</div>}
                        {nodeIds.length >= 2 && valid === false && <div>Check your path or adjust the filters.</div>}
                    </>
                }>
                <Button
                    className={`map-selection-button ${active ? 'is-active' : ''}`}
                    aria-label={label}
                    aria-pressed={active}
                    icon={<BranchesOutlined />}
                    onClick={onToggle}
                />
            </Tooltip>
            {showEditActions && (
                <div className="path-edit-actions">
                    <Tooltip title={undoLabel} placement="top" trigger={['hover', 'focus']}>
                        <Button
                            className="map-selection-button"
                            aria-label={undoLabel}
                            icon={<UndoOutlined />}
                            onClick={() => onClear('undo')}
                        />
                    </Tooltip>
                    <Tooltip title="Clear path" placement="top" trigger={['hover', 'focus']}>
                        <Button
                            className="map-selection-button"
                            aria-label="Clear path"
                            icon={<ClearOutlined />}
                            onClick={() => onClear('path')}
                        />
                    </Tooltip>
                </div>
            )}
        </div>
    );
}
