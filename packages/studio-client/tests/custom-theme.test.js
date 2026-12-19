import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CUSTOM_THEME_SHADER_STRENGTH, DEFAULT_THEME_CURSOR_TRAIL_PROFILE, DEFAULT_THEME_SOUND_PROFILE, MAX_THEME_FILE_BYTES, activateCustomThemeShader, parseThemeFile, readThemeFile, readThemeFileForReview, serializeThemeFile, validateThemeCreditUrl, validateThemeCursorTrailProfile, validateThemeDocument, validateThemeShaderEntryPoint, validateThemeShaderSource, validateThemeSoundProfile } from '../src/core/customTheme.js';
import { applyThemePreset, createCustomThemeFromPreset, getSplashShaderSettings, getThemeVisualEffects, THEME_PRESETS } from '../src/core/themeEngine.js';
import { normalizeColorForPicker } from '../src/core/colorUtils.js';
import { getUiSoundProfileForEvent } from '../src/core/uiSounds.js';

const theme = {
  format: 'arc-theme',
  version: 1,
  name: 'Field Notes',
  tokens: { dark: { text: '#f5f5f5', accent: 'rgba(20, 90, 160, .8)' }, light: { text: '#171717' } },
  fonts: null,
  fontProfile: 'default',
  icon: null,
  splash: { profile: 'none', strength: 0, source: 'void main() {}' },
  effects: { surfaceRadius: 8, shadowStrength: 1 },
  overrides: {}
};
//
test('theme documents preserve supported values through export and import', () => {
  const serialized = serializeThemeFile(theme);
  assert.deepEqual(parseThemeFile(serialized), theme);
});

test('removing a custom theme clears custom-only tokens and restores preset pin colors', () => {
  const properties = new Map();
  const element = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty(name, value) { properties.set(name, String(value)); },
      removeProperty(name) { properties.delete(name); },
      getPropertyValue(name) { return properties.get(name) || ''; }
    }
  };
  const customizedTheme = {
    ...theme,
    tokens: {
      ...theme.tokens,
      dark: { ...theme.tokens.dark, buttonPrimaryBackground: '#ff00ff', pinString: '#123456' }
    }
  };

  applyThemePreset(element, 'default', 'dark', 'stable', 'auto', customizedTheme);
  assert.equal(element.style.getPropertyValue('--button-primary-background'), '#ff00ff');
  assert.equal(element.style.getPropertyValue('--theme-pin-string'), '#123456');
  assert.equal(element.style.getPropertyValue('--text-primary'), 'var(--text)');

  applyThemePreset(element, 'default', 'dark', 'stable');
  assert.equal(element.style.getPropertyValue('--button-primary-background'), '');
  assert.equal(element.style.getPropertyValue('--text-primary'), '');
  assert.equal(element.style.getPropertyValue('--theme-pin-string'), '#c084fc');
});

test('custom GLSL splash profile respects its strength and disables when source is empty', () => {
  const properties = new Map();
  const element = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty(name, value) { properties.set(name, String(value)); },
      removeProperty(name) { properties.delete(name); },
      getPropertyValue(name) { return properties.get(name) || ''; }
    }
  };
  const customTheme = {
    ...theme,
    splash: { profile: 'custom', strength: 0.4, source: 'void main() {}' }
  };

  applyThemePreset(element, 'default', 'dark', 'stable', 'auto', customTheme);
  assert.equal(element.style.getPropertyValue('--splash-shader-strength'), '0.4');

  applyThemePreset(element, 'default', 'dark', 'stable', 'auto', {
    ...customTheme,
    splash: { ...customTheme.splash, source: '' }
  });
  assert.equal(element.style.getPropertyValue('--splash-shader-strength'), '0');
});

test('activating a custom shader enables a new profile but preserves a disabled custom profile', () => {
  const source = 'void main() {}';
  assert.deepEqual(activateCustomThemeShader({ profile: 'none', strength: 0, source: '' }, source), {
    profile: 'custom',
    strength: DEFAULT_CUSTOM_THEME_SHADER_STRENGTH,
    source
  });
  assert.deepEqual(activateCustomThemeShader({ profile: 'custom', strength: 0, source }, source), {
    profile: 'custom',
    strength: 0,
    source
  });
});

