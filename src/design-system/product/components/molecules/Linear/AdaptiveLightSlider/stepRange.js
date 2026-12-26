import { clampValue, keyboardValue } from '../../../../utils/range.js';

function decimalPlaces(number) {
  const [mantissa, exponent = 0] = String(number).split('e');
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

// Find the display index between two consecutive native device levels.
function displayIndex(values, value) {
  let low = 0;
  let high = values.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (values[mid] < value) low = mid;
    else high = mid;
  }
  return low + (value - values[low]) / (values[high] - values[low]);
}

// Do the step arithmetic on integers, including across zero, then return a
// number in the original units. A partial last step still reaches max.
export function stepRange(min, max, step, values) {
  const scale = 10 ** Math.max(decimalPlaces(min), decimalPlaces(max), decimalPlaces(step));
  const start = Math.round(min * scale);
  const increment = Math.round(step * scale);
  const count = values ? values.length - 1 : (Math.round(max * scale) - start) / increment;
  const last = Math.ceil(count);

  function at(index) {
    if (values) return values[index];
    if (index <= 0) return min;
    if (index >= last) return max;
    return (start + index * increment) / scale;
  }

  function indexOf(value) {
    const observed = clampValue(value, min, max);
    if (values) return displayIndex(values, observed);
    // 1.15 * 100 can be just below 115. Preserve fractional track positions,
    // but recover the exact integer when it round-trips to the observed value.
    const scaled = observed * scale;
    const integer = Math.round(scaled);
    return ((integer / scale === observed ? integer : scaled) - start) / increment;
  }

  function snap(value) {
    const index = indexOf(value);
    // The final interval can be shorter than a full step.
    return index >= (last - 1 + count) / 2 ? max : at(Math.round(index));
  }

  function keyValue(key, value) {
    const index = indexOf(value);
    const from = ['ArrowDown', 'ArrowLeft', 'PageDown'].includes(key)
      ? Math.ceil(index) : Math.floor(index);
    if (last > 200 && (key === 'PageUp' || key === 'PageDown')) {
      const jump = Math.round(last / 10) * (key === 'PageUp' ? 1 : -1);
      return at(clampValue(from + jump, 0, last));
    }
    const next = keyboardValue(key, from, 0, last, 1);
    return next == null ? null : at(next);
  }

  return { count, snap, keyValue };
}
