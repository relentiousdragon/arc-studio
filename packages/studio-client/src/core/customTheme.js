export const MAX_THEME_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_THEME_ICON_BYTES = 512 * 1024;
export const MAX_THEME_FONT_BYTES = 1024 * 1024;
export const MAX_THEME_LICENSE_LENGTH = 100_000;
export const MAX_THEME_SURFACE_OVERRIDES = 64;
export const DEFAULT_CUSTOM_THEME_SHADER_STRENGTH = 0.74;
export const DEFAULT_THEME_SOUND_PROFILE = Object.freeze({
  wave: 'triangle',
  clickWave: 'triangle',
  pitch: 1,
  duration: 1,
  volume: 1,
  brightness: 1,
  harmonic: 0.14,
  interval: 1
});
export const DEFAULT_THEME_CURSOR_TRAIL_PROFILE = Object.freeze({
  maxParticles: 22,
  spawnDistance: 22,
  lifetimeMs: 620,
  maxFrameRate: 30,
  horizontalDrift: 9,
  riseSpeed: 18,
  sparkleSize: 3.1,
  rotationSpeed: 1.3,
  glow: 5,
  colorTokens: Object.freeze(['splashAmbiencePrimary', 'splashAmbienceSecondary', 'accent'])
});

export const THEME_TOKEN_GROUPS = Object.freeze({
  text: Object.freeze(['text', 'textSecondary', 'muted', 'faint']),
  surfaces: Object.freeze(['page', 'chrome', 'chromeRaised', 'panel', 'panelRaised', 'panelHover', 'field', 'canvas']),
  borders: Object.freeze(['borderPrimary', 'borderSecondary', 'borderTertiary']),
  interaction: Object.freeze(['accent', 'accentStrong', 'accentSoft', 'accentSecondary', 'accentSecondarySoft', 'accentContrast', 'focusRing', 'editorSelection']),
  buttons: Object.freeze(['buttonPrimaryBackground', 'buttonPrimaryHover', 'buttonPrimaryForeground', 'buttonSecondaryBackground', 'buttonSecondaryForeground', 'buttonTertiaryForeground']),
  editor: Object.freeze(['editorBg', 'editorText', 'editorGutterText', 'editorDivider', 'editorCaret']),
  status: Object.freeze(['success', 'warning', 'danger']),
  'wires and pins': Object.freeze(['wireExec', 'pinAttachment', 'pinVariable', 'pinString', 'pinNumber', 'pinBoolean', 'pinObject', 'pinArray', 'pinEmbed']),
  effects: Object.freeze(['splashAmbiencePrimary', 'splashAmbienceSecondary', 'gridDot'])
});

export const THEME_TOKEN_KEYS = Object.freeze([...new Set(Object.values(THEME_TOKEN_GROUPS).flat())]);

const COLOR_PATTERN = /^#[\da-f]{6}(?:[\da-f]{2})?$/i;
const RGBA_PATTERN = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*((?:0?\.\d+)|1(?:\.0+)?)\s*\)$/i;
const FONT_MIME_TYPES = new Set(['font/woff2', 'font/woff', 'font/ttf', 'font/otf']);
const SOUND_WAVES = new Set(['sine', 'triangle', 'sawtooth', 'square']);
const SOUND_SETTING_KEYS = new Set(['wave', 'clickWave', 'pitch', 'duration', 'volume', 'brightness', 'harmonic', 'interval']);
const SOUND_PROFILE_KEYS = new Set([...SOUND_SETTING_KEYS, 'events']);
const SOUND_EVENT_IDS = new Set(['click', 'cut', 'success', 'error', 'warning', 'neutral']);
const CURSOR_TRAIL_PROFILE_KEYS = new Set(Object.keys(DEFAULT_THEME_CURSOR_TRAIL_PROFILE));
const SPLASH_PROFILES = new Set(['none', 'custom', 'cappuccino', 'crimson', 'neon-chiral', 'midnight', 'sunset', 'retro', 'monotone', 'kawaii']);
const LEGACY_THEME_TOKEN_KEYS = Object.freeze(['lineSoft', 'line', 'lineStrong']);
const TOKEN_SET = new Set([...THEME_TOKEN_KEYS, ...LEGACY_THEME_TOKEN_KEYS]);
const VALIDATED_DOCUMENTS = new WeakSet();
const VALIDATED_FONT_ASSETS = new WeakMap();
const VALIDATED_ICON_ASSETS = new WeakMap();
//
function assertRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
}

function assertOnlyKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new Error(`${label} contains an unsupported field.`);
  }
}

function decodeBase64(value, label, maxBytes) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes * 4 / 3) + 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(`${label} is not valid base64 data.`);
  }
  const binary = atob(value);
  if (binary.length > maxBytes) throw new Error(`${label} exceeds the size limit.`);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function validatePng(data, dimensions) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (data.length < 24 || signature.some((byte, index) => data[index] !== byte)) throw new Error('Theme icon must be a PNG image.');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width < 128 || height < 128 || width > 1024 || height > 1024 || width !== height) {
    throw new Error('Theme icon must be square and between 128 and 1024 pixels.');
  }
  if (dimensions && (dimensions.width !== width || dimensions.height !== height)) throw new Error('Theme icon dimensions do not match its image data.');
  return { width, height };
}

function validateColor(value, label) {
  if (typeof value !== 'string' || value.length > 40 || (!COLOR_PATTERN.test(value) && !RGBA_PATTERN.test(value))) {
    throw new Error(`${label} must be a hex or rgba color.`);
  }
  const rgba = RGBA_PATTERN.exec(value);
  if (rgba && rgba.slice(1, 4).some((channel) => Number(channel) > 255)) throw new Error(`${label} has an invalid color channel.`);
  return value;
}

function validateTokens(tokens, label) {
  assertRecord(tokens, label);
  assertOnlyKeys(tokens, TOKEN_SET, label);
  const validated = {};
  for (const [key, value] of Object.entries(tokens)) validated[key] = validateColor(value, `${label}.${key}`);
  return validated;
}

export function validateThemeSoundProfile(input) {
  assertRecord(input, 'Theme sound profile');
  assertOnlyKeys(input, SOUND_PROFILE_KEYS, 'Theme sound profile');
  const { events, ...settings } = input;
  const profile = validateThemeSoundSettings(settings, DEFAULT_THEME_SOUND_PROFILE, 'Theme sound profile', true);
  if (events != null) {
    assertRecord(events, 'Theme sound events');
    assertOnlyKeys(events, SOUND_EVENT_IDS, 'Theme sound events');
    profile.events = Object.fromEntries(Object.entries(events).map(([id, eventSettings]) => [
      id,
      validateThemeSoundSettings(eventSettings, DEFAULT_THEME_SOUND_PROFILE, `Theme sound ${id}`)
    ]));
  }
  return profile;
}

function validateThemeSoundSettings(input, defaults, label, includeDefaults = false) {
  assertRecord(input, label);
  assertOnlyKeys(input, SOUND_SETTING_KEYS, label);
  const profile = includeDefaults ? { ...defaults } : {};
  for (const key of ['wave', 'clickWave']) {
    if (input[key] == null) continue;
    if (!SOUND_WAVES.has(input[key])) throw new Error(`${label} ${key} is not supported.`);
    profile[key] = input[key];
  }
  const ranges = {
    pitch: [0.5, 2],
    duration: [0.5, 2],
    volume: [0, 2],
    brightness: [0.5, 2],
    harmonic: [0, 0.65],
    interval: [0.5, 2]
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (input[key] == null) continue;
    const value = input[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      throw new Error(`${label} ${key} must be between ${min} and ${max}.`);
    }
    profile[key] = value;
  }
  return profile;
}

