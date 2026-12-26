// Helper to get presentable color from Kelvin (Linear interpolation)
export const getVisualColorFromTemp = (kelvin) => {
    // Clamp range
    const minK = 3000;
    const maxK = 6000;
    const k = Math.min(Math.max(kelvin, minK), maxK);

    // Normalize 0.0 - 1.0
    const t = (k - minK) / (maxK - minK);

    // Warm (3000K) - Soft Warm White
    const startColor = { r: 255, g: 200, b: 140 }; // Much softer yellow-orange
    // Cool (6000K) - Bright Cool White (Cyan/Blue tint, no Purple)
    const endColor = { r: 235, g: 250, b: 255 };

    const r = Math.round(startColor.r + (endColor.r - startColor.r) * t);
    const g = Math.round(startColor.g + (endColor.g - startColor.g) * t);
    const b = Math.round(startColor.b + (endColor.b - startColor.b) * t);

    return `rgb(${r}, ${g}, ${b})`;
};

// Helper to dim RGB color
export const dimRgb = (rgbString, factor = 0.6) => {
    const match = rgbString.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
    if (!match) return rgbString;

    const [, r, g, b] = match;
    const dim = (val) => Math.round(val * factor);

    return `rgb(${dim(r)}, ${dim(g)}, ${dim(b)})`;
};

// A visual indication only. Color coordinates sent to the device are untouched.
export function tintFromHue(degrees, saturation) {
  const h = ((degrees % 360) + 360) % 360 / 60;
  const channel = offset => {
    const k = (offset + h) % 6;
    return Math.round(255 * (1 - saturation / 100 * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return 'rgb(' + [5, 3, 1].map(channel).join(', ') + ')';
}
