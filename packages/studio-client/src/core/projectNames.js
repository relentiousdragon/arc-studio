export function normalizeProjectName(name) {
  return String(name || '').normalize('NFKC').trim().toLowerCase();
}

export function suggestAvailableProjectName(name, existingNames = [], maxLength = 64) {
  const truncate = (value, limit) => {
    let result = '';
    for (const character of value) {
      if (result.length + character.length > limit) break;
      result += character;
    }
    return result;
  };
  const base = truncate(String(name || '').trim(), maxLength);
  const existing = new Set(existingNames.map(normalizeProjectName));
  if (!existing.has(normalizeProjectName(base))) return base;

  for (let number = 2; number < 10000; number += 1) {
    const suffix = ` (${number})`;
    const stem = truncate(base, maxLength - suffix.length);
    const candidate = `${stem}${suffix}`;
    if (!existing.has(normalizeProjectName(candidate))) return candidate;
  }

  return base;
}