export function validateThemeCursorTrailProfile(input) {
  assertRecord(input, 'Cursor trail profile');
  assertOnlyKeys(input, CURSOR_TRAIL_PROFILE_KEYS, 'Cursor trail profile');
  const profile = { ...DEFAULT_THEME_CURSOR_TRAIL_PROFILE };
  const ranges = {
    maxParticles: [1, 40, true],
    spawnDistance: [4, 100, false],
    lifetimeMs: [100, 1500, true],
    maxFrameRate: [12, 60, true],
    horizontalDrift: [0, 40, false],
    riseSpeed: [0, 60, false],
    sparkleSize: [1, 8, false],
    rotationSpeed: [0, 6, false],
    glow: [0, 16, false]
  };
  for (const [key, [min, max, integer]] of Object.entries(ranges)) {
    if (input[key] == null) continue;
    const value = input[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error(`Cursor trail ${key} must be ${integer ? 'an integer ' : ''}between ${min} and ${max}.`);
    }
    profile[key] = value;
  }
  if (input.colorTokens != null) {
    if (!Array.isArray(input.colorTokens) || input.colorTokens.length < 1 || input.colorTokens.length > 6
      || input.colorTokens.some((token) => !THEME_TOKEN_KEYS.includes(token))
      || new Set(input.colorTokens).size !== input.colorTokens.length) {
      throw new Error('Cursor trail colors must be one to six unique theme color tokens.');
    }
    profile.colorTokens = [...input.colorTokens];
  } else profile.colorTokens = [...DEFAULT_THEME_CURSOR_TRAIL_PROFILE.colorTokens];
  return profile;
}

export function validateThemeShaderSource(source) {
  if (typeof source !== 'string' || source.length > 12_000 || source.includes('\0')) {
    throw new Error('Theme shader source is invalid or too large.');
  }
  if (!source.trim()) return source;
  if (!/\bvoid\s+main\s*\(/.test(source)) throw new Error('Theme shader source needs a main function.');
  const executableSource = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  if (/^\s*#\s*(?:include|extension|version)\b/m.test(executableSource)) {
    throw new Error('Theme shaders cannot load external code or WebGL extensions.');
  }
  if (/\b(?:for|while|do)\b/.test(executableSource)) {
    throw new Error('Theme shaders cannot use loops. Keep shader calculations bounded.');
  }
  const stack = [];
  let lineComment = false;
  let blockComment = false;
  let quote = '';
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (character === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (character === '*' && next === '/') { blockComment = false; index += 1; }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = '';
      continue;
    }
    if (character === '/' && next === '/') { lineComment = true; index += 1; continue; }
    if (character === '/' && next === '*') { blockComment = true; index += 1; continue; }
    if (character === '"' || character === "'") { quote = character; continue; }
    if ('({['.includes(character)) stack.push(character);
    else if (')}]'.includes(character)) {
      const expected = { ')': '(', '}': '{', ']': '[' }[character];
      if (stack.pop() !== expected) throw new Error('Theme shader source has mismatched brackets.');
    }
  }
  if (blockComment || quote || stack.length) throw new Error('Theme shader source is incomplete.');
  return source;
}

export function activateCustomThemeShader(splash, source) {
  const current = splash && typeof splash === 'object' ? splash : {};
  const strength = Number.isFinite(current.strength) ? current.strength : 0;
  return {
    ...current,
    profile: 'custom',
    strength: current.profile === 'custom' || strength > 0 ? strength : DEFAULT_CUSTOM_THEME_SHADER_STRENGTH,
    source
  };
}

export function validateThemeShaderEntryPoint(source) {
  if (typeof source !== 'string' || !source.trim()) return source;
  const executableSource = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const mainFunctions = executableSource.match(/\bvoid\s+main\s*\(/g) || [];
  if (mainFunctions.length !== 1) throw new Error('Theme shaders must define exactly one main function.');
  return source;
}

export function validateThemeCreditUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f]/.test(value)) {
    throw new Error('Theme credit URL must be a valid HTTP or HTTPS address.');
  }
  const url = value.trim();
  if (!url) return '';
  let parsed;
  try { parsed = new URL(url); }
  catch { throw new Error('Theme credit URL must be a valid HTTP or HTTPS address.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error('Theme credit URL must be a valid HTTP or HTTPS address.');
  }
  return parsed.href;
}

function validateThemeCredit(input) {
  assertRecord(input, 'Theme credit');
  assertOnlyKeys(input, new Set(['text', 'linkEnabled', 'url']), 'Theme credit');
  const text = input.text == null ? '' : input.text;
  if (typeof text !== 'string' || text.length > 40 || /[\u0000-\u001f]/.test(text)) {
    throw new Error('Theme credit text must be 40 characters or fewer.');
  }
  const linkEnabled = input.linkEnabled == null ? false : input.linkEnabled;
  if (typeof linkEnabled !== 'boolean') throw new Error('Theme credit link must be enabled or disabled.');
  const url = validateThemeCreditUrl(input.url == null ? '' : input.url);
  return { text, linkEnabled, url };
}