test('built in splash profiles stay active for custom themes and follow the selected appearance', () => {
  const properties = new Map();
  const element = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty(name, value) { properties.set(name, String(value)); },
      removeProperty(name) { properties.delete(name); },
      getPropertyValue(name) { return properties.get(name) || ''; }
    }
  };
  const customTheme = {
    ...theme,
    splash: { profile: 'retro', strength: 0.5, source: '' }
  };

  applyThemePreset(element, 'default', 'light', 'stable', 'auto', customTheme);
  assert.equal(element.style.getPropertyValue('--splash-shader-style'), '5');
  assert.equal(element.style.getPropertyValue('--splash-shader-strength'), '0.17');

  applyThemePreset(element, 'default', 'dark', 'stable', 'auto', customTheme);
  assert.equal(element.style.getPropertyValue('--splash-shader-strength'), '0.5');
  assert.deepEqual(getSplashShaderSettings('kawaii', 'light'), { style: 7, strength: 0.76 });
});

test('color picker values preserve or remove alpha as configured', () => {
  assert.equal(normalizeColorForPicker('#abc8', true), '#AABBCC88');
  assert.equal(normalizeColorForPicker('rgba(20, 90, 160, .8)', true), '#145AA0CC');
  assert.equal(normalizeColorForPicker('rgba(20, 90, 160, .8)'), '#145AA0');
  assert.equal(normalizeColorForPicker('invalid', true), '#000000FF');
});

test('theme documents reject unknown fields and CSS or shader execution fields', () => {
  assert.throws(() => validateThemeDocument({ ...theme, css: 'body { display: none }' }), /unsupported field/);
  assert.throws(() => validateThemeDocument({ ...theme, tokens: { dark: { text: 'url(javascript:alert(1))' } } }), /hex or rgba/);
  assert.throws(() => validateThemeDocument({ ...theme, splash: { ...theme.splash, execute: true } }), /unsupported field/);
});

test('theme documents enforce names, splash profiles, and file size limits', () => {
  assert.throws(() => validateThemeDocument({ ...theme, name: '  ' }), /Theme name/);
  assert.throws(() => validateThemeDocument({ ...theme, splash: { profile: 'unsupported', strength: 0.5 } }), /not supported/);
  assert.throws(() => parseThemeFile(' '.repeat(3 * 1024 * 1024 + 1)), /3 MiB/);
});

test('theme color channels are range checked', () => {
  assert.throws(() => validateThemeDocument({ ...theme, tokens: { dark: { accent: 'rgba(300, 20, 30, .5)' } } }), /invalid color channel/);
});

test('custom sound profiles accept bounded settings and reject unsupported values', () => {
  assert.deepEqual(validateThemeSoundProfile({ wave: 'sine', volume: 0.8 }), {
    ...DEFAULT_THEME_SOUND_PROFILE,
    wave: 'sine',
    volume: 0.8
  });
  const customized = { ...theme, sounds: { ...DEFAULT_THEME_SOUND_PROFILE, wave: 'square' } };
  assert.deepEqual(parseThemeFile(serializeThemeFile(customized)).sounds, customized.sounds);
  assert.throws(() => validateThemeSoundProfile({ wave: 'custom-code' }), /not supported/);
  assert.throws(() => validateThemeSoundProfile({ volume: 3 }), /between 0 and 2/);
});

test('custom sound profiles validate per-event overrides without changing legacy profiles', () => {
  const sounds = validateThemeSoundProfile({
    ...DEFAULT_THEME_SOUND_PROFILE,
    events: { click: { pitch: 1.4 }, warning: { wave: 'sine', volume: 0.6 } }
  });
  assert.deepEqual(sounds.events, { click: { pitch: 1.4 }, warning: { wave: 'sine', volume: 0.6 } });
  assert.throws(() => validateThemeSoundProfile({ events: { unknown: { pitch: 1 } } }), /unsupported field/);
  assert.throws(() => validateThemeSoundProfile({ events: { click: { volume: 3 } } }), /between 0 and 2/);
  assert.equal(validateThemeSoundProfile(DEFAULT_THEME_SOUND_PROFILE).events, undefined);
});

test('sound playback selects event overrides and uses neutral settings for unknown IDs', () => {
  const profile = validateThemeSoundProfile({
    ...DEFAULT_THEME_SOUND_PROFILE,
    wave: 'square',
    events: { click: { pitch: 1.4 }, neutral: { volume: 0.5 } }
  });
  assert.deepEqual(getUiSoundProfileForEvent(profile, 'click'), { ...DEFAULT_THEME_SOUND_PROFILE, wave: 'square', pitch: 1.4 });
  assert.deepEqual(getUiSoundProfileForEvent(profile, 'info'), { ...DEFAULT_THEME_SOUND_PROFILE, wave: 'square', volume: 0.5 });
});

