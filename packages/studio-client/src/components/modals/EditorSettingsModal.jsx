import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, ExternalLink, Github, Info, Keyboard, RefreshCw, RotateCcw, Scale, Upload } from 'lucide-react';
import { confirm as confirmNative, message as messageNative } from '@tauri-apps/plugin-dialog';
import { Modal } from '../ui/Modal.jsx';
import { Toggle, SelectInput, TextInput } from '../ui/Inputs.jsx';
import { Button } from '../ui/Button.jsx';
import { PasskeySettingsSection } from './PasskeySettingsSection.jsx';
import { arcEvents } from '../../core/ArcEvents.js';
import { requestDesktopNotificationPermission } from '../../core/desktopNotifications.js';
import { DEFAULT_SHORTCUTS, formatShortcut, getBrowserShortcutReservation, getDefaultShortcut, getShortcutReservation, normalizeShortcutBinding, shortcutFromEvent } from '../../core/shortcuts.js';
import { apiUrl } from '../../core/api.js';
import { THEME_PRESETS, getAppIconPath, getThemeVisualEffects, normalizeAppIconChoice, normalizeThemePreset } from '../../core/themeEngine.js';
import { readThemeFileForReview, validateThemeCreditUrl } from '../../core/customTheme.js';
import studioPackage from '../../../package.json';
import chezcordPackage from '../../../../chezcord/package.json';
import thirdPartyNotices from '../../../../../THIRD_PARTY_NOTICES.md?raw';
import { MarkdownPreview } from '../panels/MarkdownPreview.jsx';
//
const tabs = [
  { id: 'canvas', label: 'Canvas' },
  { id: 'interface', label: 'Interface' },
  { id: 'security', label: 'Security' },
  { id: 'collaboration', label: 'Collaboration' },
  { id: 'discord', label: 'Discord RPC' },
  { id: 'shortcuts', label: 'Keyboard shortcuts' },
  { id: 'logs', label: 'Logs' },
  { id: 'about', label: 'About' }
];
const shortcutActions = [
  ['newGraph', 'New graph'],
  ['newBlankGraph', 'New blank graph'],
  ['switchTabNext', 'Next graph tab'],
  ['switchTabPrevious', 'Previous graph tab'],
  ['closeTab', 'Close active graph tab'],
  ['connectGateway', 'Connect / disconnect gateway'],
  ['cycleTheme', 'Cycle color palette'],
  ['cycleThemePrevious', 'Cycle color palette backward'],
  ['renameNode', 'Rename selected node'],
  ['reloadStudio', 'Reload ARC Studio'],
  ['toggleConsole', 'Toggle server console'],
  ['toggleEditorLock', 'Toggle active tab lock'],
  ['togglePreviewMode', 'Toggle interactive preview'],
  ['addNode', 'Add node'],
  ['arrangeNodes', 'Arrange nodes'],
  ['toggleLibrary', 'Toggle Library'],
  ['openSearch', 'Open node search'],
  ['addNote', 'Add note'],
  ['emojiPicker', 'Open emoji picker'],
  ['exportBot', 'Export bot'],
  ['saveGraph', 'Save graph'],
  ['undo', 'Undo'],
  ['redo', 'Redo']
];

const DISCORD_INVITE_URL = 'https://discord.gg/FMv3T6XSyq';

function openExternal(event) {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (typeof invoke !== 'function') return;
  event.preventDefault();
  invoke('open_external_url', { url: event.currentTarget.href }).catch(() => {});
}

function openDiscordInvite() {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (typeof invoke === 'function') {
    invoke('open_external_url', { url: DISCORD_INVITE_URL }).catch(() => {});
    return;
  }
  window.open(DISCORD_INVITE_URL, '_blank', 'noopener,noreferrer');
}

