import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, FileCode2, ImagePlus, Moon, Palette, Plus, Sun, Trash2, Type, Volume2 } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { AnimatedDropdown } from '../ui/CustomControls.jsx';
import { Toggle } from '../ui/Inputs.jsx';
import { ColorSwatchPicker } from '../ui/ColorSwatchPicker.jsx';
import { createCustomThemeFromPreset, getThemeSoundProfile } from '../../core/themeEngine.js';
import { DEFAULT_THEME_CURSOR_TRAIL_PROFILE, activateCustomThemeShader, serializeThemeFile, validateThemeCreditUrl, validateThemeCursorTrailProfile, validateThemeDocument, validateThemeShaderEntryPoint, validateThemeShaderSource, validateThemeSoundProfile, THEME_TOKEN_GROUPS, MAX_THEME_FONT_BYTES, MAX_THEME_ICON_BYTES, MAX_THEME_LICENSE_LENGTH } from '../../core/customTheme.js';
import { arcEvents } from '../../core/ArcEvents.js';
import { playUiSound, unlockUiSounds } from '../../core/uiSounds.js';

const STARTER_SHADER_SOURCE = `precision mediump float;
uniform vec2 u_resolution;
uniform float u_time;

void main() {
  vec2 resolution = max(u_resolution, vec2(1.0));
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = uv - 0.5;
  p.x *= resolution.x / resolution.y;
  float t = u_time;

  float cloudWave = sin(p.x * 5.2 + t * 0.28)
    + cos(p.y * 6.8 - t * 0.22)
    + sin((p.x + p.y) * 8.0 + t * 0.16);
  float nebula = smoothstep(-0.6, 0.75, cloudWave / 3.0);
  vec3 color = mix(vec3(0.008, 0.012, 0.035), vec3(0.025, 0.018, 0.11), uv.y);
  color += vec3(0.035, 0.13, 0.42) * nebula;

  vec2 cyanCenter = vec2(-0.22 + sin(t * 0.3) * 0.08, 0.1 + cos(t * 0.2) * 0.06);
  vec2 cyanDelta = p - cyanCenter;
  color += vec3(0.02, 0.38, 0.9) * exp(-dot(cyanDelta, cyanDelta) * 12.0);

  vec2 purpleCenter = vec2(0.22 + cos(t * 0.25) * 0.08, -0.12 + sin(t * 0.2) * 0.06);
  vec2 purpleDelta = p - purpleCenter;
  color += vec3(0.42, 0.055, 0.9) * exp(-dot(purpleDelta, purpleDelta) * 15.0);

  float radius = length(p);
  color += vec3(0.12, 0.34, 0.95) * exp(-radius * radius * 45.0);

  float ringRadius = 0.2 + sin(t * 0.7) * 0.012;
  float ring = exp(-pow((radius - ringRadius) * 34.0, 2.0));
  float outerRing = exp(-pow((radius - 0.29) * 19.0, 2.0));
  color += vec3(0.08, 0.34, 0.95) * ring;
  color += vec3(0.34, 0.06, 0.78) * outerRing * 0.28;

  float auroraWave = sin(p.x * 8.0 + sin(p.y * 4.0 + t) * 2.0 + t);
  float aurora = exp(-abs(p.y - auroraWave * 0.07) * 12.0);
  color += vec3(0.02, 0.28, 0.68) * aurora * 0.22;

  vec2 starCell = floor(uv * vec2(110.0, 70.0));
  float starNoise = fract(sin(dot(starCell, vec2(12.9898, 78.233))) * 43758.5453);
  float stars = step(0.994, starNoise) * (1.0 - smoothstep(0.3, 0.8, radius));
  color += vec3(0.2, 0.42, 0.85) * stars * 0.35;

  float vignette = 1.0 - smoothstep(0.32, 0.82, radius);
  color *= 0.72 + vignette * 0.28;
  color = max(color, vec3(0.0));
  color = color / (1.0 + color);
  gl_FragColor = vec4(color, 1.0);
}`;

