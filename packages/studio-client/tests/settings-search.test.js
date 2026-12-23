import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getEditorSettingsSearchItems } from '../src/components/palette/settingsSearch.js';

const settingsSource = await readFile(new URL('../src/components/modals/EditorSettingsModal.jsx', import.meta.url), 'utf8');
//
test('settings search targets are unique and resolve to editor controls', () => {
  const items = getEditorSettingsSearchItems({ desktopMode: true, localWorkspace: true, passkeysSupported: true, cursorTrailAvailable: true });
  const ids = items.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(items.some(({ targetId }) => targetId === 'node-abstraction'));
  for (const item of items.filter(({ targetId }) => !targetId.startsWith('shortcut-'))) {
    assert.ok(
      settingsSource.includes(`searchId="${item.targetId}"`) || settingsSource.includes(`data-setting-id="${item.targetId}"`),
      `${item.targetId} should identify a setting control`
    );
  }
});

test('settings search respects workspace, platform, and theme availability', () => {
  const browserItems = getEditorSettingsSearchItems();
  assert.ok(!browserItems.some(({ targetId }) => targetId === 'discord-rpc' || targetId === 'passkeys' || targetId === 'reset-local-data'));
  assert.ok(browserItems.some(({ targetId }) => targetId === 'compact-context-menus'));
  const localDesktopItems = getEditorSettingsSearchItems({ desktopMode: true, localWorkspace: true, cursorTrailAvailable: true });
  assert.ok(localDesktopItems.some(({ targetId }) => targetId === 'cursor-trail'));
  assert.ok(!localDesktopItems.some(({ targetId }) => targetId === 'passkeys'));
  const hostedDesktopItems = getEditorSettingsSearchItems({ desktopMode: true, externalWorkspace: true, passkeysSupported: true, customTheme: true });
  assert.ok(hostedDesktopItems.some(({ targetId }) => targetId === 'passkeys'));
  assert.ok(!hostedDesktopItems.some(({ targetId }) => targetId === 'app-icon' || targetId === 'cursor-trail'));
});