test('custom shader profiles accept bounded GLSL and reject loop or extension execution', () => {
  const shader = 'precision mediump float; uniform float u_time; void main() { gl_FragColor = vec4(u_time); }';
  assert.equal(validateThemeDocument({ ...theme, splash: { profile: 'custom', strength: 0.5, source: shader } }).splash.profile, 'custom');
  assert.throws(() => validateThemeShaderSource(`${shader} // for loops are unsafe\nvoid extra() { for (int i = 0; i < 2; i++) {} }`), /cannot use loops/);
  assert.throws(() => validateThemeShaderSource(`#include "remote.glsl"\n${shader}`), /external code/);
  assert.doesNotThrow(() => validateThemeShaderSource(`${shader} // while loops are blocked`));
});

test('shader entry point validation rejects duplicated main functions', () => {
  const shader = 'precision mediump float;\nvoid main() {}';
  assert.equal(validateThemeShaderEntryPoint(shader), shader);
  assert.equal(validateThemeShaderEntryPoint(`// void main() {}\n${shader}`), `// void main() {}\n${shader}`);
  assert.throws(() => validateThemeShaderEntryPoint(`${shader}\n${shader}`), /exactly one main function/);
});

test('cursor trail profiles accept bounded data and reject executable or unbounded values', () => {
  const profile = validateThemeCursorTrailProfile({ maxParticles: 32, glow: 12, colorTokens: ['accent', 'success'] });
  assert.equal(profile.maxParticles, 32);
  assert.equal(profile.glow, 12);
  assert.deepEqual(profile.colorTokens, ['accent', 'success']);
  assert.throws(() => validateThemeCursorTrailProfile({ maxParticles: 41 }), /between 1 and 40/);
  assert.throws(() => validateThemeCursorTrailProfile({ colorTokens: ['--accent'] }), /theme color tokens/);
  assert.throws(() => validateThemeCursorTrailProfile({ source: 'window.location' }), /unsupported field/);
});

test('theme credit text and optional links are validated and preserved', () => {
  const credit = { text: 'Arc Artist', linkEnabled: true, url: 'https://example.com/artist' };
  assert.deepEqual(validateThemeDocument({ ...theme, credit }).credit, credit);
  assert.deepEqual(parseThemeFile(serializeThemeFile({ ...theme, credit })).credit, credit);
  assert.equal(validateThemeCreditUrl(''), '');
  assert.throws(() => validateThemeDocument({ ...theme, credit: { ...credit, text: 'x'.repeat(41) } }), /40 characters or fewer/);
  assert.throws(() => validateThemeCreditUrl('javascript:alert(1)'), /HTTP or HTTPS/);
  assert.throws(() => validateThemeCreditUrl('https://user:pass@example.com/'), /HTTP or HTTPS/);
});

test('theme import review resets invalid shader and sound settings with warnings', async () => {
  const contents = JSON.stringify({
    ...theme,
    splash: { ...theme.splash, profile: 'unsupported', execute: true },
    sounds: { ...DEFAULT_THEME_SOUND_PROFILE, volume: 3, source: 'not executable' },
    credit: { text: 'Theme Artist', linkEnabled: true, url: 'javascript:alert(1)' }
  });
  const result = await readThemeFileForReview({ name: 'field-notes.theme.arc', size: new TextEncoder().encode(contents).byteLength, text: async () => contents });
  assert.equal(result.theme.splash.profile, 'none');
  assert.deepEqual(result.theme.sounds, DEFAULT_THEME_SOUND_PROFILE);
  assert.deepEqual(result.theme.credit, { text: 'Theme Artist', linkEnabled: false, url: '' });
  assert.equal(result.warnings.length, 3);
});

test('theme import review resets invalid cursor trail data and warns', async () => {
  const contents = JSON.stringify({
    ...theme,
    effects: { surfaceRadius: 8, shadowStrength: 1, cursorTrail: true, cursorTrailProfile: { glow: 99 } }
  });
  const result = await readThemeFileForReview({ name: 'field-notes.theme.arc', size: new TextEncoder().encode(contents).byteLength, text: async () => contents });
  assert.deepEqual(result.theme.effects.cursorTrailProfile, { ...DEFAULT_THEME_CURSOR_TRAIL_PROFILE, colorTokens: [...DEFAULT_THEME_CURSOR_TRAIL_PROFILE.colorTokens] });
  assert.deepEqual(result.warnings, ['Invalid cursor trail settings were reset to the default profile.']);
});

