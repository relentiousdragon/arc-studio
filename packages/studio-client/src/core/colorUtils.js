function toHex(value) {
  return Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0');
}
//
export function normalizeColorForPicker(value, alpha = false) {
  const input = String(value || '').trim();
  let channels = null;
  let alphaChannel = null;
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(input);

  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) digits = [...digits].map((digit) => `${digit}${digit}`).join('');
    channels = [0, 2, 4].map((index) => Number.parseInt(digits.slice(index, index + 2), 16));
    if (digits.length === 8) alphaChannel = Number.parseInt(digits.slice(6, 8), 16);
  } else {
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(input);
    if (rgb) {
      channels = rgb.slice(1, 4).map(Number);
      if (rgb[4] !== undefined) alphaChannel = Math.round(Math.min(1, Math.max(0, Number(rgb[4]))) * 255);
      if (channels.some((channel) => channel > 255) || (rgb[4] !== undefined && !Number.isFinite(Number(rgb[4])))) channels = null;
    }
  }

  if (!channels) return alpha ? '#000000FF' : '#000000';
  const color = `#${channels.map(toHex).join('')}`;
  if (!alpha) return color.toUpperCase();
  return `${color}${toHex(alphaChannel ?? 255)}`.toUpperCase();
}
