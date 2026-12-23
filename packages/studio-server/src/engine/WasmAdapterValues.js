function serializeJsonPinValue(type, value, label, direction, maxBytes = Infinity) {
  const valid = type === 'array'
    ? Array.isArray(value)
    : value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!valid) throw new TypeError(`${direction} “${label}” must be a JSON ${type}.`);

  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new TypeError(`${direction} “${label}” must be JSON serializable.`);
  }
  if (serialized === undefined) throw new TypeError(`${direction} “${label}” must be JSON serializable.`);
  if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
    throw new TypeError(`${direction} “${label}” exceeds the ${maxBytes.toLocaleString()} byte limit.`);
  }
  return JSON.parse(serialized);
}
//
export function validateWasmAdapterPinDefault(pin) {
  if (pin.defaultValue === undefined || !['array', 'object'].includes(pin.type)) return;
  serializeJsonPinValue(pin.type, pin.defaultValue, pin.label, 'Default value');
}

export function normalizeWasmAdapterInput(pin, value, maxBytes) {
  if (pin.type === 'string') {
    const normalized = String(value ?? '');
    if (Buffer.byteLength(normalized, 'utf8') > maxBytes) {
      throw new TypeError(`Input “${pin.label}” exceeds the adapter's ${maxBytes.toLocaleString()} byte limit.`);
    }
    return normalized;
  }
  if (pin.type === 'number') {
    const normalized = Number(value);
    if (!Number.isFinite(normalized)) throw new TypeError(`Input “${pin.label}” must be a finite number.`);
    return normalized;
  }
  if (pin.type === 'boolean') return Boolean(value);
  if (pin.type === 'array' || pin.type === 'object') {
    return serializeJsonPinValue(pin.type, value, pin.label, 'Input', maxBytes);
  }
  return value;
}

export function validateWasmAdapterOutput(pin, value, maxBytes) {
  if (pin.type === 'string') {
    if (typeof value !== 'string') throw new TypeError(`Adapter returned a non-text value for output “${pin.label}”.`);
    if (Buffer.byteLength(value, 'utf8') > maxBytes) {
      throw new TypeError(`Output “${pin.label}” exceeds the adapter's ${maxBytes.toLocaleString()} byte limit.`);
    }
    return value;
  }
  if (pin.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`Adapter returned an invalid number for output “${pin.label}”.`);
    return value;
  }
  if (pin.type === 'boolean') {
    if (typeof value !== 'boolean') throw new TypeError(`Adapter returned an invalid boolean for output “${pin.label}”.`);
    return value;
  }
  if (pin.type === 'array' || pin.type === 'object') {
    return serializeJsonPinValue(pin.type, value, pin.label, 'Output', maxBytes);
  }
  return value;
}