test('theme import review requires the ARC theme file extension', async () => {
  const contents = JSON.stringify(theme);
  const file = { name: 'theme.json', size: contents.length, text: async () => contents };
  await assert.rejects(readThemeFileForReview(file), /\.theme\.arc/);
});

test('surface overrides accept named modal and screen scopes with bounded border roles', () => {
  const validated = validateThemeDocument({
    ...theme,
    overrides: {
      'modal.editor-settings': { borderPrimary: '#123456', borderSecondary: '#234567', radius: 4 },
      'screen.splash': { borderTertiary: 'rgba(20, 30, 40, .8)', radius: 12 }
    }
  });
  assert.equal(validated.overrides['modal.editor-settings'].radius, 4);
  assert.equal(validated.overrides['screen.splash'].borderTertiary, 'rgba(20, 30, 40, .8)');
  assert.throws(() => validateThemeDocument({ ...theme, overrides: { 'body .modal': { radius: 4 } } }), /surface IDs/);
  assert.throws(() => validateThemeDocument({ ...theme, overrides: { 'modal.editor-settings': { selector: '.modal-panel' } } }), /unsupported field/);
  assert.throws(() => validateThemeDocument({ ...theme, overrides: { 'screen.splash': { radius: 999 } } }), /radius/);
});

test('every built in palette can be cloned into a complete valid custom theme', () => {
  for (const preset of THEME_PRESETS) {
    const cloned = createCustomThemeFromPreset(preset.id);
    assert.equal(Object.keys(cloned.tokens.dark).length, Object.keys(cloned.tokens.light).length);
    assert.ok(cloned.tokens.dark.buttonPrimaryForeground);
    assert.ok(cloned.tokens.dark.buttonPrimaryBackground);
    assert.ok(cloned.tokens.light.buttonSecondaryBackground);
    assert.ok(cloned.tokens.light.gridDot);
    assert.ok(cloned.sounds.wave);
  }
});

test('custom theme cursor trails are opt in and remain validated theme data', () => {
  const plain = createCustomThemeFromPreset('kawaii');
  assert.equal(plain.effects.cursorTrail, true);
  assert.ok(getThemeVisualEffects('default', plain)?.cursorTrail);

  const disabled = validateThemeDocument({ ...plain, effects: { ...plain.effects, cursorTrail: false } });
  assert.equal(getThemeVisualEffects('kawaii', disabled), null);
  const enabled = validateThemeDocument({ ...disabled, effects: { ...disabled.effects, cursorTrail: true } });
  assert.ok(getThemeVisualEffects('default', enabled)?.cursorTrail);
  const tuned = validateThemeDocument({
    ...enabled,
    effects: { ...enabled.effects, cursorTrailProfile: { maxParticles: 32, colorTokens: ['accent', 'success'] } }
  });
  assert.equal(getThemeVisualEffects('default', tuned).cursorTrail.maxParticles, 32);
  assert.deepEqual(getThemeVisualEffects('default', tuned).cursorTrail.colorTokens, ['--accent', '--success']);
  assert.throws(() => validateThemeDocument({ ...enabled, effects: { ...enabled.effects, cursorTrail: 'yes' } }), /Cursor trail/);
});

test('theme icons enforce square resolution limits and file reads reject size before loading', async () => {
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer);
  view.setUint32(16, 256);
  view.setUint32(20, 256);
  assert.equal(validateThemeDocument({ ...theme, icon: { data: btoa(String.fromCharCode(...png)) } }).icon.width, 256);

  const invalidDimensions = new Uint8Array(png);
  new DataView(invalidDimensions.buffer).setUint32(20, 128);
  assert.throws(() => validateThemeDocument({ ...theme, icon: { data: btoa(String.fromCharCode(...invalidDimensions)) } }), /square/);

  let readAttempted = false;
  await assert.rejects(readThemeFile({ size: MAX_THEME_FILE_BYTES + 1, text: async () => { readAttempted = true; return ''; } }), /3 MiB/);
  assert.equal(readAttempted, false);
});