export function validateThemeDocument(input) {
  assertRecord(input, 'Theme');
  if (VALIDATED_DOCUMENTS.has(input)) return input;
  assertOnlyKeys(input, new Set(['format', 'version', 'name', 'tokens', 'fonts', 'fontProfile', 'icon', 'splash', 'effects', 'overrides', 'sounds', 'credit']), 'Theme');
  if (input.format !== 'arc-theme' || input.version !== 1) throw new Error('Unsupported theme file format or version.');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 64 || /[\u0000-\u001f]/.test(name)) throw new Error('Theme name must be between 1 and 64 characters.');
  const fontProfiles = new Set(['default', 'cappuccino', 'crimson', 'neon-chiral', 'midnight', 'sunset', 'retro', 'monotone', 'kawaii']);
  const fontProfile = input.fontProfile == null ? 'default' : input.fontProfile;
  if (!fontProfiles.has(fontProfile)) throw new Error('Theme font profile is not supported.');
  assertRecord(input.tokens, 'Theme tokens');
  assertOnlyKeys(input.tokens, new Set(['dark', 'light']), 'Theme tokens');
  const tokens = {
    dark: validateTokens(input.tokens.dark || {}, 'Dark tokens'),
    light: validateTokens(input.tokens.light || {}, 'Light tokens')
  };

  let fonts = null;
  if (input.fonts != null) {
    assertRecord(input.fonts, 'Theme fonts');
    assertOnlyKeys(input.fonts, new Set(['data', 'mimeType', 'license']), 'Theme fonts');
    fonts = VALIDATED_FONT_ASSETS.get(input.fonts);
    if (!fonts) {
      if (!FONT_MIME_TYPES.has(input.fonts.mimeType)) throw new Error('Theme font must use WOFF2, WOFF, TTF, or OTF format.');
      const data = decodeBase64(input.fonts.data, 'Theme font', MAX_THEME_FONT_BYTES);
      const signature = Array.from(data.subarray(0, 4));
      const validSignature = input.fonts.mimeType === 'font/woff2' ? String.fromCharCode(...signature) === 'wOF2'
        : input.fonts.mimeType === 'font/woff' ? String.fromCharCode(...signature) === 'wOFF'
        : input.fonts.mimeType === 'font/ttf' ? signature.join(',') === '0,1,0,0'
        : String.fromCharCode(...signature) === 'OTTO';
      if (!validSignature) throw new Error('Theme font data does not match its declared format.');
      const license = input.fonts.license == null ? '' : input.fonts.license;
      if (typeof license !== 'string' || license.length > MAX_THEME_LICENSE_LENGTH) throw new Error('Theme font license text is too large.');
      fonts = { data: input.fonts.data, mimeType: input.fonts.mimeType, license };
      VALIDATED_FONT_ASSETS.set(input.fonts, fonts);
      VALIDATED_FONT_ASSETS.set(fonts, fonts);
    }
  }

  let icon = null;
  if (input.icon != null) {
    assertRecord(input.icon, 'Theme icon');
    assertOnlyKeys(input.icon, new Set(['data']), 'Theme icon');
    icon = VALIDATED_ICON_ASSETS.get(input.icon);
    if (!icon) {
      const data = decodeBase64(input.icon.data, 'Theme icon', MAX_THEME_ICON_BYTES);
      icon = { data: input.icon.data, ...validatePng(data) };
      VALIDATED_ICON_ASSETS.set(input.icon, icon);
      VALIDATED_ICON_ASSETS.set(icon, icon);
    }
  }

  let splash = { profile: 'none', strength: 0, source: '' };
  if (input.splash != null) {
    assertRecord(input.splash, 'Theme splash');
    assertOnlyKeys(input.splash, new Set(['profile', 'strength', 'source']), 'Theme splash');
    if (!SPLASH_PROFILES.has(input.splash.profile)) throw new Error('Theme splash profile is not supported.');
    const strength = Number(input.splash.strength);
    if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Theme splash strength must be between 0 and 1.');
    const source = validateThemeShaderSource(input.splash.source ?? '');
    splash = { profile: input.splash.profile, strength, source };
  }

  const sounds = input.sounds == null ? null : validateThemeSoundProfile(input.sounds);
  const credit = input.credit == null ? null : validateThemeCredit(input.credit);
  const effects = input.effects == null ? { surfaceRadius: 8, shadowStrength: 1 } : input.effects;
  assertRecord(effects, 'Theme effects');
  assertOnlyKeys(effects, new Set(['surfaceRadius', 'shadowStrength', 'cursorTrail', 'cursorTrailProfile']), 'Theme effects');
  const surfaceRadius = Number(effects.surfaceRadius);
  if (!Number.isFinite(surfaceRadius) || surfaceRadius < 0 || surfaceRadius > 12) throw new Error('Surface radius must be between 0 and 12 pixels.');
  const shadowStrength = Number(effects.shadowStrength ?? 1);
  if (!Number.isFinite(shadowStrength) || shadowStrength < 0 || shadowStrength > 1) throw new Error('Shadow strength must be between 0 and 1.');
  const validatedEffects = { surfaceRadius, shadowStrength };
  if (Object.hasOwn(effects, 'cursorTrail')) {
    if (typeof effects.cursorTrail !== 'boolean') throw new Error('Cursor trail must be enabled or disabled.');
    validatedEffects.cursorTrail = effects.cursorTrail;
  }
  if (Object.hasOwn(effects, 'cursorTrailProfile')) validatedEffects.cursorTrailProfile = validateThemeCursorTrailProfile(effects.cursorTrailProfile);

  const overridesInput = input.overrides == null ? {} : input.overrides;
  assertRecord(overridesInput, 'Theme surface overrides');
  if (Object.keys(overridesInput).length > MAX_THEME_SURFACE_OVERRIDES) throw new Error('Theme has too many surface overrides.');
  const overrides = {};
  const borderTokens = new Set(['borderPrimary', 'borderSecondary', 'borderTertiary']);
  for (const [scopeId, override] of Object.entries(overridesInput)) {
    if (!/^(?:modal|screen)\.[a-z0-9][a-z0-9-]{0,62}$/.test(scopeId)) throw new Error('Theme surface IDs must use modal.<id> or screen.<id>.');
    assertRecord(override, `Theme surface override ${scopeId}`);
    assertOnlyKeys(override, new Set([...borderTokens, 'radius']), `Theme surface override ${scopeId}`);
    const validatedOverride = {};
    for (const key of borderTokens) {
      if (Object.hasOwn(override, key)) validatedOverride[key] = validateColor(override[key], `${scopeId}.${key}`);
    }
    if (Object.hasOwn(override, 'radius')) {
      const radius = Number(override.radius);
      if (!Number.isFinite(radius) || radius < 0 || radius > 16) throw new Error(`${scopeId} radius must be between 0 and 16 pixels.`);
      validatedOverride.radius = radius;
    }
    overrides[scopeId] = validatedOverride;
  }

  const validated = { format: 'arc-theme', version: 1, name, tokens, fonts, fontProfile, icon, splash, effects: validatedEffects, overrides, ...(Object.hasOwn(input, 'sounds') ? { sounds } : {}), ...(Object.hasOwn(input, 'credit') ? { credit } : {}) };
  VALIDATED_DOCUMENTS.add(input);
  VALIDATED_DOCUMENTS.add(validated);
  return validated;
}

