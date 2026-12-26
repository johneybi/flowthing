import { Component, useMemo } from 'react';
import '../../design-system/foundations/primitives.css';
import { compileDeviceSpec } from './compileDeviceSpec.js';
import { createCommandRuntime } from './commandRuntime.js';
import DevicePanel from './DevicePanel.jsx';

// Creating a session is inert. Only a user gesture can initiate a local command.
class Session extends Component {
  state = { values: this.props.compiled.initial, feedback: null };
  runtime = this.createRuntime();

  createRuntime() {
    const { spec, blueprint } = this.props.compiled;
    return createCommandRuntime({
      trustedSpec: spec, blueprint,
      onEvent: event => {
        if (event.values) this.setState({ values: event.values });
        this.props.onEvent?.(event);
      },
    });
  }

  componentDidMount() {
    // StrictMode can mount the same instance again after testing cleanup.
    this.runtime ??= this.createRuntime();
  }

  componentWillUnmount() {
    this.runtime.dispose();
    this.runtime = null;
  }

  async dispatch(command) {
    const id = command.capabilityId;
    this.setState({ feedback: { id, status: 'pending', message: '변경 중' } });
    const session = this.runtime;
    const result = await session.dispatch(command);
    if (this.runtime !== session) return;
    this.setState({ feedback: {
      id, status: result.status,
      message: result.status === 'failed' ? result.message : '',
    } });
  }

  render() {
    const { spec, groups, screen } = this.props.compiled;
    return <DevicePanel spec={spec} groups={groups} screen={screen} values={this.state.values}
      staleIds={this.runtime.getStaleIds()}
      disabledReason={id => this.runtime.disabledReason(id)}
      onChange={(capabilityId, value) => this.dispatch({ type: 'set', capabilityId, value })}
      onAction={capabilityId => this.dispatch({ type: 'invoke', capabilityId })} feedback={this.state.feedback} />;
  }
}

export default function DeviceView({ spec, blueprint, onEvent }) {
  const compiled = useMemo(() => compileDeviceSpec(spec, blueprint), [spec, blueprint]);
  return <Session key={JSON.stringify(compiled.spec)} compiled={compiled} onEvent={onEvent} />;
}
