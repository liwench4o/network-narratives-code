import React from 'react';
import { Layout } from 'antd';
import { Resizable, ResizeCallbackData } from 'react-resizable';
import PanelConfiguration, { PanelConfigurationProps } from './PanelConfiguration';

const { Sider } = Layout;

interface ConfigurationResizableProps extends PanelConfigurationProps {
    width: number;
    onWidthCommit(width: number): void;
}

interface ConfigurationResizableState {
    width: number;
}

/** Keeps high-frequency panel width updates out of the application root. */
class ConfigurationResizable extends React.Component<ConfigurationResizableProps, ConfigurationResizableState> {
    private isResizing = false;
    private pendingWidth?: number;

    constructor(props: ConfigurationResizableProps) {
        super(props);
        this.state = { width: props.width };
    }

    componentDidUpdate(previousProps: ConfigurationResizableProps) {
        if (!this.isResizing && previousProps.width !== this.props.width && this.props.width !== this.state.width) {
            this.setState({ width: this.props.width });
        }
    }

    private handleResizeStart = () => {
        this.isResizing = true;
        this.pendingWidth = this.state.width;
    };

    private handleResize = (_event: React.SyntheticEvent, { size }: ResizeCallbackData) => {
        this.pendingWidth = size.width;
        this.setState({ width: size.width });
    };

    private handleResizeStop = () => {
        this.isResizing = false;
        const width = this.pendingWidth ?? this.state.width;
        this.pendingWidth = undefined;
        this.setState({ width });
        this.props.onWidthCommit(width);
    };

    render() {
        const { width, onWidthCommit: _onWidthCommit, ...panelProps } = this.props;

        return (
            <Resizable
                height={0}
                resizeHandles={['e']}
                width={this.state.width}
                handle={
                    <span
                        className="react-resizable-handle sider-handle"
                        onClick={(event) => {
                            event.stopPropagation();
                        }}
                    />
                }
                minConstraints={[400, 10]}
                maxConstraints={[700, Infinity]}
                onResizeStart={this.handleResizeStart}
                onResize={this.handleResize}
                onResizeStop={this.handleResizeStop}>
                <Sider id="layout-sider" width={this.state.width}>
                    <PanelConfiguration {...panelProps} />
                </Sider>
            </Resizable>
        );
    }
}

export default ConfigurationResizable;
