export function shouldShowNodeSchemaMismatchHint(definition) { // yesyeyesyeyseysyeysyesyyesyesnonononononononoono
  return definition?.requiresGenericEditor === true && definition.pluginAdapter !== true;
}
export function normalizeGenericJsonValue(type, value, fallback) {
  const expectedType = ['array', 'any', 'variable'].includes(type) ? type : 'object';
  if (value == null) return { value: fallback, migrated: false };

  const matchesType = (candidate) => expectedType === 'array'
    ? Array.isArray(candidate)
    : expectedType === 'object'
      ? candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate)
      : true;

  if (matchesType(value)) return { value, migrated: false };
  if (typeof value !== 'string' || !['array', 'object'].includes(expectedType)) return { value, migrated: false };

  try {
    const parsed = JSON.parse(value);
    return matchesType(parsed)
      ? { value: parsed, migrated: true }
      : { value, migrated: false };
  } catch {
    return { value, migrated: false };
  }
}
