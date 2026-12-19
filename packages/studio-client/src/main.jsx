import React from 'react';
import ReactDOM from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { App } from './App.jsx';
import { ProjectPropertiesWindow } from './components/windows/ProjectPropertiesWindow.jsx';
import { AppCrashScreen, RenderErrorBoundary } from './components/ui/RenderErrorBoundary.jsx';
import { closeDesktopPrompts } from './core/desktopPrompts.js';
import { readAppStorage } from './core/storage.js';
import { applyThemePreset, normalizeThemePreset } from './core/themeEngine.js';
import { validateThemeDocument } from './core/customTheme.js';
import { resolveSafeMode } from './core/safeMode.js';
import './styles/index.css';
const safeMode = resolveSafeMode();
const savedTheme = safeMode ? null : readAppStorage('arc_theme');
const windowTheme = window.__ARC_PROJECT_PROPERTIES__?.theme;
const initialTheme = !safeMode && (windowTheme === 'light' || windowTheme === 'dark')
  ? windowTheme
  : savedTheme === 'light' || savedTheme === 'dark' ? savedTheme
  : window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
const initialColorTheme = safeMode ? 'default' : normalizeThemePreset(window.__ARC_PROJECT_PROPERTIES__?.colorTheme || readAppStorage('arc_color_theme'));
let initialAppIconTheme = 'auto';
let initialCustomTheme = null;
if (!safeMode) {
  try { initialAppIconTheme = JSON.parse(readAppStorage('arc_editor_settings') || '{}')?.appIconTheme || 'auto'; } catch {}
  try { initialCustomTheme = validateThemeDocument(JSON.parse(readAppStorage('arc_custom_theme', 'null'))); } catch {}
}
applyThemePreset(document.documentElement, initialColorTheme, initialTheme, window.__ARC_STUDIO_CONFIG__?.releaseChannel || 'stable', initialAppIconTheme, initialCustomTheme);
if (window.__ARC_STUDIO_CONFIG__?.desktop && !window.__ARC_PROJECT_PROPERTIES__) {
  const themeChoice = !safeMode && (savedTheme === 'light' || savedTheme === 'dark') ? savedTheme : 'system';
  void invoke('set_application_theme', { choice: themeChoice }).catch(() => {});
}
const handleRenderError = () => {
  void closeDesktopPrompts().catch(() => {});
  if (window.__ARC_STUDIO_CONFIG__?.desktop) {
    void invoke('show_main_window_after_startup').catch(() => {});
  }
};
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {import.meta.env.DEV && new URLSearchParams(window.location.search).has('error-preview')
      ? <AppCrashScreen />
      : <RenderErrorBoundary onError={handleRenderError} fallback={<AppCrashScreen />}>
        {window.__ARC_PROJECT_PROPERTIES__
          ? <ProjectPropertiesWindow data={window.__ARC_PROJECT_PROPERTIES__} />
          : <App />}
      </RenderErrorBoundary>}
  </React.StrictMode>
);

if (import.meta.env.PROD && !window.__ARC_STUDIO_CONFIG__?.desktop && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js', { scope: '/' }).catch(() => {});
  }, { once: true });
}
