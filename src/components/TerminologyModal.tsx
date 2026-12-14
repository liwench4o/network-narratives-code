import React from 'react';
import { Button, Input, Modal } from 'antd';
import { termKeys, type TermKey, type Terminology } from '../interfaces';
import type { ExampleSource } from '../data/examples';
import { copy, defaultTerminology, normalizeTerminology, noun, plainText, termText } from '../tour/terminology';
import '../css/TerminologyModal.css';

interface Props {
    dataset?: ExampleSource;
    nodeCount: number;
    firstName?: string;
    terminology: Terminology;
    onConfirm(terms: Terminology): void;
    onCancel(): void;
    onBack(): void;
}

/** Mounted for a single editing session so typing never invalidates the underlying tour. */
export default class TerminologyModal extends React.Component<Props, { draft: Terminology }> {
    state = { draft: this.props.terminology };

    private update(key: TermKey, value: string, plural = false) {
        this.setState(({ draft }) => ({
            draft: plural ? { ...draft, plurals: { ...draft.plurals, [key]: value } } : { ...draft, [key]: value },
        }));
    }

    private confirm = () => this.props.onConfirm(normalizeTerminology(this.state.draft));

    render() {
        const { dataset, nodeCount, firstName } = this.props;
        const { draft } = this.state;
        const preview = plainText(
            copy`This network contains ${nodeCount.toLocaleString('en-US')} ${noun('node', nodeCount)}.${
                firstName ? copy` The first node is ${firstName}.` : ''
            } ${
                dataset?.format === 'event-list'
                    ? copy`Compare links in this subgraph.`
                    : copy`Compare weights across links in this subgraph.`
            }`,
            normalizeTerminology(draft),
        );
        const automatic = { ...draft, plurals: undefined };
        return (
            <Modal
                title="Terminology customization"
                className="terminology-modal"
                width={580}
                centered
                open
                onOk={this.confirm}
                onCancel={this.props.onCancel}
                footer={[
                    <Button key="reset" type="link" onClick={() => this.setState({ draft: defaultTerminology })}>
                        Reset to defaults
                    </Button>,
                    <Button key="back" onClick={this.props.onBack}>
                        Back
                    </Button>,
                    <Button key="confirm" type="primary" onClick={this.confirm}>
                        Confirm
                    </Button>,
                ]}>
                <div className="terminology-dataset">
                    <strong>{dataset?.label}</strong>
                    {dataset?.terminology && (
                        <Button
                            size="small"
                            onClick={() => this.setState({ draft: normalizeTerminology(dataset.terminology) })}>
                            Use dataset terms
                        </Button>
                    )}
                </div>
                <p>Use singular nouns. Leave a plural blank to use the suggested form.</p>
                <div className="terminology-fields">
                    <strong>Concept</strong>
                    <strong>Singular</strong>
                    <strong>Plural</strong>
                    {termKeys.map((key) => (
                        <React.Fragment key={key}>
                            <label htmlFor={'term-' + key}>{key}</label>
                            <Input
                                id={'term-' + key}
                                aria-label={key + ' singular'}
                                value={draft[key]}
                                placeholder={key}
                                onChange={(event) => this.update(key, event.target.value)}
                            />
                            <Input
                                id={'term-' + key + '-plural'}
                                aria-label={key + ' plural'}
                                value={draft.plurals?.[key] ?? ''}
                                placeholder={termText(automatic, key, 2)}
                                onChange={(event) => this.update(key, event.target.value, true)}
                            />
                        </React.Fragment>
                    ))}
                </div>
                <div className="terminology-preview">
                    <strong>Preview</strong>
                    <div aria-live="polite">{preview}</div>
                </div>
                <div className="terminology-note">Confirm saves these terms for this dataset in this browser.</div>
            </Modal>
        );
    }
}
