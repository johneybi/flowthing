import { Component } from 'react';
import '../../design-system/foundations/primitives.css';
import DevicePanel from './DevicePanel.jsx';
import { compileLiveSpec, livePanelState, trackObservations } from './livePanelState.js';

class LiveSession extends Component {
  // The runtime detaches every snapshot. Only a new device or capability
  // revision starts a new layout and observation history.
  state = { compiled: compileLiveSpec(this.props.device.spec) };

  static getDerivedStateFromProps({ device }, { compiled, history }) {
    if (!compiled) return null;
    return { history: trackObservations(compiled.groups, device.values, history, device.observedAt) };
  }

  render() {
    const { compiled, history } = this.state;
    if (!compiled) return <p role="alert">기기 화면을 구성할 수 없습니다.</p>;
    return <DevicePanel {...livePanelState({ ...this.props, compiled }, history.stale)} />;
  }
}

export default function LiveDeviceView({ snapshot, deviceId, dispatch }) {
  const device = snapshot?.devices.find(item => item.id === deviceId);
  if (!device) return <p role="status">기기를 찾을 수 없습니다.</p>;
  return <LiveSession key={JSON.stringify([device.id, device.revision])}
    snapshot={snapshot} device={device} dispatch={dispatch} />;
}