const rangeWheelRemainders = new WeakMap();
//
function themeRangeStyle(value, min, max) {
  const progress = max > min ? Math.min(1, Math.max(0, (Number(value) - min) / (max - min))) : 0;
  return { '--theme-range-progress': `${progress * 100}%` };
}

function handleRangeWheel(event, value, min, max, step, onChange) {
  const deltaX = event.deltaX * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerWidth : 1);
  if (!deltaX || Math.abs(deltaX) <= Math.abs(event.deltaY)) return;
  event.preventDefault();
  const input = event.currentTarget;
  const accumulated = (rangeWheelRemainders.get(input) || 0) + deltaX;
  const steps = Math.trunc(accumulated / 24);
  rangeWheelRemainders.set(input, accumulated - steps * 24);
  if (!steps) return;
  const precision = String(step).split('.')[1]?.length || 0;
  const next = Math.min(max, Math.max(min, value - steps * step));
  onChange(Number(next.toFixed(precision)));
}

const TOKEN_LABELS = {
  text: 'Primary text', textSecondary: 'Secondary text', muted: 'Tertiary text', faint: 'Quiet text',
  page: 'Page', chrome: 'Chrome', chromeRaised: 'Raised chrome', panel: 'Panel', panelRaised: 'Raised panel', panelHover: 'Panel hover', field: 'Input field', canvas: 'Canvas',
  borderPrimary: 'Primary border', borderSecondary: 'Secondary border', borderTertiary: 'Tertiary border',
  accent: 'Accent', accentStrong: 'Strong accent', accentSoft: 'Soft accent', accentSecondary: 'Secondary accent', accentSecondarySoft: 'Soft secondary accent', accentContrast: 'Text on accent', focusRing: 'Focus ring', editorSelection: 'Text selection',
  buttonPrimaryBackground: 'Primary button background', buttonPrimaryHover: 'Primary button hover', buttonPrimaryForeground: 'Primary button text', buttonSecondaryBackground: 'Secondary button background', buttonSecondaryForeground: 'Secondary button text', buttonTertiaryForeground: 'Tertiary button text',
  editorBg: 'Editor background', editorText: 'Editor text', editorGutterText: 'Editor line numbers', editorDivider: 'Editor divider', editorCaret: 'Editor cursor',
  wireExec: 'Execution wire', success: 'Success', warning: 'Warning', danger: 'Danger',
  pinAttachment: 'Attachment pin', pinVariable: 'Variable pin', pinString: 'Text pin', pinNumber: 'Number pin', pinBoolean: 'Boolean pin', pinObject: 'Object pin', pinArray: 'Array pin', pinEmbed: 'Embed pin',
  splashAmbiencePrimary: 'Splash accent', splashAmbienceSecondary: 'Splash secondary accent', gridDot: 'Canvas grid'
};

const CSS_VARIABLES = {
  buttonPrimaryForeground: '--button-primary-foreground',
  buttonSecondaryForeground: '--button-secondary-foreground',
  buttonTertiaryForeground: '--button-tertiary-foreground',
  borderPrimary: '--line',
  borderSecondary: '--line-soft',
  borderTertiary: '--line-strong'
};

function toBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function downloadTheme(theme) {
  const contents = serializeThemeFile(theme);
  const blob = new Blob([contents], { type: 'application/vnd.arc-studio.theme+json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const baseName = theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom-theme';
  anchor.href = url;
  anchor.download = `${baseName}.theme.arc`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openThemePreview(theme, appearance, shaderSource, onError) {
  let validatedTheme;
  try {
    validatedTheme = validateThemeDocument(theme);
    validateThemeShaderSource(shaderSource);
    validateThemeShaderEntryPoint(shaderSource);
  } catch (failure) {
    onError(failure.message || 'The theme preview could not be prepared.');
    return;
  }

  const nonce = window.crypto?.randomUUID?.();
  if (!nonce) {
    onError('This browser cannot securely open a theme preview.');
    return;
  }
  const previewUrl = new URL(`${import.meta.env.BASE_URL}theme-preview.html`, window.location.href);
  previewUrl.searchParams.set('nonce', nonce);
  const previewWindow = window.open(previewUrl.href, '_blank');
  if (!previewWindow) {
    onError('Allow popups for this workspace to open the theme preview.');
    return;
  }

  const cleanup = () => {
    window.clearTimeout(timeoutId);
    window.removeEventListener('message', handleMessage);
  };
  const timeoutId = window.setTimeout(() => {
    cleanup();
    if (!previewWindow.closed) onError('The theme preview tab did not finish loading. Try opening it again.');
  }, 15000);
  const handleMessage = (event) => {
    if (event.origin !== window.location.origin || event.source !== previewWindow
      || event.data?.type !== 'arc-theme-preview-ready' || event.data?.nonce !== nonce) return;
    cleanup();
    try {
      previewWindow.postMessage({
        type: 'arc-theme-preview-data',
        nonce,
        theme: validatedTheme,
        appearance,
        shaderSource
      }, window.location.origin);
    } catch (failure) {
      onError(failure.message || 'The theme preview could not be sent to its tab.');
    }
  };
  window.addEventListener('message', handleMessage);
}

export function ThemeEditorPanel({ colorTheme = 'default', appearanceMode = 'dark', theme = null, onThemeChange, onOpenTextStudio, disabled = false }) {
  const fontInputRef = useRef(null);
  const licenseInputRef = useRef(null);
  const iconInputRef = useRef(null);
  const [error, setError] = useState('');
  const [previewSoundId, setPreviewSoundId] = useState('click');
  const [scopeDraft, setScopeDraft] = useState('');
  const [selectedScope, setSelectedScope] = useState('screen.splash');
  const [knownScopes, setKnownScopes] = useState([]);
  const [editingAppearance, setEditingAppearance] = useState(appearanceMode === 'light' ? 'light' : 'dark');
  const currentTheme = theme;
  const [nameDraft, setNameDraft] = useState(theme?.name || '');
  const [creditUrlDraft, setCreditUrlDraft] = useState(theme?.credit?.url || '');
  useEffect(() => setNameDraft(theme?.name || ''), [theme?.name]);
  useEffect(() => setCreditUrlDraft(theme?.credit?.url || ''), [theme?.credit?.url]);
  useEffect(() => setEditingAppearance(appearanceMode === 'light' ? 'light' : 'dark'), [appearanceMode]);
  const baseTheme = () => currentTheme || createCustomThemeFromPreset(colorTheme);
  const updateTheme = (changes) => {
    try { onThemeChange?.(validateThemeDocument({ ...baseTheme(), ...changes })); setError(''); }
    catch (failure) { setError(failure.message || 'Theme changes could not be applied.'); }
  };
  const updateToken = (key, value) => {
    const next = baseTheme();
    const tokens = { ...next.tokens, [editingAppearance]: { ...next.tokens[editingAppearance], [key]: value } };
    updateTheme({ tokens });
  };
  const readFileBase64 = async (file, maxBytes, label) => {
    if (file.size > maxBytes) throw new Error(`${label} exceeds the ${Math.round(maxBytes / 1024)} KB limit.`);
    return toBase64(new Uint8Array(await file.arrayBuffer()));
  };
  const uploadFont = async (file) => {
    try {
      const mimeByExtension = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
      const extension = file.name.split('.').pop().toLowerCase();
      const mimeType = mimeByExtension[extension];
      if (!mimeType) throw new Error('Choose a WOFF2, WOFF, TTF, or OTF font file.');
      const data = await readFileBase64(file, MAX_THEME_FONT_BYTES, 'The font');
      const current = baseTheme();
      updateTheme({ fonts: { data, mimeType, license: current.fonts?.license || '' } });
    } catch (failure) { setError(failure.message || 'Could not load the font file.'); }
  };
  const uploadIcon = async (file) => {
    try {
      const data = await readFileBase64(file, MAX_THEME_ICON_BYTES, 'The icon');
      updateTheme({ icon: { data } });
    } catch (failure) { setError(failure.message || 'Could not load the theme icon.'); }
  };
  const updateFontLicense = (license) => {
    if (license.length > MAX_THEME_LICENSE_LENGTH) { setError('License text is limited to 100,000 characters.'); return; }
    const next = baseTheme();
    updateTheme({ fonts: next.fonts ? { ...next.fonts, license } : null });
  };
  const uploadFontLicense = async (file) => {
    try {
      if (file.size > MAX_THEME_LICENSE_LENGTH * 4) throw new Error('The license file exceeds the 100,000 character limit.');
      updateFontLicense(await file.text());
    } catch (failure) {
      setError(failure.message || 'Could not read the font license file.');
    }
  };
  const customTheme = currentTheme || null;
  const themeCredit = customTheme?.credit || { text: '', linkEnabled: false, url: '' };
  const updateThemeCredit = (changes) => updateTheme({ credit: { ...themeCredit, ...changes } });
  const saveCreditUrl = () => {
    try {
      const url = validateThemeCreditUrl(creditUrlDraft);
      updateThemeCredit({ url });
      setCreditUrlDraft(url);
    } catch (failure) { setError(failure.message || 'Theme credit URL must be a valid HTTP or HTTPS address.'); }
  };
  const baseTokens = useMemo(() => createCustomThemeFromPreset(customTheme?.fontProfile || colorTheme).tokens[editingAppearance], [colorTheme, customTheme?.fontProfile, editingAppearance]);
  const effectiveTokens = { ...baseTokens, ...(customTheme?.tokens?.[editingAppearance] || {}) };
  const soundProfile = customTheme?.sounds || getThemeSoundProfile(customTheme?.fontProfile || colorTheme);
  const cursorTrailProfile = customTheme?.effects?.cursorTrailProfile || DEFAULT_THEME_CURSOR_TRAIL_PROFILE;
  const splashProfile = customTheme?.splash?.profile || 'none';
  const shaderPreviewSource = splashProfile === 'custom' ? customTheme?.splash?.source || STARTER_SHADER_SOURCE : '';
  const resetSoundProfile = () => updateTheme({ sounds: { ...getThemeSoundProfile(customTheme?.fontProfile || colorTheme) } });
  const resetCursorTrailProfile = () => updateTheme({
    effects: {
      ...customTheme.effects,
      cursorTrailProfile: { ...DEFAULT_THEME_CURSOR_TRAIL_PROFILE, colorTokens: [...DEFAULT_THEME_CURSOR_TRAIL_PROFILE.colorTokens] }
    }
  });
  const editCursorTrailProfile = () => onOpenTextStudio?.(
    'Cursor trail profile JSON',
    JSON.stringify(cursorTrailProfile, null, 2),
    3000,
    (source) => {
      try {
        updateTheme({ effects: { ...customTheme.effects, cursorTrailProfile: validateThemeCursorTrailProfile(JSON.parse(source)) } });
      } catch (failure) {
        resetCursorTrailProfile();
        const message = `The cursor trail was reset to the default profile. ${failure.message || 'Check the JSON values and try again.'}`;
        setError(message);
        arcEvents.emit('toast:notify', { title: 'Cursor trail reset', message, type: 'warning' });
      }
    },
    true
  );
  const editSoundProfile = () => onOpenTextStudio?.(
    'Theme sound profile JSON',
    JSON.stringify(soundProfile, null, 2),
    5000,
    (source) => {
      try {
        updateTheme({ sounds: validateThemeSoundProfile(JSON.parse(source)) });
      } catch (failure) {
        resetSoundProfile();
        const message = `The sound profile was reset to the theme default. ${failure.message || 'Check the JSON values and try again.'}`;
        setError(message);
        arcEvents.emit('toast:notify', { title: 'Sound profile reset', message, type: 'warning' });
      }
    },
    true
  );
  const editShaderSource = () => {
    let source = customTheme.splash.source || STARTER_SHADER_SOURCE;
    try {
      validateThemeShaderSource(source);
      validateThemeShaderEntryPoint(source);
    } catch (failure) {
      source = STARTER_SHADER_SOURCE;
      setError(`The saved shader is invalid. The editor opened with the working starter instead. ${failure.message || 'Check the GLSL source and try again.'}`);
    }
    onOpenTextStudio?.(
      'Splash shader source',
      source,
      12000,
      (nextSource) => {
        try {
          validateThemeShaderSource(nextSource);
          validateThemeShaderEntryPoint(nextSource);
          updateTheme({ splash: activateCustomThemeShader(customTheme.splash, nextSource) });
        } catch (failure) {
          updateTheme({ splash: { profile: 'none', strength: 0, source: '' } });
          const message = `The shader source was reset to the default profile. ${failure.message || 'Check the source and try again.'}`;
          setError(message);
          arcEvents.emit('toast:notify', { title: 'Shader profile reset', message, type: 'warning' });
        }
      },
      true,
      'glsl',
      true
    );
  };
  const previewSound = async () => {
    await unlockUiSounds();
    playUiSound(previewSoundId, soundProfile);
  };
  useEffect(() => {
    const refreshScopes = () => setKnownScopes([...new Set([...document.querySelectorAll('[data-theme-scope]')].map((element) => element.getAttribute('data-theme-scope')).filter(Boolean))]);
    refreshScopes();
    const observer = new MutationObserver(refreshScopes);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-theme-scope'] });
    return () => observer.disconnect();
  }, []);
  const surfaceScopes = [...new Set(['screen.splash', 'screen.editor', 'screen.boot', ...knownScopes, ...Object.keys(customTheme?.overrides || {})])].sort();
  const selectedSurfaceOverride = customTheme?.overrides?.[selectedScope] || {};
  const updateSurfaceOverride = (key, value) => {
    const next = baseTheme();
    const overrides = { ...next.overrides, [selectedScope]: { ...(next.overrides?.[selectedScope] || {}), [key]: value } };
    updateTheme({ overrides });
  };
  const addSurfaceOverride = () => {
    const scope = scopeDraft.trim().toLowerCase();
    if (!/^(?:modal|screen)\.[a-z0-9][a-z0-9-]{0,62}$/.test(scope)) {
      setError('Use a surface ID such as modal.editor-settings or screen.splash.');
      return;
    }
    const next = baseTheme();
    updateTheme({ overrides: { ...next.overrides, [scope]: next.overrides?.[scope] || {} } });
    setSelectedScope(scope);
    setScopeDraft('');
  };
  const removeSurfaceOverride = () => {
    const next = baseTheme();
    const overrides = { ...next.overrides };
    delete overrides[selectedScope];
    updateTheme({ overrides });
  };

  return <section className="theme-editor-panel" aria-label="Theme editor">
    <header className="theme-editor-header">
      <div><h3><Palette size={15} />Theme editor</h3><p>Theme files contain validated settings and assets only.</p></div>
      {customTheme && <Button variant="secondary" size="sm" icon={Download} disabled={disabled} onClick={() => downloadTheme(customTheme)}>Export</Button>}
    </header>
    <div className="theme-editor-actions">
      {!customTheme && <Button variant="secondary" icon={Palette} disabled={disabled} onClick={() => onThemeChange?.(createCustomThemeFromPreset(colorTheme))}>Customize palette</Button>}
      <input ref={fontInputRef} type="file" accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFont(file); event.target.value = ''; }} />
    </div>
    {customTheme && <>
      <label className="theme-editor-name">Theme name<input maxLength={64} value={nameDraft} disabled={disabled} onChange={(event) => setNameDraft(event.target.value)} onBlur={() => {
        const nextName = nameDraft.trim();
        if (!nextName || nextName.length > 64) { setNameDraft(customTheme.name); setError('Theme name must be between 1 and 64 characters.'); return; }
        updateTheme({ name: nextName });
      }} /></label>
      <label className="theme-editor-name">Credit text<input maxLength={40} value={themeCredit.text} disabled={disabled} placeholder="Theme creator" onChange={(event) => updateThemeCredit({ text: event.target.value })} /></label>
      <small className="theme-editor-note">Shown in Interface settings as the theme creator.</small>
      <Toggle label="Link credit" description="Markdown credit text with link." checked={themeCredit.linkEnabled} disabled={disabled} onChange={(linkEnabled) => updateThemeCredit({ linkEnabled })} />
      {themeCredit.linkEnabled && <label className="theme-editor-name">Credit URL<input type="url" maxLength={2048} value={creditUrlDraft} disabled={disabled} placeholder="https://example.com" onChange={(event) => setCreditUrlDraft(event.target.value)} onBlur={saveCreditUrl} /></label>}
      <div className="theme-editor-assets">
        <Button variant="secondary" icon={Type} disabled={disabled} onClick={() => fontInputRef.current?.click()}>Upload font</Button>
        <input ref={iconInputRef} type="file" accept="image/png,.png" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadIcon(file); event.target.value = ''; }} />
        <Button variant="secondary" icon={ImagePlus} disabled={disabled} onClick={() => iconInputRef.current?.click()}>{customTheme.icon ? 'Replace icon' : 'Upload icon'}</Button>
        {customTheme.icon && <Button variant="secondary" icon={Trash2} disabled={disabled} onClick={() => updateTheme({ icon: null })}>Remove icon</Button>}
      </div>
      {customTheme.icon && <div className="theme-editor-icon-preview"><img src={`data:image/png;base64,${customTheme.icon.data}`} alt="" /><span>Custom theme icon</span></div>}
      <small className="theme-editor-note">Theme icons are PNG files, square, 128 to 1024 px, and limited to 512 KB. Fonts are limited to 1 MB.</small>
      <div className="theme-editor-name"><span>Font profile</span><AnimatedDropdown value={customTheme.fontProfile} disabled={disabled} ariaLabel="Font profile" className="theme-editor-dropdown" onChange={(value) => updateTheme({ fontProfile: value })} options={['default', 'cappuccino', 'crimson', 'neon-chiral', 'midnight', 'sunset', 'retro', 'monotone', 'kawaii'].map((profile) => ({ value: profile, label: profile === 'default' ? 'System' : profile.replace('-', ' ') }))} /></div>
      {customTheme.fonts && <>
        <input ref={licenseInputRef} type="file" accept=".txt,.md,.license,LICENSE,text/plain" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFontLicense(file); event.target.value = ''; }} />
        <label className="theme-editor-name">Font license text, optional<textarea maxLength={MAX_THEME_LICENSE_LENGTH} value={customTheme.fonts.license || ''} disabled={disabled} onChange={(event) => updateFontLicense(event.target.value)} rows={3} /></label>
        <Button variant="secondary" disabled={disabled} onClick={() => licenseInputRef.current?.click()}>{customTheme.fonts.license ? 'Replace license from file' : 'Upload license file'}</Button>
      </>}
      <fieldset className="theme-editor-colors" disabled={disabled}>
        <legend>Appearance colors</legend>
        <div className="theme-editor-appearance" role="group" aria-label="Color appearance">
          <button type="button" className={editingAppearance === 'dark' ? 'is-selected' : ''} aria-pressed={editingAppearance === 'dark'} onClick={() => setEditingAppearance('dark')}><Moon size={13} />Dark</button>
          <button type="button" className={editingAppearance === 'light' ? 'is-selected' : ''} aria-pressed={editingAppearance === 'light'} onClick={() => setEditingAppearance('light')}><Sun size={13} />Light</button>
        </div>
        {Object.entries(THEME_TOKEN_GROUPS).map(([group, tokens]) => <section key={group} className="theme-editor-color-group">
          <h4>{group === 'effects' ? 'Canvas and splash' : group[0].toUpperCase() + group.slice(1)}</h4>
          {group === 'wires and pins' && <small className="theme-editor-note">Each data type color is shared by its pin and wires.</small>}
          <div className="theme-editor-color-grid">
            {tokens.map((key) => {
              const cssVariable = CSS_VARIABLES[key] || `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
              const currentValue = effectiveTokens[key] || getComputedStyle(document.documentElement).getPropertyValue(cssVariable).trim() || '#000000';
              const label = TOKEN_LABELS[key] || key;
              return <div className="theme-editor-color" key={key}><span>{label}</span><ColorSwatchPicker className="theme-editor-color-picker" value={currentValue} alpha showValue disabled={disabled} title={`${label} color`} ariaLabel={`Choose ${label.toLowerCase()} color`} onChange={(value) => updateToken(key, value)} /></div>;
            })}
          </div>
        </section>)}
      </fieldset>
      <section className="theme-editor-surface-overrides" aria-label="Surface-specific borders and radius">
        <h4>Surface styling</h4>
        <p>Adjust border colors and radius for a screen or dialog.</p>
        <div className="theme-editor-scope-add">
          <input aria-label="New surface ID" value={scopeDraft} maxLength={70} placeholder="modal.my-dialog" disabled={disabled} onChange={(event) => setScopeDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSurfaceOverride(); } }} />
          <Button variant="secondary" size="sm" icon={Plus} disabled={disabled || !scopeDraft.trim()} onClick={addSurfaceOverride}>Add surface</Button>
        </div>
        <div className="theme-editor-name"><span>Surface</span><AnimatedDropdown value={selectedScope} disabled={disabled} ariaLabel="Surface" className="theme-editor-dropdown" onChange={setSelectedScope} options={surfaceScopes.map((scope) => ({ value: scope, label: `${scope.startsWith('screen.') ? 'Screen' : 'Dialog'} · ${scope.slice(scope.indexOf('.') + 1).replaceAll('-', ' ')}${customTheme.overrides?.[scope] ? ' · customized' : ''}` }))} /></div>
        <div className="theme-editor-color-grid theme-editor-surface-colors">
          {['borderPrimary', 'borderSecondary', 'borderTertiary'].map((key) => {
            const fallbackKey = { borderPrimary: 'borderPrimary', borderSecondary: 'borderSecondary', borderTertiary: 'borderTertiary' }[key];
            const fallback = effectiveTokens[fallbackKey] || '#777777';
            const value = selectedSurfaceOverride[key] || fallback;
            const label = TOKEN_LABELS[key];
            return <div className="theme-editor-color" key={key}><span>{label}</span><ColorSwatchPicker className="theme-editor-color-picker" value={value} alpha showValue disabled={disabled} title={`${label} color`} ariaLabel={`Choose ${label.toLowerCase()} color`} onChange={(nextColor) => updateSurfaceOverride(key, nextColor)} /></div>;
          })}
        </div>
        <label className="theme-editor-range-row">Surface radius <output>{selectedSurfaceOverride.radius ?? customTheme.effects.surfaceRadius}px</output>
          <input className="theme-editor-range" type="range" min="0" max="16" step="1" value={selectedSurfaceOverride.radius ?? customTheme.effects.surfaceRadius} style={themeRangeStyle(selectedSurfaceOverride.radius ?? customTheme.effects.surfaceRadius, 0, 16)} disabled={disabled} onWheel={(event) => handleRangeWheel(event, Number(event.currentTarget.value), 0, 16, 1, (value) => updateSurfaceOverride('radius', value))} onChange={(event) => updateSurfaceOverride('radius', Number(event.target.value))} />
        </label>
        {customTheme.overrides?.[selectedScope] && <Button variant="secondary" size="sm" disabled={disabled} onClick={removeSurfaceOverride}>Remove surface override</Button>}
      </section>
      <label className="theme-editor-range-row">Surface corner radius <output>{customTheme.effects.surfaceRadius}px</output>
        <input className="theme-editor-range" type="range" min="0" max="12" step="1" value={customTheme.effects.surfaceRadius} style={themeRangeStyle(customTheme.effects.surfaceRadius, 0, 12)} disabled={disabled} onWheel={(event) => handleRangeWheel(event, Number(event.currentTarget.value), 0, 12, 1, (value) => updateTheme({ effects: { ...customTheme.effects, surfaceRadius: value } }))} onChange={(event) => updateTheme({ effects: { ...customTheme.effects, surfaceRadius: Number(event.target.value) } })} />
      </label>
      <label className="theme-editor-range-row">Shadow strength <output>{Math.round(customTheme.effects.shadowStrength * 100)}%</output>
        <input className="theme-editor-range" type="range" min="0" max="1" step="0.01" value={customTheme.effects.shadowStrength} style={themeRangeStyle(customTheme.effects.shadowStrength, 0, 1)} disabled={disabled} onWheel={(event) => handleRangeWheel(event, Number(event.currentTarget.value), 0, 1, 0.01, (value) => updateTheme({ effects: { ...customTheme.effects, shadowStrength: value } }))} onChange={(event) => updateTheme({ effects: { ...customTheme.effects, shadowStrength: Number(event.target.value) } })} />
      </label>
      <section className="theme-editor-splash" aria-label="Splash shader">
        <h4>Splash appearance</h4>
        <div className="theme-editor-splash-controls">
          <div className="theme-editor-name"><span>Splash profile</span><AnimatedDropdown value={customTheme.splash.profile} disabled={disabled} ariaLabel="Splash profile" className="theme-editor-dropdown" onChange={(value) => updateTheme({ splash: value === 'custom' ? activateCustomThemeShader(customTheme.splash, customTheme.splash.source || STARTER_SHADER_SOURCE) : { ...customTheme.splash, profile: value } })} options={['none', 'custom', 'cappuccino', 'crimson', 'neon-chiral', 'midnight', 'sunset', 'retro', 'monotone', 'kawaii'].map((profile) => ({ value: profile, label: profile === 'none' ? 'None' : profile.replace('-', ' ') }))} /></div>
          <label className="theme-editor-range-row">Shader strength <output>{Math.round(customTheme.splash.strength * 100)}%</output>
            <input className="theme-editor-range" type="range" min="0" max="1" step="0.01" value={customTheme.splash.strength} style={themeRangeStyle(customTheme.splash.strength, 0, 1)} disabled={disabled} onWheel={(event) => handleRangeWheel(event, Number(event.currentTarget.value), 0, 1, 0.01, (value) => updateTheme({ splash: { ...customTheme.splash, strength: value } }))} onChange={(event) => updateTheme({ splash: { ...customTheme.splash, strength: Number(event.target.value) } })} />
          </label>
        </div>
        <div className="theme-editor-sound-actions">
          <Button variant="secondary" icon={Eye} disabled={disabled} onClick={() => {
            setError('');
            openThemePreview(customTheme, editingAppearance, shaderPreviewSource, setError);
          }}>Preview in new tab</Button>
          <Button variant="secondary" icon={FileCode2} disabled={disabled || !onOpenTextStudio} onClick={editShaderSource}>Edit shader source</Button>
          <small className="theme-editor-note">GLSL ES 1.00 only. Saving activates the Custom profile. Rendering is capped to 20 FPS and 750,000 pixels. Loops are blocked.</small>
        </div>
      </section>
      <Toggle label="Cursor trail effect" description="Allow the sparkle trail when cursor effects are enabled in settings." checked={customTheme.effects.cursorTrail === true} disabled={disabled} onChange={(value) => updateTheme({ effects: { ...customTheme.effects, cursorTrail: value } })} />
      <section className="theme-editor-surface-overrides" aria-label="Cursor trail profile">
        <h4>Cursor trail details</h4>
        <div className="theme-editor-sound-actions">
          <Button variant="secondary" icon={FileCode2} disabled={disabled || !onOpenTextStudio} onClick={editCursorTrailProfile}>Edit trail profile</Button>
          <Button variant="secondary" disabled={disabled} onClick={resetCursorTrailProfile}>Reset</Button>
        </div>
      </section>
      <section className="theme-editor-surface-overrides" aria-label="Theme sound profile">
        <h4>Interface sounds</h4>
        <div className="theme-editor-sound-actions">
          <Button variant="secondary" icon={FileCode2} disabled={disabled || !onOpenTextStudio} onClick={editSoundProfile}>Edit sound profile</Button>
          <AnimatedDropdown value={previewSoundId} disabled={disabled} ariaLabel="Sound to preview" className="theme-editor-dropdown theme-editor-sound-dropdown" onChange={setPreviewSoundId} options={['click', 'cut', 'success', 'error', 'warning', 'neutral'].map((id) => ({ value: id, label: id[0].toUpperCase() + id.slice(1) }))} />
          <Button variant="secondary" icon={Volume2} disabled={disabled} onClick={() => void previewSound()}>Preview</Button>
          <Button variant="secondary" disabled={disabled} onClick={resetSoundProfile}>Reset</Button>
        </div>
      </section>
    </>}
    {error && <p className="theme-editor-error" role="alert">{error}</p>}
  </section>;
}