import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { clampValue } from '../../../../utils/range.js';
import { stepRange } from './stepRange.js';

export default function useSlider({
  value, defaultValue, min, max, step, values, disabled, vertical = false,
  onChange, onCommit, onCancel,
  'aria-label': label, 'aria-valuetext': valueText, 'aria-description': description,
  'aria-describedby': describedBy, 'aria-labelledby': labelledBy,
}) {
  const thumb = useRef(null);
  const drag = useRef(null);
  const [preview, setPreview] = useState(null);
  const [local, setLocal] = useState(defaultValue);
  const observed = value === undefined ? local : value;
  const valid = Number.isFinite(min) && Number.isFinite(max) && max > min &&
    Number.isFinite(max - min) && Number.isFinite(observed) &&
    (values ? values.length > 1 : Number.isFinite(step) && step > 0);
  const blocked = disabled || !valid;
  const { count, snap, keyValue } = stepRange(min, max, step, values);
  const current = valid ? clampValue(preview ?? observed, min, max) : min;
  const fraction = valid ? (current - min) / (max - min) : 0;

  // A live-only consumer already applied the preview. A committing consumer
  // owns its draft and can drop it without writing a device command.
  function cancel() {
    const gesture = drag.current;
    if (!gesture) return;
    drag.current = null;
    setPreview(null);
    if (gesture.input.hasPointerCapture?.(gesture.id)) gesture.input.releasePointerCapture(gesture.id);
    if (!onCommit && !blocked && gesture.last !== gesture.start) onChange?.(gesture.start);
    onCancel?.();
  }

  const cancelGesture = useEffectEvent(cancel);
  useEffect(() => {
    if (blocked) cancelGesture();
    return () => cancelGesture();
  }, [blocked, min, max, step, vertical]);

  function commit(next) {
    if (value === undefined) setLocal(next);
    onCommit?.(next);
  }

  function change(next) {
    if (blocked || next === current || drag.current) return;
    onChange?.(next);
    commit(next);
  }

  function keyDown(event) {
    if (blocked || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && drag.current) {
      event.preventDefault();
      cancel();
      return;
    }
    const next = keyValue(event.key, current);
    if (next == null) return;
    event.preventDefault();
    change(next);
  }

  function move(event) {
    const gesture = drag.current;
    if (blocked || !gesture || event.pointerId !== gesture.id) return;
    const point = vertical ? event.clientY : event.clientX;
    const position = (point - gesture.origin) / gesture.travel;
    const next = snap(min + (vertical ? 1 - position : position) * (max - min));
    if (next === gesture.last) return;
    gesture.last = next;
    setPreview(next);
    onChange?.(next);
  }

  function start(event) {
    if (blocked || drag.current || event.button !== 0 || event.isPrimary === false) return;
    const input = event.currentTarget;
    // The visual rail can be inset from the full-size native hit target.
    const track = thumb.current.parentElement.getBoundingClientRect();
    const knob = thumb.current.getBoundingClientRect();
    const size = vertical ? knob.height : knob.width;
    const travel = (vertical ? track.height : track.width) - size;
    if (travel <= 0) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
    const point = vertical ? event.clientY : event.clientX;
    const offset = point - (vertical ? knob.top : knob.left);
    const grabbed = offset >= 0 && offset <= size;
    const origin = (vertical ? track.top : track.left) + (grabbed ? offset : size / 2);
    drag.current = { id: event.pointerId, input, origin, travel, start: current, last: current };
    setPreview(current);
    if (!grabbed) move(event);
  }

  function finish(event) {
    const gesture = drag.current;
    if (blocked || !gesture || event.pointerId !== gesture.id) return;
    move(event);
    drag.current = null;
    setPreview(null);
    if (gesture.last !== gesture.start) commit(gesture.last);
    else onCancel?.();
  }

  function interrupt(event) {
    if (event.pointerId === drag.current?.id) cancel();
  }

  return {
    fraction, thumb,
    inputProps: {
      type: 'range', min, max, value: current, disabled: blocked,
      step: !values && Number.isInteger(count) && snap(current) === current ? step : 'any',
      'aria-label': label, 'aria-labelledby': labelledBy, 'aria-describedby': describedBy,
      'aria-description': description, 'aria-valuetext': valueText,
      'aria-orientation': vertical ? 'vertical' : 'horizontal',
      'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': current,
      onChange: event => change(snap(event.currentTarget.valueAsNumber)),
      onKeyDown: keyDown, onBlur: cancel,
      onPointerDown: start, onPointerMove: move, onPointerUp: finish,
      onPointerCancel: interrupt, onLostPointerCapture: interrupt,
    },
  };
}