export function EditorSettingsModal({ isOpen, onClose, settings, onUpdateSettings, onAutoLayout, onExportGraph, onResetLocalData, themeChoice = 'system', appearanceMode = 'dark', onThemeChange, colorTheme = 'default', onColorThemeChange, customTheme = null, onCustomThemeChange, onReviewTheme, safeMode = false, onSafeModeChange, desktopMode = false, hideWindowClose = false, nativeWindow = false, initialTab = 'canvas', initialSettingId = '', aboutOnly = false, localWorkspace = false, externalWorkspace = false, passkeysSupported = false, canResetLocalWorkspace = false, canManageClientAccess = false, platform = '', appUpdate = null, serverUpdate = null, stableUpdateReady = null, downloadedUpdateReady = null, updateInstalling = false, checkingForUpdates = false, updateCheckCooldownUntil: externalUpdateCheckCooldownUntil = 0, updateCheckError = '', releaseChannel = 'stable', onOpenStudioUpdate, onCheckForUpdates, networkOnline = true, authToken = '', activeProjectId = '', workspaceOrigin = '', canManageLogRetention = false, canManageActivityWebhook = false, idleDisconnectMinutes = 15, canManageIdleDisconnect = false, onSetIdleDisconnectMinutes }) {
  const [activeTab, setActiveTab] = useState(() => tabs.some((tab) => tab.id === initialTab) ? initialTab : 'canvas');
  const [recording, setRecording] = useState(null);
  const [shortcutCaptureError, setShortcutCaptureError] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetPending, setResetPending] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [updateCheckCooldownUntil, setUpdateCheckCooldownUntil] = useState(() => Number(externalUpdateCheckCooldownUntil) || 0);
  const [updateCheckClock, setUpdateCheckClock] = useState(Date.now());
  const updateCheckStartingRef = useRef(false);
  const themeFileInputRef = useRef(null);
  const [themeImportError, setThemeImportError] = useState('');
  useEffect(() => {
    if (isOpen && tabs.some((tab) => tab.id === initialTab)) setActiveTab(initialTab);
  }, [initialTab, isOpen]);
  useEffect(() => {
    if (!isOpen || !initialSettingId || activeTab !== initialTab) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const target = [...document.querySelectorAll('[data-setting-id]')].find((element) => element.dataset.settingId === initialSettingId);
      if (!target) return;
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const focusTarget = target.matches('button, input, select, textarea')
        ? target
        : target.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      focusTarget?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, initialSettingId, initialTab, isOpen]);
  const [logRetention, setLogRetention] = useState('default');
  const [logRetentionMessage, setLogRetentionMessage] = useState('');
  const [activityWebhookStatus, setActivityWebhookStatus] = useState({ configured: false, enabled: false, environmentConfigured: false, source: 'none' });
  const [activityWebhookUrl, setActivityWebhookUrl] = useState('');
  const [activityWebhookMessage, setActivityWebhookMessage] = useState('');
  const [activityWebhookLoading, setActivityWebhookLoading] = useState(false);
  const [activityWebhookSaving, setActivityWebhookSaving] = useState(false);
  const [allowUnknownClients, setAllowUnknownClients] = useState(false);
  const [clientAccessLoading, setClientAccessLoading] = useState(false);
  const [clientAccessSaving, setClientAccessSaving] = useState(false);
  const [clientAccessMessage, setClientAccessMessage] = useState('');
  const canvasQuality = ['auto', 'fast', 'optimal', 'quality'].includes(settings.canvasQuality) ? settings.canvasQuality : 'fast';
  const updateCheckCooldownSeconds = Math.max(0, Math.ceil((updateCheckCooldownUntil - updateCheckClock) / 1000));
  useEffect(() => {
    const incomingUntil = Number(externalUpdateCheckCooldownUntil) || 0;
    if (incomingUntil > Date.now()) setUpdateCheckCooldownUntil((current) => Math.max(current, incomingUntil));
  }, [externalUpdateCheckCooldownUntil]);
  useEffect(() => {
    if (!updateCheckCooldownUntil) return undefined;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setUpdateCheckClock(now);
      if (now >= updateCheckCooldownUntil) setUpdateCheckCooldownUntil(0);
    }, 250);
    return () => window.clearInterval(timer);
  }, [updateCheckCooldownUntil]);
  const handleCheckForUpdates = async () => {
    if (checkingForUpdates || updateCheckCooldownSeconds || updateCheckStartingRef.current || !networkOnline) return;
    updateCheckStartingRef.current = true;
    setUpdateCheckCooldownUntil(Date.now() + 5000);
    try {
      const result = await onCheckForUpdates?.();
      const returnedUntil = Number(result?.cooldownUntil) || 0;
      if (returnedUntil) setUpdateCheckCooldownUntil(returnedUntil);
    } finally {
      updateCheckStartingRef.current = false;
    }
  };
  const update = (key, value) => onUpdateSettings({ ...settings, [key]: value });
  const shortcuts = { ...DEFAULT_SHORTCUTS, redo: getDefaultShortcut('redo', platform), ...(settings.shortcuts || {}) };
  if (!Object.prototype.hasOwnProperty.call(settings.shortcuts || {}, 'redo') || settings.shortcuts.redo === DEFAULT_SHORTCUTS.redo) shortcuts.redo = getDefaultShortcut('redo', platform);
  if (!Object.prototype.hasOwnProperty.call(settings.shortcuts || {}, 'toggleEditorLock') || settings.shortcuts.toggleEditorLock === DEFAULT_SHORTCUTS.toggleEditorLock) shortcuts.toggleEditorLock = getDefaultShortcut('toggleEditorLock', platform);
  const themeCredit = customTheme?.credit;
  const themeCreditText = themeCredit?.text?.trim() || 'Custom Theme Active';
  const themeCreditUrl = themeCredit?.text?.trim() && themeCredit.linkEnabled ? validateThemeCreditUrl(themeCredit.url || '') : '';
  const openThemeCreditLink = async (event) => {
    event.preventDefault();
    if (!themeCreditUrl) return;
    const message = `This link is credited by “${themeCreditText}” for the “${customTheme.name}” theme.\n\nDestination: ${themeCreditUrl}\n\nOpen this link?`;
    let accepted;
    if (desktopMode) {
      try {
        accepted = await confirmNative(message, {
          title: 'Open theme credit link?',
          kind: 'info',
          okLabel: 'Open link',
          cancelLabel: 'Cancel'
        });
      } catch (error) {
        console.warn('[ARC] Native theme credit confirmation is unavailable. Using browser confirmation.', error);
        accepted = window.confirm(message);
      }
    } else accepted = window.confirm(message);
    if (!accepted) return;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (desktopMode && typeof invoke === 'function') {
      try { await invoke('open_external_url', { url: themeCreditUrl }); }
      catch (error) { arcEvents.emit('toast:notify', { title: 'Could not open theme link', message: error.message || 'The theme credit link could not be opened.', type: 'error' }); }
      return;
    }
    if (desktopMode) {
      arcEvents.emit('toast:notify', { title: 'Could not open theme link', message: 'The desktop link handler is unavailable.', type: 'error' });
      return;
    }
    window.open(themeCreditUrl, '_blank', 'noopener,noreferrer');
  };
  const confirmLocalReset = async () => {
    if (resetPending || !resetPassword || !canResetLocalWorkspace) return;
    setResetPending(true);
    setResetError('');
    try { await onResetLocalData?.(resetPassword); }
    catch (error) {
      setResetError(typeof error === 'string' ? error : error?.message || 'Could not reset local data.');
      setResetPending(false);
      setConfirmResetOpen(false);
    }
  };
  const requestLocalReset = async (event) => {
    event.preventDefault();
    if (!resetPassword || resetPending || !localWorkspace || !canResetLocalWorkspace) return;
    setResetError('');
    if (desktopMode) {
      try {
        const accepted = await confirmNative('This deletes local projects, graphs, bot tokens, credentials, plugins, snapshots, variables, and editor settings. ARC Studio will restart and return to first time setup.', {
          title: 'Delete all Local Workspace data?',
          kind: 'warning',
          okLabel: 'Delete everything',
          cancelLabel: 'Cancel'
        });
        if (accepted) await confirmLocalReset();
        return;
      } catch (error) {
        console.warn('[ARC] Native reset confirmation is unavailable. Using the in app confirmation.', error);
      }
    }
    setConfirmResetOpen(true);
  };

  useEffect(() => {
    if (activeTab === 'security' && (!externalWorkspace || !passkeysSupported)) setActiveTab('canvas');
  }, [activeTab, externalWorkspace, passkeysSupported]);

  useEffect(() => {
    if (!recording || !isOpen) return undefined;
    const onKeyDown = (event) => {
      if (window.__ARC_STUDIO_PROMPT_BLOCKED__) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') { setRecording(null); setShortcutCaptureError(''); return; }
      const binding = shortcutFromEvent(event);
      if (!binding) return;
      const normalizedBinding = normalizeShortcutBinding(binding, platform);
      const currentBinding = normalizeShortcutBinding(shortcuts[recording], platform);
      const reservation = getShortcutReservation(binding, platform)
        || (!desktopMode ? getBrowserShortcutReservation(binding, platform) : '');
      if (reservation && normalizedBinding !== currentBinding) { setShortcutCaptureError(reservation); return; }
      const conflicts = shortcutActions.filter(([key]) => key !== recording && shortcuts[key] && normalizeShortcutBinding(shortcuts[key], platform) === normalizedBinding);
      const nextShortcuts = { ...shortcuts, [recording]: binding };
      conflicts.forEach(([key]) => { nextShortcuts[key] = ''; });
      update('shortcuts', nextShortcuts);
      setRecording(null);
      setShortcutCaptureError(conflicts.length
        ? `Shortcut moved from ${conflicts.map(([key, label]) => `“${label}”`).join(', ')}.`
        : '');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, isOpen, settings, platform, desktopMode]);

  useEffect(() => {
    if (!isOpen) { setRecording(null); setShortcutCaptureError(''); }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'logs' || !authToken) return undefined;
    let active = true;
    fetch(apiUrl('/api/projects/log-retention'), { headers: { 'x-arc-token': authToken } }).then((response) => response.json()).then((data) => {
      if (active) setLogRetention(data.retentionDays == null ? 'default' : String(data.retentionDays));
    }).catch(() => { if (active) setLogRetentionMessage('Could not load this project’s retention setting.'); });
    return () => { active = false; };
  }, [isOpen, activeTab, authToken, activeProjectId]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'collaboration' || !authToken || !externalWorkspace) return undefined;
    if (!networkOnline) { setClientAccessMessage('Connect to the workspace to load this setting.'); return undefined; }
    let active = true;
    setClientAccessLoading(true);
    fetch(apiUrl('/api/client-access'), { headers: { 'x-arc-token': authToken } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load client access settings.');
        if (active) { setAllowUnknownClients(data.allowUnknownClients === true); setClientAccessMessage(''); }
      })
      .catch((error) => { if (active) setClientAccessMessage(error.message || 'Could not load client access settings.'); })
      .finally(() => { if (active) setClientAccessLoading(false); });
    return () => { active = false; };
  }, [isOpen, activeTab, authToken, externalWorkspace, networkOnline]);

  const saveClientAccess = async (allow) => {
    if (!canManageClientAccess) return;
    setClientAccessSaving(true);
    setClientAccessMessage('Saving…');
    try {
      const response = await fetch(apiUrl('/api/client-access'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ allowUnknownClients: allow })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save client access settings.');
      setAllowUnknownClients(data.allowUnknownClients === true);
      setClientAccessMessage(data.allowUnknownClients ? 'Unknown clients are allowed.' : 'Only ARC Studio clients are allowed.');
    } catch (error) { setClientAccessMessage(error.message || 'Could not save client access settings.'); }
    finally { setClientAccessSaving(false); }
  };

  useEffect(() => {
    if (!isOpen || activeTab !== 'logs' || !authToken || !canManageActivityWebhook || (desktopMode && localWorkspace)) return undefined;
    if (!networkOnline) { setActivityWebhookMessage('Connect to the workspace to load webhook settings.'); return undefined; }
    let active = true;
    setActivityWebhookLoading(true);
    fetch(apiUrl('/api/activity-webhook/settings'), { headers: { 'x-arc-token': authToken } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load activity webhook settings.');
        if (active) { setActivityWebhookStatus(data); setActivityWebhookMessage(''); }
      })
      .catch((error) => { if (active) setActivityWebhookMessage(error.message || 'Could not load activity webhook settings.'); })
      .finally(() => { if (active) setActivityWebhookLoading(false); });
    return () => { active = false; };
  }, [isOpen, activeTab, authToken, activeProjectId, canManageActivityWebhook, desktopMode, localWorkspace, networkOnline]);

  const saveActivityWebhookSettings = async (changes) => {
    setActivityWebhookSaving(true);
    setActivityWebhookMessage('Saving…');
    try {
      const response = await fetch(apiUrl('/api/activity-webhook/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify(changes)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save activity webhook settings.');
      setActivityWebhookStatus(data);
      setActivityWebhookMessage('Saved.');
      if (Object.hasOwn(changes, 'url') || changes.clearUrl) setActivityWebhookUrl('');
    } catch (error) {
      setActivityWebhookMessage(error.message || 'Could not save activity webhook settings.');
    } finally {
      setActivityWebhookSaving(false);
    }
  };

  const saveLogRetention = async (value) => {
    setLogRetention(value);
    setLogRetentionMessage('Saving…');
    try {
      const response = await fetch(apiUrl('/api/projects/log-retention'), { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify({ retentionDays: value === 'default' ? null : value === 'forever' ? 'forever' : Number(value) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save the retention setting.');
      setLogRetentionMessage(`Saved · ${data.effectiveRetentionDays === 'forever' || Number(data.effectiveRetentionDays) === 0 ? 'kept forever' : `kept ${data.effectiveRetentionDays} days`}`);
    } catch (error) { setLogRetentionMessage(error.message || 'Could not save the retention setting.'); }
  };

  return <Modal isOpen={isOpen} onClose={onClose} title={aboutOnly ? 'About ARC Studio' : 'Editor settings'} subtitle={aboutOnly ? undefined : 'Customize your workspace'} panelClassName={`modal-editor-settings${aboutOnly ? ' is-about-only' : ''}${safeMode ? ' is-safe-mode' : ''}`} showCloseButton={!hideWindowClose} nativeWindow={nativeWindow} hideHeader={nativeWindow}>
    {!aboutOnly && <div className="settings-tabs" role="tablist" aria-label="Editor settings sections">
      {tabs.map((tab) => {
        const securityDisabledReason = !externalWorkspace
          ? 'Passkeys are available in hosted and external workspaces.'
          : !passkeysSupported ? 'This workspace version does not support passkeys. Update the workspace server to add them.' : '';
        const disabled = (tab.id === 'discord' && !desktopMode)
          || (tab.id === 'security' && Boolean(securityDisabledReason));
        return <button key={tab.id} type="button" role="tab" aria-selected={!disabled && activeTab === tab.id} aria-disabled={disabled || undefined} disabled={disabled} title={tab.id === 'security' && securityDisabledReason ? securityDisabledReason : undefined} className={`settings-tab ${activeTab === tab.id && !disabled ? 'is-active' : ''} ${disabled ? 'is-disabled' : ''}`} onClick={() => !disabled && setActiveTab(tab.id)}>{tab.label}{tab.id === 'about' && serverUpdate && <span className="update-indicator-dot" aria-label="Server update available" />}</button>;
      })}
    </div>}

    {activeTab === 'canvas' && <div className="settings-section settings-tab-content">
      <div className="settings-section-heading"><span>Canvas behavior</span></div>
      <div className="appearance-choice-setting" data-setting-id="canvas-quality">
        <span className="appearance-choice-label">Canvas quality</span>
        <div className="appearance-choice-cards canvas-quality-choice-cards" role="radiogroup" aria-label="Canvas quality">
          {[{ value: 'auto', label: 'Auto' }, { value: 'fast', label: 'Fast' }, { value: 'optimal', label: 'Optimal' }, { value: 'quality', label: 'Quality' }].map((option) => <button key={option.value} type="button" role="radio" aria-checked={canvasQuality === option.value} className={`appearance-choice-card${canvasQuality === option.value ? ' is-selected' : ''}`} onClick={() => update('canvasQuality', option.value)}>{option.label}</button>)}
        </div>
      </div>
      <Toggle searchId="node-abstraction" label="Node abstraction" description="Replace nodes with abstract cards below 30% zoom. Wire editing is disabled while abstraction is active." checked={settings.nodeAbstraction === true} onChange={(value) => update('nodeAbstraction', value)} />
      <Toggle searchId="canvas-minimap" label="Show minimap" description="Show automatically on graphs with more than 27 nodes. Hold Shift + Space to toggle it for the current graph." checked={settings.showMinimap === true} onChange={(value) => update('showMinimap', value)} />
      <Toggle searchId="canvas-sections-notes" label="Show Sections and Notes bar" description="Show the graph sections and notes list in the top left of the canvas." checked={settings.showCanvasTimeline !== false} onChange={(value) => update('showCanvasTimeline', value)} />
      <Toggle searchId="snap-to-grid" label="Snap to grid" description="Align nodes to the visible grid while dragging. Hold Shift to bypass snapping." checked={settings.snapToGrid ?? true} onChange={(value) => update('snapToGrid', value)} />
      <Toggle searchId="zoom-canvas-wheel" label="Zoom with mouse wheel" description="Zoom the canvas without holding Ctrl or ⌘" checked={settings.zoomCanvasWithScroll ?? false} onChange={(value) => update('zoomCanvasWithScroll', value)} />
      <Toggle searchId="right-click-pan" label="Right-click to pan canvas" description="Drag with right-click to move the canvas and use left-click for its context menu" checked={settings.canvasRightClickPan ?? false} onChange={(value) => update('canvasRightClickPan', value)} />
      <Toggle searchId="canvas-grid" label="Canvas grid" description="Show the canvas dot pattern" checked={settings.showGrid ?? true} onChange={(value) => update('showGrid', value)} />
      <Toggle searchId="execution-pulse" label="Execution pulse" description="Animate active connections" checked={settings.wirePulse ?? true} onChange={(value) => update('wirePulse', value)} />
      <Toggle searchId="magnetic-sockets" label="Magnetic sockets" description="Assist wire placement near pins" checked={settings.magneticSnap ?? true} onChange={(value) => update('magneticSnap', value)} />
      <Toggle searchId="progressive-socket-reveal" label="Reveal extra sockets on demand" description="Show extra sockets when needed." checked={settings.progressiveSocketReveal !== false} onChange={(value) => update('progressiveSocketReveal', value)} />
      <Toggle searchId="pin-descriptions" label="Always show socket hints" description="Show the socket’s purpose whenever you hover it" checked={settings.pinDescriptionsAlways ?? false} onChange={(value) => update('pinDescriptionsAlways', value)} />
      <Toggle searchId="double-click-wire-cut" label="Double-click wires to cut" description="Use a single click to pick up and reroute a wire" checked={settings.doubleClickWireToCut ?? false} onChange={(value) => update('doubleClickWireToCut', value)} />
      <Toggle searchId="modifier-wire-cut" label={`Cut wires only with ${platform === 'macos' ? 'Option' : 'Alt'}`} description={`Require holding ${platform === 'macos' ? 'Option' : 'Alt'} to cut wires with click or drag`} checked={settings.requireModifierToCutWires ?? false} onChange={(value) => update('requireModifierToCutWires', value)} />
      <SelectInput searchId="connection-style" label="Connection style" value={settings.wireStyle || 'bezier'} options={[{ value: 'bezier', label: 'Bezier' }, { value: 'straight', label: 'Straight' }]} onChange={(value) => update('wireStyle', value)} />
      <Toggle searchId="reduce-motion" label="Reduce motion" description="Use shorter transitions and disable decorative animation" checked={settings.reduceMotion ?? false} onChange={(value) => update('reduceMotion', value)} />
      <SelectInput searchId="ui-scale" label="UI scale" value={String(settings.uiScale || '100')} options={['80', '90', '100', '110', '120', '130', '140'].map((value) => ({ value, label: `${value}%` }))} onChange={(value) => update('uiScale', value)} />
      <small className="settings-shortcut-hint">{platform === 'macos' ? '⌘' : 'Ctrl'} + / − adjusts scale</small>
      <SelectInput searchId="font-scale" label="Font scale" value={String(settings.fontScale || '100')} options={['80', '90', '100', '110', '120', '130', '140'].map((value) => ({ value, label: `${value}%` }))} onChange={(value) => update('fontScale', value)} />
      <Toggle searchId="debug-mode" label="Debug mode" checked={settings.debugMode === true} onChange={(value) => update('debugMode', value)} />
    </div>}

    {activeTab === 'interface' && <div className="settings-section settings-tab-content">
      {safeMode && <div className="safe-mode-banner is-enabled"><div><strong>Safe mode is on</strong><span>Saved themes and editor settings are temporarily bypassed.</span></div><Button variant="secondary" size="sm" onClick={() => onSafeModeChange?.(false)}>Turn off</Button></div>}
      <div className="settings-section-heading"><span>Appearance and interaction</span></div>
      <div className="appearance-choice-setting" data-setting-id="appearance">
        <span className="appearance-choice-label">Appearance</span>
        <div className="appearance-choice-cards" role="radiogroup" aria-label="Appearance">
          {[{ value: 'system', label: 'System' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }].map((option) => <button key={option.value} type="button" role="radio" disabled={safeMode} aria-checked={themeChoice === option.value} className={`appearance-choice-card${themeChoice === option.value ? ' is-selected' : ''}`} onClick={() => onThemeChange?.(option.value)}>{option.label}</button>)}
        </div>
      </div>
      <div className={`theme-preset-setting${customTheme ? ' has-custom-theme' : ''}`}>
        <div className="theme-preset-heading"><strong>Color palette</strong><div className="theme-import-actions" data-setting-id="theme-import"><Button variant="secondary" size="sm" icon={Upload} disabled={safeMode} onClick={() => themeFileInputRef.current?.click()}>Import theme</Button></div></div>
        <input ref={themeFileInputRef} type="file" accept=".arc,application/vnd.arc-studio.theme+json" hidden onChange={async (event) => {
          const file = event.target.files?.[0];
          if (file) {
            try { onReviewTheme?.(await readThemeFileForReview(file)); setThemeImportError(''); }
            catch (error) { setThemeImportError(error.message || 'Could not read the theme file.'); }
          }
          event.target.value = '';
        }} />
        <div className={`theme-preset-stage${customTheme ? ' is-custom' : ''}`}>
        <div className="theme-preset-grid" data-setting-id="theme-palette" role="radiogroup" aria-label="Color palette" aria-disabled={Boolean(customTheme || safeMode)}>
          {THEME_PRESETS.map((preset) => {
            const selected = normalizeThemePreset(colorTheme) === preset.id;
            const isLightPreview = appearanceMode === 'light';
            const swatches = preset.id === 'default'
              ? isLightPreview
                ? ['#f1f3f5', '#ffffff', releaseChannel === 'nightly' ? '#7350c8' : '#367fb4']
                : ['#14171b', '#20242a', releaseChannel === 'nightly' ? '#b39aff' : '#70b9e8']
              : isLightPreview ? preset.lightSwatches : preset.swatches;
            return <button
              key={preset.id}
              type="button"
              className={`theme-preset-card${selected ? ' is-selected' : ''}`}
              role="radio"
              disabled={Boolean(customTheme || safeMode)}
              aria-checked={selected}
              aria-label={preset.label}
              style={{ '--theme-swatch-page': swatches[0], '--theme-swatch-surface': swatches[1], '--theme-swatch-accent': swatches[2] }}
              onClick={() => onColorThemeChange?.(preset.id)}
            >
              <span className="theme-preset-preview" aria-hidden="true"><i /><i /><b /></span>
              <span className="theme-preset-card-copy"><strong>{preset.label}</strong></span>
            </button>;
          })}
        </div>
        {customTheme && <div className="theme-custom-overlay">
          <img src={customTheme.icon?.data ? `data:image/png;base64,${customTheme.icon.data}` : getAppIconPath('default', 'auto', releaseChannel, 128)} alt="" />
          <div>
            <strong>{customTheme.name}</strong>
            {themeCreditUrl
              ? <a className="theme-custom-credit-link" href={themeCreditUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${themeCreditText} credit link for ${customTheme.name}`} onClick={openThemeCreditLink}><span>{themeCreditText}</span><ExternalLink size={12} aria-hidden="true" /></a>
              : <span>{themeCreditText}</span>}
          </div>
          <Button variant="secondary" size="sm" disabled={safeMode} onClick={() => onCustomThemeChange?.(null)}>Remove</Button>
        </div>}
        </div>
        {themeImportError && <p className="theme-import-error" role="alert">{themeImportError}</p>}
      </div>
      {!customTheme && <div className="theme-preset-setting app-icon-setting" data-setting-id="app-icon">
        <div className="theme-preset-heading"><strong>App icon</strong></div>
        <div className="app-icon-grid" role="radiogroup" aria-label="App icon" aria-disabled={Boolean(safeMode)}>
          {THEME_PRESETS.map((preset) => {
            const value = preset.id === 'default' ? 'auto' : preset.id;
            const selected = normalizeAppIconChoice(settings.appIconTheme) === value;
            const iconPreset = preset.id === 'default' ? colorTheme : preset.id;
            return <button key={preset.id} type="button" disabled={Boolean(safeMode)} className={`app-icon-card${selected ? ' is-selected' : ''}`} role="radio" aria-checked={selected} aria-label={preset.id === 'default' ? 'Theme' : preset.label} onClick={() => update('appIconTheme', value)}>
              <img src={getAppIconPath(iconPreset, preset.id === 'default' ? 'auto' : value, releaseChannel, 128)} alt="" />
              <span>{preset.id === 'default' ? 'Theme' : preset.label}</span>
            </button>;
          })}
        </div>
      </div>}
      <div className="high-contrast-setting">
        <Toggle
          label="High contrast mode"
          description="Strengthen text and border contrast for accessibility."
          checked={!customTheme && settings.highContrast === true}
          disabled={Boolean(customTheme || safeMode)}
          onChange={(value) => update('highContrast', value)}
          searchId="high-contrast"
          controlPrefix={customTheme && <Info size={15} title="High contrast is unavailable while a custom theme is active." aria-label="High contrast is unavailable while a custom theme is active." />}
        />
      </div>
      <Toggle searchId="selected-node-outline-colors" label="Theme color for selected node outlines" description="Use the active palette accent instead of each node type color." checked={settings.themeColorNodeOutlines === true} disabled={safeMode} onChange={(value) => update('themeColorNodeOutlines', value)} />
      <Toggle searchId="pin-wire-colors" label="Theme colors for pins and wires" description="Use palette colors for data pins and wires. Exec keeps its theme color." checked={settings.themePinWireColors !== false} onChange={(value) => update('themePinWireColors', value)} />
      {getThemeVisualEffects(colorTheme, customTheme)?.cursorTrail && <Toggle searchId="cursor-trail" label={customTheme ? 'Custom theme cursor trail' : 'Kawaii cursor trail'} description="Leave a sparkle trail as you move the pointer." checked={settings.themeCursorTrail !== false} onChange={(value) => update('themeCursorTrail', value)} />}
      <Toggle searchId="interface-sounds" label="Interface sounds" description="Play subtle sounds for controls and notifications" checked={settings.uiSounds ?? false} onChange={(value) => update('uiSounds', value)} />
      <Toggle searchId="resize-dock-on-scroll" label="Resize dock while scrolling" description="Scroll down on the dock to open and expand it. Scroll back up to collapse and close it." checked={settings.autoResizeDockOnScroll !== false} onChange={(value) => update('autoResizeDockOnScroll', value)} />
      <Toggle searchId="frequently-used-library" label="Frequently used library items" description="Show frequently used graphs and nodes in the Library." checked={settings.showFrequentlyUsedLibraryItems !== false} onChange={(value) => update('showFrequentlyUsedLibraryItems', value)} />
      {desktopMode && <>
        <div className="settings-section-heading"><span>Native desktop behavior</span></div>
        <Toggle searchId="native-context-menus" label="Native context menus" description="Use operating system menus when you right click." checked={settings.nativeContextMenus !== false} onChange={(value) => update('nativeContextMenus', value)} />
        <Toggle searchId="native-prompt-windows" label="Native prompt windows" description="Open text and graph name prompts in separate desktop windows." checked={settings.nativePromptWindows !== false} onChange={(value) => update('nativePromptWindows', value)} />
        <Toggle searchId="native-confirmation-dialogs" label="Native confirmation dialogs" description="Use operating system dialogs for save, discard, and confirmation prompts." checked={settings.nativeDialogs !== false} onChange={(value) => update('nativeDialogs', value)} />
      </>}
      {desktopMode && <Toggle searchId="background-notifications" label="Background notifications" description="On by default. Notify when exports finish, an update is ready, or the local server fails to start. Requires system permission." checked={settings.desktopNotifications ?? true} onChange={async (value) => {
        if (!value) { update('desktopNotifications', false); return; }
        const permission = await requestDesktopNotificationPermission();
        if (permission === 'granted') {
          update('desktopNotifications', true);
          return;
        }
        await messageNative(permission === 'denied'
          ? 'ARC Studio notifications are blocked. Open System Settings, choose Notifications, select ARC Studio, and allow notifications. Then turn this setting on again.'
          : 'ARC Studio could not request notification permission. Open System Settings, choose Notifications, select ARC Studio, and allow notifications. Then turn this setting on again.', {
          title: 'Notification permission required',
          kind: 'warning'
        }).catch(() => {});
      }} />}
      <Toggle searchId="compact-context-menus" label="Compact context menus" description={desktopMode && settings.nativeContextMenus !== false ? 'Turn off native context menus to customize their spacing.' : 'Use tighter spacing in right-click menus'} checked={settings.compactContextMenus ?? false} disabled={desktopMode && settings.nativeContextMenus !== false} onChange={(value) => update('compactContextMenus', value)} />
      <Toggle searchId="compact-nodes" label="Compact nodes" description="Show node names in the header and hide extra unused fallback fields until revealed" checked={settings.compactNodes ?? false} onChange={(value) => update('compactNodes', value)} />
    </div>}

    {activeTab === 'security' && externalWorkspace && passkeysSupported && <div className="settings-section settings-tab-content">
      <div data-setting-id="passkeys">
        <PasskeySettingsSection
          authToken={authToken}
          desktopMode={desktopMode}
          workspaceOrigin={workspaceOrigin}
        />
      </div>
    </div>}

    {activeTab === 'collaboration' && <div className="settings-section settings-tab-content">
      <div className="settings-section-heading"><span>Graph synchronization</span></div>
      {localWorkspace ? <>
        <p className="settings-description">Graphs save to this computer automatically. Live collaboration is not used in Local Workspace.</p>
        <Toggle searchId="auto-save" label="Auto-save graphs" description="Persist unsaved graph changes automatically." checked={settings.autoSave !== false} onChange={(value) => update('autoSave', value)} />
        <div className="settings-snapshot-options" aria-disabled={settings.autoSave === false} style={{ opacity: settings.autoSave === false ? .48 : 1, pointerEvents: settings.autoSave === false ? 'none' : 'auto' }}>
          <SelectInput searchId="auto-save-interval" label="Save interval" value={String(settings.autoSaveIntervalSeconds ?? 30)} options={[
            ['5', '5 seconds'], ['15', '15 seconds'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes']
          ].map(([value, label]) => ({ value, label }))} onChange={(value) => update('autoSaveIntervalSeconds', Number(value))} />
        </div>
      </> : <p className="settings-description">The workspace server saves live graph changes and keeps them available after a reconnect.</p>}
      {!desktopMode || !localWorkspace ? <>
        <div className="settings-section-heading"><span>Idle sessions</span></div>
        {canManageIdleDisconnect
          ? <SelectInput searchId="idle-disconnect" label="Disconnect after inactivity" value={String(idleDisconnectMinutes)} options={[
            ['0', 'Never'], ['1', '1 minute'], ['5', '5 minutes'], ['10', '10 minutes'], ['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 hour'], ['120', '2 hours'], ['240', '4 hours'], ['480', '8 hours'], ['1440', '24 hours']
          ].map(([value, label]) => ({ value, label }))} onChange={(value) => onSetIdleDisconnectMinutes?.(Number(value))} />
          : <p className="settings-description">{idleDisconnectMinutes === 0 ? 'This project does not sign users out for inactivity.' : `This project signs users out after ${idleDisconnectMinutes} minute${idleDisconnectMinutes === 1 ? '' : 's'} of inactivity.`}</p>}
        <small className="settings-shortcut-hint">Project owners and workspace admins can change this.</small>
      </> : <p className="settings-description">Local Workspace is exempt from idle disconnects.</p>}
      {!networkOnline && <small className="settings-shortcut-hint">Live collaboration pauses while this device is offline. The workspace keeps the last graph state it received.</small>}
      {externalWorkspace && <>
        <div className="settings-section-heading"><span>Client access</span></div>
        <Toggle searchId="allow-unknown-clients" label="Allow unknown clients" description="Let compatible apps connect to this workspace." checked={allowUnknownClients} disabled={!canManageClientAccess || clientAccessLoading || clientAccessSaving || !networkOnline} onChange={saveClientAccess} />
        {!canManageClientAccess && <small className="settings-shortcut-hint">Only the workspace owner can change client access.</small>}
        {clientAccessMessage && <small className="settings-shortcut-hint" role="status">{clientAccessMessage}</small>}
      </>}
      <div className="settings-section-heading"><span>Automatic snapshots</span></div>
      <Toggle searchId="automatic-snapshots" label="Automatic snapshots" description="Checkpoint open graphs while you work. Unchanged graphs are skipped." checked={settings.autoSnapshots !== false} onChange={(value) => update('autoSnapshots', value)} />
      <div className="settings-snapshot-options" aria-disabled={settings.autoSnapshots === false} style={{ opacity: settings.autoSnapshots === false ? .48 : 1, pointerEvents: settings.autoSnapshots === false ? 'none' : 'auto' }}>
        <SelectInput searchId="snapshot-interval" label="Interval" value={String(settings.snapshotIntervalMinutes ?? 30)} options={[
          ['10', '10 minutes'], ['15', '15 minutes'], ['30', '30 minutes'], ['45', '45 minutes'], ['60', '1 hour'], ['120', '2 hours'], ['240', '4 hours'], ['480', '8 hours'], ['720', '12 hours'], ['1440', '24 hours']
        ].map(([value, label]) => ({ value, label }))} onChange={(value) => update('snapshotIntervalMinutes', Number(value))} />
        <SelectInput searchId="snapshot-retention" label="Keep history" value={String(settings.snapshotRetentionHours ?? 12)} options={[
          ['12', '12 hours'], ['24', '1 day'], ['168', '7 days'], ['720', '30 days'], ['2160', '90 days'], ['4320', '180 days'], ['8760', '365 days'], ['0', 'Forever']
        ].map(([value, label]) => ({ value, label }))} onChange={(value) => update('snapshotRetentionHours', Number(value))} />
      </div>
      <div className="settings-section-heading"><span>Graph chat</span></div>
      <Toggle searchId="keep-chat-visible" label="Keep chat visible" description="Keep chat messages on the feed." checked={settings.keepChatMessagesVisible !== false} onChange={(value) => update('keepChatMessagesVisible', value)} />
      <Toggle searchId="hide-canvas-bubbles" label="Hide canvas bubbles" description="Keep chat in the feed without canvas bubbles." checked={settings.disableChatBubbles === true} onChange={(value) => update('disableChatBubbles', value)} />
      <div className="settings-section-heading"><span>Status bar</span></div>
      <Toggle searchId="workspace-latency" label="Show workspace latency" description="Show the round trip time to an external workspace." checked={settings.showWorkspaceLatencyInStatusBar !== false} onChange={(value) => update('showWorkspaceLatencyInStatusBar', value)} />
    </div>}

    {activeTab === 'logs' && <div className="settings-section settings-tab-content">
      <div className="settings-section-heading"><span>Project logs</span></div>
      <p className="settings-description">Log files are stored with this project and pruned using the selected retention period.</p>
      {canManageLogRetention ? <SelectInput searchId="file-retention" label="File retention" value={logRetention} options={[{ value: 'default', label: 'Global default' }, ...[1, 7, 14, 30, 90, 365].map((days) => ({ value: String(days), label: `${days} days` })), { value: 'forever', label: 'Keep forever' }]} onChange={saveLogRetention} /> : <p className="settings-description" data-setting-id="file-retention">Retention: {logRetention === 'default' ? 'Global default' : logRetention === 'forever' ? 'Kept forever' : `${logRetention} days`}</p>}
      {canManageLogRetention && <small className="settings-shortcut-hint">{logRetentionMessage || 'The global default is set by LOG_RETENTION_DAYS.'}</small>}
      {(!desktopMode || !localWorkspace) && <>
        <div className="settings-section-heading settings-activity-heading"><span>Discord activity log</span></div>
        {canManageActivityWebhook ? <>
          <p className="settings-description">Send account, project, graph, embed, and plugin activity to a Discord channel.</p>
          {activityWebhookLoading ? <p className="settings-description">Loading webhook settings…</p> : <>
            <Toggle
              searchId="discord-activity-log"
              label="Send activity to Discord"
              description={!activityWebhookStatus.configured ? 'Add a Discord webhook URL to start delivery.' : activityWebhookStatus.source === 'environment' ? 'Using the server environment webhook.' : undefined}
              checked={activityWebhookStatus.enabled}
              disabled={activityWebhookSaving || !networkOnline}
              onChange={(enabled) => {
                if (enabled && !activityWebhookStatus.configured) {
                  setActivityWebhookMessage('Add a webhook URL before enabling activity delivery.');
                  document.getElementById('activity-webhook-url')?.focus();
                  return;
                }
                saveActivityWebhookSettings({ enabled });
              }}
            />
            <TextInput
              id="activity-webhook-url"
              searchId="activity-webhook-url"
              label="Webhook URL"
              type="url"
              value={activityWebhookUrl}
              maxLength={2048}
              placeholder="https://discord.com/api/webhooks/…"
              onChange={(event) => setActivityWebhookUrl(event.target.value)}
              disabled={activityWebhookSaving || !networkOnline}
              helper={activityWebhookStatus.configured ? 'Enter a Discord webhook URL to change the current destination.' : 'Add a Discord webhook URL for activity logs.'}
            />
            <div className="settings-shortcut-actions">
              <small>{activityWebhookMessage || (activityWebhookStatus.configured ? `Configured from ${activityWebhookStatus.source === 'environment' ? 'the server environment' : 'workspace settings'}.` : 'No webhook is configured.')}</small>
              <div className="settings-shortcut-actions-buttons">
                <Button size="sm" onClick={() => saveActivityWebhookSettings({ url: activityWebhookUrl })} disabled={!activityWebhookUrl.trim() || activityWebhookSaving || !networkOnline} loading={activityWebhookSaving}>{activityWebhookStatus.configured ? 'Update webhook' : 'Add webhook'}</Button>
                {activityWebhookStatus.source === 'workspace' && <Button size="sm" variant="secondary" onClick={() => saveActivityWebhookSettings({ clearUrl: true })} disabled={activityWebhookSaving || !networkOnline}>{activityWebhookStatus.environmentConfigured ? 'Use server URL' : 'Remove webhook'}</Button>}
              </div>
            </div>
          </>}
        </> : <p className="settings-description">Discord activity delivery is managed by the primary workspace owner.</p>}
      </>}
    </div>}

    {activeTab === 'discord' && desktopMode && <div className="settings-section settings-tab-content">
      <div className="settings-section-heading"><span>Discord Rich Presence</span></div>
      <Toggle searchId="discord-rpc" label="Show ARC Studio on Discord" description="Share what you’re working on in your Discord activity." checked={settings.discordRpcEnabled !== false} onChange={(value) => update('discordRpcEnabled', value)} />
      <p className="settings-description">The activity icon follows your selected app icon and updates when you change themes.</p>
      <div className="settings-section-heading settings-rpc-privacy-heading"><span>Privacy</span></div>
      <Toggle searchId="rpc-hide-workspace" label="Hide workspace name" description="Use a generic workspace label in your Discord activity." checked={settings.discordRpcRedactWorkspace ?? false} onChange={(value) => update('discordRpcRedactWorkspace', value)} />
      <Toggle searchId="rpc-hide-project" label="Hide project name" description="Do not show the current project name." checked={settings.discordRpcRedactProject ?? false} onChange={(value) => update('discordRpcRedactProject', value)} />
      <Toggle searchId="rpc-hide-graph" label="Hide graph name" description="Use a generic activity instead of the active graph name." checked={settings.discordRpcRedactGraph ?? false} onChange={(value) => update('discordRpcRedactGraph', value)} />
      <Toggle searchId="rpc-hide-bot" label="Hide bot name" description="Do not include the connected Discord bot’s name." checked={settings.discordRpcRedactBot ?? false} onChange={(value) => update('discordRpcRedactBot', value)} />
    </div>}

    {activeTab === 'shortcuts' && <div className="settings-section settings-tab-content settings-shortcuts-content">
      <div className="settings-shortcuts-intro"><Keyboard size={17} /><div><strong>Keyboard shortcuts</strong><span>Choose a shortcut, then press the keys you want to use.</span></div></div>
      <div className="settings-shortcut-editor">{shortcutActions.filter(([key]) => (key !== 'arrangeNodes' || (desktopMode && localWorkspace)) && (key !== 'saveGraph' || !externalWorkspace || !desktopMode)).map(([key, label]) => <div className="settings-shortcut-row" data-setting-id={`shortcut-${key}`} key={key}><span>{label}</span><button type="button" className={`settings-shortcut-record ${recording === key ? 'is-recording' : ''}`} onClick={() => { setShortcutCaptureError(''); setRecording(key); }} aria-label={`Change shortcut for ${label}`}>{recording === key ? 'Press keys…' : shortcuts[key] ? formatShortcut(shortcuts[key], platform) : 'Unassigned'}</button></div>)}</div>
      <div className="settings-shortcut-gesture"><strong>Canvas find</strong><span>{platform === 'macos' ? '⌘F' : 'Ctrl+F'} opens the active sidebar search when one is open, otherwise it finds on the canvas. {platform === 'macos' ? '⌘G' : 'Ctrl+G'} and {platform === 'macos' ? '⌘⇧G' : 'Ctrl+Shift+G'} move through results.</span></div>
      <div className="settings-shortcut-gesture"><strong>Collaborative arrows</strong><span>Hold {platform === 'macos' ? 'Option' : 'Alt'} and Shift, then drag on the canvas. Arrows fade after 10 seconds unless you keep them.</span></div>
      <div className="settings-shortcut-gesture"><strong>Colored sections</strong><span>Hold {platform === 'macos' ? 'Option' : 'Alt'} and drag a node to move it between sections. It stays grouped while inside; drag it fully outside to remove it. The section won’t stretch to follow the node.</span></div>
      {shortcutCaptureError && <p className="field-error" role="alert">{shortcutCaptureError}</p>}
      <div className="settings-shortcut-actions"><small>Shortcuts are saved on this device. Press Esc while recording to cancel.</small><Button variant="secondary" onClick={() => update('shortcuts', { ...DEFAULT_SHORTCUTS, redo: getDefaultShortcut('redo', platform), toggleEditorLock: getDefaultShortcut('toggleEditorLock', platform) })}>Restore defaults</Button></div>
    </div>}

    {activeTab === 'about' && <div className="settings-section settings-tab-content settings-about-content">
      <div className="settings-about-brand">
        <img src="/arc.png" data-arc-theme-icon alt="" />
        <div><strong>ARC Studio</strong><span>Discord bot creator</span></div>
        <div className="settings-about-versions" aria-label="Software versions">
          <span>ARC Studio <code>v{studioPackage.version}</code></span>
          <span>Chezcord <code>v{chezcordPackage.version}</code></span>
        </div>
      </div>
      <p className="settings-about-disclaimer">ARC Studio is an independent, open source project. It is not affiliated with, endorsed by, or sponsored by Discord Inc. Discord and its logo are trademarks of Discord Inc.</p>
      <section className="settings-about-section" aria-label="Updates">
        <Toggle searchId="auto-update-checks" label="Check for updates automatically" description={desktopMode ? 'Checks for ARC Studio releases when you’re online.' : undefined} checked={settings.autoUpdateChecks !== false} onChange={(value) => update('autoUpdateChecks', value)} />
          {desktopMode && localWorkspace && <button type="button" className="settings-about-update-button" data-setting-id="check-updates-now" aria-busy={checkingForUpdates} disabled={checkingForUpdates || updateCheckCooldownSeconds > 0 || !networkOnline} onClick={handleCheckForUpdates}><RefreshCw size={14} className={checkingForUpdates ? 'is-spinning' : ''} /><span role="status" aria-live="polite">{checkingForUpdates ? 'Checking for updates…' : updateCheckCooldownSeconds > 0 ? `Check again in ${updateCheckCooldownSeconds}s` : 'Check for updates now'}</span></button>}
        {updateCheckError && <p className="field-error" role="alert">{updateCheckError}</p>}
        {desktopMode && <><div className="settings-about-credit"><strong>Release channel</strong><span>{releaseChannel === 'nightly' ? 'Nightly' : 'Stable'}</span></div></>}
        {serverUpdate && <a href={serverUpdate.url} target="_blank" rel="noreferrer" onClick={openExternal}><Download size={14} /><span>ARC Studio Server update · v{serverUpdate.version}</span><ExternalLink size={12} /></a>}
        {(downloadedUpdateReady || stableUpdateReady) && <div className="settings-update-explainer"><strong>ARC Studio v{downloadedUpdateReady?.version || stableUpdateReady.version} is ready</strong><span>It will be applied the next time you launch the app.</span></div>}
        {appUpdate?.native
          ? <button type="button" className="settings-about-update-button" disabled={updateInstalling} onClick={() => onOpenStudioUpdate?.(appUpdate.url)}><Download size={14} /><span>{updateInstalling ? 'Downloading update…' : `Install update · v${appUpdate.version}`}</span></button>
          : appUpdate ? <a href={appUpdate.url} target="_blank" rel="noreferrer" onClick={openExternal}><Download size={14} /><span>{`${appUpdate.kind === 'major' ? 'Major' : appUpdate.kind === 'feature' ? 'Feature' : 'Maintenance'} update · v${appUpdate.version}`}</span><ExternalLink size={12} /></a>
          : null}
      </section>
      <section className="settings-about-section" aria-labelledby="about-project-heading">
        <h3 id="about-project-heading">Project</h3>
        <a href="https://github.com/relentiousdragon/arc-studio" target="_blank" rel="noreferrer" onClick={openExternal}><Github size={14} /><span>ARC Studio on GitHub</span><ExternalLink size={12} /></a>
        <a href="https://github.com/relentiousdragon/arc-plugins" target="_blank" rel="noreferrer" onClick={openExternal}><Github size={14} /><span>Plugin repository</span><ExternalLink size={12} /></a>
      </section>
      <section className="settings-about-section" aria-labelledby="about-credits-heading">
        <h3 id="about-credits-heading">Credits</h3>
        <a href="https://github.com/relentiousdragon" target="_blank" rel="noreferrer" onClick={openExternal}><span className="settings-about-credit-name">@relentiousdragon</span><ExternalLink size={12} /></a>
        <a href="https://github.com/zerofoil" target="_blank" rel="noreferrer" onClick={openExternal}><span className="settings-about-credit-name">@zerofoil</span><ExternalLink size={12} /></a>
        <a href="https://github.com/paccman-0" target="_blank" rel="noreferrer" onClick={openExternal}><span className="settings-about-credit-name">@paccman-0</span><ExternalLink size={12} /></a>
        <a href="https://github.com/relentiousdragon/arc-studio/graphs/contributors" target="_blank" rel="noreferrer" onClick={openExternal}><span>View Contributors</span><ExternalLink size={12} /></a>
      </section>
      <a className="settings-about-license" href="https://github.com/relentiousdragon/arc-studio/blob/main/LICENSE" target="_blank" rel="noreferrer" onClick={openExternal}>
        <Scale size={15} aria-hidden="true" />
        <div><strong>Apache License 2.0</strong><span>© 2026 relentiousdragon</span></div>
        <span className="settings-about-card-link"><ExternalLink size={13} aria-hidden="true" /></span>
      </a>
      <a className="settings-about-license" href="https://github.com/relentiousdragon/arc-studio/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer" onClick={openExternal}>
        <Github size={15} aria-hidden="true" />
        <div><strong>Third party licenses and attributions</strong><span>View the notices on GitHub</span></div>
        <span className="settings-about-card-link"><ExternalLink size={13} aria-hidden="true" /></span>
      </a>
      <button type="button" className="settings-about-license settings-about-discord" onClick={openDiscordInvite}>
        <svg viewBox="0 0 24 24" fill="currentColor" width={15} height={15} aria-hidden="true"><path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.249a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.249.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" /></svg>
        <div><strong>Discord community</strong><span>Join the ARC Studio server</span></div>
        <span className="settings-about-card-link"><ExternalLink size={13} aria-hidden="true" /></span>
      </button>
      <details className="settings-about-notices">
        <summary>Third party notices included in this app</summary>
        <MarkdownPreview value={thirdPartyNotices} className="settings-markdown-notice-preview" label="Third party notices" />
      </details>
      {desktopMode && !aboutOnly && <section className="settings-about-section settings-about-local-data" aria-labelledby="about-local-data-heading">
        <h3 id="about-local-data-heading">Local data</h3>
        <p className="settings-danger-copy">Reset Local Workspace removes local projects, graphs, credentials, plugins, snapshots, and editor settings, then restarts ARC Studio.</p>
        {!localWorkspace && <p className="settings-danger-copy">Switch to Local Workspace to reset its data.</p>}
        {localWorkspace && !canResetLocalWorkspace && <p className="settings-danger-copy">Only the Local Workspace owner can delete its data.</p>}
        <form className="settings-reset-form" data-setting-id="reset-local-data" onSubmit={requestLocalReset}>
          <TextInput label="ARC Studio password" type="password" autoComplete="current-password" value={resetPassword} onChange={(event) => { setResetPassword(event.target.value); setResetError(''); }} disabled={!canResetLocalWorkspace || resetPending} error={resetError} />
          <Button type="submit" variant="danger" icon={RotateCcw} loading={resetPending} disabled={!canResetLocalWorkspace || !resetPassword || resetPending}>Delete all local data</Button>
        </form>
      </section>}
      <Modal isOpen={confirmResetOpen} onClose={() => !resetPending && setConfirmResetOpen(false)} onConfirm={confirmLocalReset} title="Delete all Local Workspace data?" subtitle="This cannot be undone." icon={AlertTriangle} showCloseButton={!hideWindowClose} footer={<><Button variant="secondary" disabled={resetPending} onClick={() => setConfirmResetOpen(false)}>Cancel</Button><Button variant="danger" icon={RotateCcw} loading={resetPending} onClick={confirmLocalReset}>Delete everything</Button></>}>
        <p className="settings-danger-copy">This deletes every local project and its graphs, bot tokens, credentials, plugins, snapshots, variables, and editor settings. Projects without a backup somewhere else will be lost permanently.</p>
        <p className="settings-danger-copy">ARC Studio will restart and return to first-time setup.</p>
      </Modal>
    </div>}
  </Modal>;
}
