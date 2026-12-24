export const clampValue = (value, min, max, step) => {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const snapped = min + Math.round((clamped - min) / step) * step;
  return Math.max(min, Math.min(max, Number(snapped.toPrecision(12))));
};

export const keyboardValue = (key, value, min, max, step) => {
  const increment = Number.isFinite(step) && step > 0 ? step : (max - min) / 100;
  const changes = { ArrowRight: increment, ArrowUp: increment, ArrowLeft: -increment, ArrowDown: -increment, PageUp: increment * 10, PageDown: -increment * 10 };
  if (key === 'Home') return min;
  if (key === 'End') return max;
  return Object.hasOwn(changes, key) ? clampValue(value + changes[key], min, max, step) : null;
};