export function parseThemeFile(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > MAX_THEME_FILE_BYTES) throw new Error('Theme file exceeds the 3 MiB limit.');
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Error('Theme file is not valid JSON.'); }
  return validateThemeDocument(parsed);
}

export async function readThemeFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size > MAX_THEME_FILE_BYTES) throw new Error('Theme file exceeds the 3 MiB limit.');
  return parseThemeFile(await file.text());
}

export async function readThemeFileForReview(file) {
  if (!String(file?.name || '').toLowerCase().endsWith('.theme.arc')) throw new Error('Choose an ARC Studio theme file ending in .theme.arc.');
  if (!file || !Number.isFinite(file.size) || file.size > MAX_THEME_FILE_BYTES) throw new Error('Theme file exceeds the 3 MiB limit.');
  const text = await file.text();
  if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > MAX_THEME_FILE_BYTES) throw new Error('Theme file exceeds the 3 MiB limit.');
  let input;
  try { input = JSON.parse(text); }
  catch { throw new Error('Theme file is not valid JSON.'); }
  assertRecord(input, 'Theme');
  const warnings = [];
  const normalized = { ...input };
  if (Object.hasOwn(input, 'splash') && input.splash != null) {
    if (typeof input.splash !== 'object' || Array.isArray(input.splash)) {
      normalized.splash = { profile: 'none', strength: 0, source: '' };
      warnings.push('Invalid shader settings were reset to the default profile.');
    } else {
      try {
        assertOnlyKeys(input.splash, new Set(['profile', 'strength', 'source']), 'Theme splash');
        const source = validateThemeShaderSource(input.splash.source ?? '');
        const strength = Number(input.splash.strength);
        if (!Number.isFinite(strength) || strength < 0 || strength > 1 || !SPLASH_PROFILES.has(input.splash.profile)) throw new Error('Theme shader settings are invalid.');
        normalized.splash = { ...input.splash, strength, source };
      } catch {
        normalized.splash = { profile: 'none', strength: 0, source: '' };
        warnings.push('Invalid shader settings were reset to the default profile.');
      }
    }
  }
  if (Object.hasOwn(input, 'sounds') && input.sounds != null) {
    if (!input.sounds || typeof input.sounds !== 'object' || Array.isArray(input.sounds)) {
      normalized.sounds = { ...DEFAULT_THEME_SOUND_PROFILE };
      warnings.push('Invalid custom sounds were reset to the default sound profile.');
    } else {
      try {
        assertOnlyKeys(input.sounds, SOUND_PROFILE_KEYS, 'Theme sound profile');
        normalized.sounds = validateThemeSoundProfile(input.sounds);
      }
      catch {
        normalized.sounds = { ...DEFAULT_THEME_SOUND_PROFILE };
        warnings.push('Invalid custom sounds were reset to the default sound profile.');
      }
    }
  }
  if (Object.hasOwn(input, 'credit') && input.credit != null) {
    try { normalized.credit = validateThemeCredit(input.credit); }
    catch {
      const text = typeof input.credit?.text === 'string' && input.credit.text.length <= 40 && !/[\u0000-\u001f]/.test(input.credit.text)
        ? input.credit.text
        : '';
      normalized.credit = { text, linkEnabled: false, url: '' };
      warnings.push('Invalid theme credit settings were reset. Review the credit before opening its link.');
    }
  }
  if (Object.hasOwn(input, 'effects') && input.effects != null) {
    if (!input.effects || typeof input.effects !== 'object' || Array.isArray(input.effects)) {
      normalized.effects = { surfaceRadius: 8, shadowStrength: 1, cursorTrail: false, cursorTrailProfile: { ...DEFAULT_THEME_CURSOR_TRAIL_PROFILE } };
      warnings.push('Invalid theme effects were reset to defaults.');
    } else {
      normalized.effects = { ...input.effects };
      if (Object.hasOwn(input.effects, 'cursorTrail') && typeof input.effects.cursorTrail !== 'boolean') {
        normalized.effects.cursorTrail = false;
        warnings.push('Invalid cursor trail settings were disabled.');
      }
      if (Object.hasOwn(input.effects, 'cursorTrailProfile')) {
        try { normalized.effects.cursorTrailProfile = validateThemeCursorTrailProfile(input.effects.cursorTrailProfile); }
        catch {
          normalized.effects.cursorTrailProfile = { ...DEFAULT_THEME_CURSOR_TRAIL_PROFILE, colorTokens: [...DEFAULT_THEME_CURSOR_TRAIL_PROFILE.colorTokens] };
          warnings.push('Invalid cursor trail settings were reset to the default profile.');
        }
      }
    }
  }
  return { theme: validateThemeDocument(normalized), warnings };
}

export function serializeThemeFile(theme) {
  return JSON.stringify(validateThemeDocument(theme), null, 2);
}