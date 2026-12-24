import { Component } from 'react';

export default class ControlErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) {
    this.props.onError?.({ code: 'CONTROL_RENDER_FAILED', nodeId: this.props.nodeId, message: error.message, componentStack: info.componentStack });
  }
  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    return this.state.failed
      ? <div role="alert">{this.props.label || 'Control'}: 제어를 사용할 수 없습니다 / Control unavailable</div>
      : this.props.children;
  }
}
