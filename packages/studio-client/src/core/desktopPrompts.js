import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { readAppStorage } from './storage.js';

const activeDesktopPromptLabels = new Set();
//
export function isDesktopPromptActive(label) {
  return typeof label === 'string' && activeDesktopPromptLabels.has(label);
}

function currentPromptThemeChoice() {
  const saved = readAppStorage('arc_theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return 'system';
}

function currentPromptTheme() {
  const choice = currentPromptThemeChoice();
  if (choice !== 'system') return choice;
  return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function currentPromptColorTheme() {
  return readAppStorage('arc_color_theme', 'default') || 'default';
}

export async function closeDesktopPrompts() {
  if (!window.__ARC_STUDIO_CONFIG__?.desktop) return;
  activeDesktopPromptLabels.clear();
  await invoke('close_desktop_prompts');
}

export async function showDesktopPrompt(prompt) {
  const requestId = globalThis.crypto?.randomUUID?.();
  if (!requestId) throw new Error('This device could not create a secure prompt identifier.');
  const promptLabel = `arc-prompt-${requestId}`;

  let unlisten;
  let resolveResponse;
  const response = new Promise((resolve) => { resolveResponse = resolve; });
  unlisten = await listen('arc:desktop-prompt-response', (event) => {
    if (event.payload?.requestId !== requestId) return;
    resolveResponse(event.payload.response ?? null);
  });
  activeDesktopPromptLabels.add(promptLabel);

  try {
    await invoke('open_desktop_prompt', { requestId, payload: {
      ...prompt,
      clientContext: {
        ...(window.__ARC_STUDIO_CONFIG__ || {}),
        desktop: true,
        startupProjectId: window.__ARC_ACTIVE_PROJECT_ID__ || window.__ARC_STUDIO_CONFIG__?.startupProjectId || ''
      },
      themeChoice: prompt.themeChoice || currentPromptThemeChoice(),
      theme: prompt.theme || currentPromptTheme(),
      colorTheme: prompt.colorTheme || currentPromptColorTheme(),
      releaseChannel: prompt.releaseChannel || window.__ARC_STUDIO_CONFIG__?.releaseChannel || 'stable'
    } });
    return await response;
  } finally {
    activeDesktopPromptLabels.delete(promptLabel);
    unlisten?.();
  }
}
