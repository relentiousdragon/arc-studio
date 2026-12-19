import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Palette } from 'lucide-react';
import { AuthAuroraCanvas } from './components/splash/AuthAuroraCanvas.jsx';
import { arcEvents } from './core/ArcEvents.js';
import { createCustomThemeFromPreset, applyThemePreset, getSplashShaderSettings } from './core/themeEngine.js';
import { validateThemeDocument, validateThemeShaderSource } from './core/customTheme.js';
import './styles/index.css';

const nonce = new URLSearchParams(window.location.search).get('nonce');
//
function ThemePreviewApp() {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!nonce || !window.opener) {
      setError('Open this page from the Theme Editor to preview a theme.');
      return undefined;
    }

    const handleMessage = (event) => {
      if (event.origin !== window.location.origin || event.source !== window.opener
        || event.data?.type !== 'arc-theme-preview-data' || event.data?.nonce !== nonce) return;
      window.clearTimeout(timeoutId);
      try {
        const theme = validateThemeDocument(event.data.theme);
        const appearance = event.data.appearance === 'light' ? 'light' : 'dark';
        const shaderSource = validateThemeShaderSource(event.data.shaderSource || '');
        const releaseChannel = window.__ARC_STUDIO_CONFIG__?.releaseChannel || 'stable';
        applyThemePreset(document.documentElement, theme.fontProfile, appearance, releaseChannel, 'auto', theme);
        document.title = `${theme.name} | Theme preview`;
        setError('');
        setPreview({ theme, appearance, shaderSource, releaseChannel });
      } catch (failure) {
        setError(failure.message || 'The theme preview could not be loaded.');
      }
    };

    const timeoutId = window.setTimeout(() => {
      setError('Theme preview data was not received. Close this tab and reopen the preview from the Theme Editor.');
    }, 15000);
    window.addEventListener('message', handleMessage);
    window.opener.postMessage({ type: 'arc-theme-preview-ready', nonce }, window.location.origin);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  useEffect(() => arcEvents.on('toast:notify', (notice) => {
    if (notice?.title === 'Custom shader fallback') console.warn(notice.message);
  }), []);

  if (error) return <main className="theme-preview-message" role="alert">{error}</main>;
  if (!preview) return <main className="theme-preview-message" role="status">Preparing theme preview…</main>;

  const { theme, appearance, shaderSource, releaseChannel } = preview;
  const profile = theme.splash.profile;
  const shaderSettings = getSplashShaderSettings(profile, appearance);
  const defaults = createCustomThemeFromPreset(theme.fontProfile).tokens[appearance];
  const tokens = { ...defaults, ...(theme.tokens?.[appearance] || {}) };
  const strength = profile === 'none' ? 0
    : profile === 'custom' ? theme.splash.strength
      : shaderSettings.strength * theme.splash.strength;
  return <main className="theme-preview-page" data-theme={appearance} data-color-theme="custom" data-release-channel={releaseChannel} aria-label="Shader preview">
    <AuthAuroraCanvas
      customShaderSource={profile === 'custom' ? shaderSource : ''}
      forceVisible
      strengthOverride={strength}
      styleOverride={shaderSettings.style}
      appearanceOverride={appearance}
      accentOverride={tokens.splashAmbiencePrimary || tokens.accent}
      secondaryOverride={tokens.splashAmbienceSecondary || tokens.accentSecondary}
    />
  </main>;
}

ReactDOM.createRoot(document.getElementById('root')).render(<ThemePreviewApp />);
