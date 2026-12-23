import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, AppWindow, ArrowLeftRight, Bot, Braces, ChevronDown, CircleHelp, Database, Download, FileCode2, FileUp, Folder, FolderTree, LayoutGrid, LoaderCircle, LockKeyhole, LogOut, MoreHorizontal, PackageOpen, Pencil, Plus, Save, Search, ShieldCheck, SlidersHorizontal, Sparkles, Ticket, TrendingUp, Trash2, Users, X } from 'lucide-react';
import { DISCORD_OBJECT_PROPERTIES } from 'chezcord';
import { GatewayIntentCatalog, normalizeGatewayIntentName } from 'chezcord/gateway-events';
import { TopBar } from './components/navigation/TopBar.jsx';
import { NodeCanvas } from './components/canvas/NodeCanvas.jsx';
import { ControlDock } from './components/dock/ControlDock.jsx';
import { ThemeReviewModal } from './components/modals/ThemeReviewModal.jsx';
import { onPageBlur } from './core/pageFocus.js';
import { installNativeContextMenuBridge } from './core/nativeContextMenus.js';
import { closeDesktopPrompts, isDesktopPromptActive, showDesktopPrompt } from './core/desktopPrompts.js';
import { ask as showNativeAsk, message as showNativeMessage } from '@tauri-apps/plugin-dialog';
import { clearRemoteCollaborationRevisions, mergeRemoteCollaborationActions } from './core/collaborationActions.js';
import { createCollaborationGraphPatch } from './core/collaborationGraphPatch.js';
import { mergeCollaborativeValue } from './core/collaborationMerge.js';
import { applyThemePreset, getAppIconAssetKey, getThemeIconPath, getThemeVisualEffects, normalizeThemePreset, THEME_PRESETS } from './core/themeEngine.js';
import { MAX_THEME_FILE_BYTES, readThemeFileForReview, validateThemeDocument } from './core/customTheme.js';
import { MAX_PORTABLE_ASSET_FILE_BYTES } from './core/portableAssetMedia.js';
import { resolveSafeMode, setSafeMode } from './core/safeMode.js';
import { DEFAULT_RENDERER_DEBUG_SETTINGS } from './core/canvasRendererDebugSettings.js';
import { normalizeProjectName, suggestAvailableProjectName } from './core/projectNames.js';
import { RenderErrorBoundary } from './components/ui/RenderErrorBoundary.jsx';
import { ThemeCursorTrail } from './components/ui/ThemeCursorTrail.jsx';
const COLLABORATION_ACTION_BATCH_MS = 32;
const MAX_EXTERNAL_WORKSPACE_LATENCY_MS = 7850;
function getProjectExportPasswordIssue(password, confirmPassword) {
  const value = String(password || '');
  const confirmation = String(confirmPassword || '');
  if (!value) return '';
  if (value.length < 12) return 'Use at least 12 characters.';
  if (value.length > 1024) return 'Use no more than 1,024 characters.';
  if (confirmation && value !== confirmation) return 'The passwords do not match.';
  return '';
}
function isProjectExportPasswordValid(password, confirmPassword) {
  const value = String(password || '');
  const confirmation = String(confirmPassword || '');
  return value.length >= 12 && value.length <= 1024 && value === confirmation;
}

const lazyNamed = (loader, name) => {
  let modulePromise;
  const load = () => modulePromise ||= loader().then((module) => ({ default: module[name] }));
  const Component = lazy(load);
  Component.preload = load;
  return Component;
};
function DesktopRailAccountMenu({ user, onOpenSettings, onSwitchWorkspace, onLogout, canManageTeam, onOpenUsers }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const closeTimerRef = useRef(0);
  const username = String(user?.username || 'Account');
  const initial = Array.from(username.trim())[0]?.toLocaleUpperCase() || 'A';
  const avatarUrl = user?.avatar ? apiUrl(user.avatar) : '';
  const cancelClose = () => window.clearTimeout(closeTimerRef.current);
  const closeSoon = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
  };
  const close = (action) => {
    cancelClose();
    setOpen(false);
    action?.();
  };
  useEffect(() => setAvatarFailed(false), [avatarUrl]);
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return undefined;
    const placeMenu = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!trigger || !menu) return;
      const margin = 12;
      const gap = 8;
      const right = trigger.right + gap;
      const left = right + menu.width <= window.innerWidth - margin
        ? right
        : Math.max(margin, trigger.left - menu.width - gap);
      const centeredTop = trigger.top + trigger.height / 2 - menu.height / 2 - 8;
      const top = Math.max(margin, Math.min(centeredTop, window.innerHeight - menu.height - margin));
      setPosition((current) => current?.left === left && current?.top === top ? current : { left, top });
    };
    placeMenu();
    window.addEventListener('resize', placeMenu);
    return () => window.removeEventListener('resize', placeMenu);
  }, [open]);
  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);
  return <div className={`workspace-rail-account${open ? ' is-open' : ''}`} onMouseEnter={() => { cancelClose(); setOpen(true); }} onMouseLeave={closeSoon}>
    <button ref={triggerRef} className="rail-button workspace-rail-account-trigger" type="button" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => { cancelClose(); setOpen((value) => !value); }} onFocus={() => { cancelClose(); setOpen(true); }}>{avatarUrl && !avatarFailed ? <img src={avatarUrl} alt="" onError={() => setAvatarFailed(true)} /> : <span>{initial}</span>}</button>
    {open && createPortal(<div ref={menuRef} className="workspace-rail-account-popover" role="menu" aria-label="Account menu" style={position || { left: -10000, top: -10000 }} onMouseEnter={cancelClose} onMouseLeave={closeSoon}>
      <div className="workspace-rail-account-identity">{username} · {String(user?.role || 'user')}</div>
      <button role="menuitem" onClick={() => close(onOpenSettings)}><SlidersHorizontal size={15} />Editor settings</button>
      <button role="menuitem" onClick={() => close(onSwitchWorkspace)}><ArrowLeftRight size={15} />Switch workspace</button>
      {canManageTeam && <button role="menuitem" onClick={() => close(onOpenUsers)}><Users size={15} />Team access</button>}
      <button role="menuitem" onClick={() => close(onLogout)}><LogOut size={15} />Sign out</button>
    </div>, document.body)}
  </div>;
}
function formatCompactLastSeen(value) {
  const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 30 * 86400) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
const createEditorId = (prefix) => `${prefix}_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`}`;
const getLocalCollaboratorColor = (id) => {
  const colors = ['#63b3ed', '#f687b3', '#68d391', '#f6ad55', '#b794f4', '#4fd1c5', '#fc8181', '#90cdf4', '#fbd38d', '#9ae6b4'];
  let hash = 0;
  for (const character of String(id || '')) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return colors[(hash >>> 0) % colors.length];
};
function appendSimulationStep(current, payload) {
  const step = payload?.step;
  if (!step?.nodeId) return current;
  if (current?.runId && current.runId !== payload.runId) return current;
  const base = current?.runId === payload.runId
    ? current
    : { runId: payload.runId, tabId: payload.tabId, debug: Boolean(payload.debug), running: true, nodeTimings: [], wirePath: [], elapsedMs: 0 };
  return {
    ...base,
    running: true,
    nodeTimings: [...(base.nodeTimings || []), step].slice(-1000),
    wirePath: step.incomingWire ? [...(base.wirePath || []), step.incomingWire].slice(-1000) : base.wirePath || [],
    elapsedMs: Number(step.elapsedMs) || base.elapsedMs || 0
  };
}
function finishSimulationOverlay(current, payload) {
  if (current?.runId && current.runId !== payload?.runId) return current;
  const result = payload?.result;
  const base = current?.runId === payload?.runId ? current : { runId: payload?.runId, tabId: payload?.tabId, nodeTimings: [], wirePath: [] };
  return {
    ...base,
    running: false,
    elapsedMs: Number(result?.elapsedMs) || base.elapsedMs || 0,
    nodeTimings: result?.nodeTimings || base.nodeTimings || [],
    wirePath: result?.wirePath || base.wirePath || [],
    error: result?.error || payload?.error || ''
  };
}
function getNextProjectGraphName(graphs) {
  const allGraphs = Array.isArray(graphs) ? graphs : [];
  const existingNames = new Set(allGraphs.map((graph) => String(graph?.name || '').trim().toLowerCase()));
  const usedNumbers = new Set();
  let maxNumber = 0;
  for (const graph of allGraphs) {
    const clean = String(graph?.name || '').trim();
    const match = clean.match(/^graph[_\s-]?(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (Number.isFinite(num) && num > 0) {
        usedNumbers.add(num);
        if (num > maxNumber) maxNumber = num;
      }
    }
  }
  let nextNum = maxNumber > 0 ? maxNumber + 1 : 1;
  while (
    usedNumbers.has(nextNum) ||
    existingNames.has(`graph ${nextNum}`) ||
    existingNames.has(`graph_${nextNum}`) ||
    existingNames.has(`graph-${nextNum}`) ||
    existingNames.has(`graph${nextNum}`)
  ) {
    nextNum += 1;
  }
  return `Graph ${nextNum}`;
}

function getNextFunctionGraphName(graphs) {
  const allGraphs = Array.isArray(graphs) ? graphs : [];
  const existingNames = new Set(allGraphs.map((graph) => String(graph?.name || '').trim().toLowerCase()));
  const usedNumbers = new Set();
  let maxNumber = 0;
  for (const graph of allGraphs) {
    const clean = String(graph?.name || '').trim();
    const match = clean.match(/^function[_\s-]?(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (Number.isFinite(num) && num > 0) {
        usedNumbers.add(num);
        if (num > maxNumber) maxNumber = num;
      }
    }
  }
  let nextNum = maxNumber > 0 ? maxNumber + 1 : 1;
  while (
    usedNumbers.has(nextNum) ||
    existingNames.has(`function_${nextNum}`) ||
    existingNames.has(`function ${nextNum}`) ||
    existingNames.has(`function-${nextNum}`) ||
    existingNames.has(`function${nextNum}`)
  ) {
    nextNum += 1;
  }
  return `Function_${nextNum}`;
}
async function readArcFilePayload(file, contentType) {
  let bytes = null;
  if (typeof file?.arrayBuffer === 'function') bytes = new Uint8Array(await file.arrayBuffer());
  else if (file instanceof Uint8Array) bytes = file;
  if (!bytes || !isArcArchive(bytes)) throw new TypeError('This is an older JSON export. Import a current ARC project or graph file instead.');
  return await readArcArchive(bytes, contentType);
}
async function arcFileToBytes(file) {
  if (typeof file?.arrayBuffer !== 'function') throw new TypeError('This project or graph file cannot be read.');
  return await file.arrayBuffer();
}
function encodeHeaderValue(value) {
  const bytes = new TextEncoder().encode(String(value || ''));
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
const SplashScreen = lazyNamed(() => import('./components/splash/SplashScreen.jsx'), 'SplashScreen');
const DesktopPasskeyBridge = lazyNamed(() => import('./components/splash/DesktopPasskeyBridge.jsx'), 'DesktopPasskeyBridge');
const NodePalette = lazyNamed(() => import('./components/palette/NodePalette.jsx'), 'NodePalette');
const CommandPalette = lazyNamed(() => import('./components/palette/CommandPalette.jsx'), 'CommandPalette');
const UserManagementModal = lazyNamed(() => import('./components/modals/UserManagementModal.jsx'), 'UserManagementModal');
const EditorSettingsModal = lazyNamed(() => import('./components/modals/EditorSettingsModal.jsx'), 'EditorSettingsModal');
const GraphVariablesModal = lazyNamed(() => import('./components/modals/GraphVariablesModal.jsx'), 'GraphVariablesModal');
const GraphLibraryPanel = lazyNamed(() => import('./components/panels/GraphLibraryPanel.jsx'), 'GraphLibraryPanel');
const EmbedStudioView = lazyNamed(() => import('./components/panels/EmbedStudioView.jsx'), 'EmbedStudioView');
const TextStudioView = lazyNamed(() => import('./components/panels/TextStudioView.jsx'), 'TextStudioView');
const PermissionStudioView = lazyNamed(() => import('./components/panels/PermissionStudioView.jsx'), 'PermissionStudioView');
const SlashCommandStudioView = lazyNamed(() => import('./components/panels/SlashCommandStudioView.jsx'), 'SlashCommandStudioView');
const PopupModalStudioView = lazyNamed(() => import('./components/panels/PopupModalStudioView.jsx'), 'PopupModalStudioView');
const GraphValidationModal = lazyNamed(() => import('./components/modals/GraphValidationModal.jsx'), 'GraphValidationModal');
const BotSettingsModal = lazyNamed(() => import('./components/modals/BotSettingsModal.jsx'), 'BotSettingsModal');
const PluginStoreModal = lazyNamed(() => import('./components/modals/PluginStoreModal.jsx'), 'PluginStoreModal');
[NodePalette, CommandPalette, EditorSettingsModal, GraphVariablesModal, GraphLibraryPanel, BotSettingsModal].forEach((Component) => {
  void Component.preload().catch(() => {});
});
import { recordLibraryItemUsage } from './core/libraryUsage.js';
import { ToastContainer } from './components/ui/ToastContainer.jsx';
import { Modal } from './components/ui/Modal.jsx';
import { PasswordInput, TextInput } from './components/ui/Inputs.jsx';
import { Button } from './components/ui/Button.jsx';
import { TooltipLayer } from './components/ui/TooltipLayer.jsx';
import { EmojiPickerOverlay } from './components/ui/EmojiPickerOverlay.jsx';
import { SelectionContextMenu } from './components/ui/SelectionContextMenu.jsx';
import { SidebarResizeHandle } from './components/ui/SidebarResizeHandle.jsx';
import { ReleaseNotes } from './components/ui/ReleaseNotes.jsx';
import { arcEvents } from './core/ArcEvents.js';
import { emit, emitTo, listen as listenTauriEvent } from '@tauri-apps/api/event';
import { apiUrl, normalizeWorkspaceUrl, studioWebSocketUrl } from './core/api.js';
import { parseDesktopPasskeyCallback, peekDesktopPasskeyFlow, redeemDesktopPasskey, subscribeDesktopPasskeyCallbacks, subscribeDesktopPasskeyTickets } from './core/desktopPasskeys.js';
import { probeInternetConnectivity } from './core/networkConnectivity.js';
import { xhrJson } from './core/xhrJson.js';
import { readAppStorage, removeAppStorage, writeAppStorage, readWindowStorage, writeWindowStorage } from './core/storage.js';
import { readProjectRegressionTests } from './core/regressionTestStorage.js';
import { getArcUiScale } from './core/uiScale.js';
import { isProjectVariableUpdateForActiveProject } from './core/projectVariables.js';
import studioPackage from '../package.json';
import { classifyArcUpdate, compareArcVersions } from './core/appUpdates.js';
import { flattenSlashParameters, isValidSlashName, slashOptionPinId, validateSlashCommandOptions } from '../../studio-server/src/engine/SlashCommandOptions.js';
import { DEFAULT_SHORTCUTS, formatShortcut, getDefaultShortcut, shortcutMatches } from './core/shortcuts.js';
import { inspectWebServerResponsePaths } from './core/webServerResponsePaths.js';
import { playUiSound, unlockUiSounds } from './core/uiSounds.js';
import { notifyDesktopInBackground, requestDesktopNotificationPermission } from './core/desktopNotifications.js';
import { createArcArchive, isArcArchive, readArcArchive } from '../../studio-server/src/storage/ArcArchive.js';
import { isSafeImageMedia } from './components/ui/mediaTypes.js';
import { BuiltInNodeDefinitions, BundledNodeTypes, NODE_SCHEMA_VERSION, CLIENT_PROTOCOL_VERSION, NODE_REGISTRY_PROTOCOL_VERSION, SUPPORTED_NODE_REGISTRY_FEATURES, getNodeRegistryCompatibility, createDefaultNodeData, getAvailableNodeDefinitions, getNodeArgumentPins, getNodeRegistryDefinitions, getNodeTemplateInputPins, getTextTemplateSlots, isConvertiblePinPair, isNodeTypeCreatable, isNodeTypeSupported, registerPluginNodeDefinitions, renderTextTemplate, resolveDynamicNodePins, setWorkspaceNodeDefinitions, validateTemplateFunctionName } from './components/nodes/nodeDefinitions.js';
import { isReservedTemplateRoot, isReservedTemplateVariableName, isTemplateEnvironmentNameAllowed, TEMPLATE_SYSTEM_PATHS, validateTemplateSyntax } from '../../studio-server/src/engine/TemplateExpressions.js';
import { createEmbedBlock, embedBlockPins, getEmbedBlocks } from './components/nodes/EmbedNodeBuilder.jsx';
import { createDefaultModal } from './components/nodes/ModalNodeBuilder.jsx';
import { evaluateMathNode } from '../../studio-server/src/engine/MathOperations.js';
import { regexRiskWarning, validateRegexConfiguration } from '../../studio-server/src/engine/nodes/runtime/RegexConfiguration.js';
import { FUNCTION_ARGUMENT_VALUE_TYPES, functionArgumentPinId, functionInputPinType, functionReturnInputPinId, functionReturnOutputPinId, getFunctionGraphArguments, getFunctionGraphControlOutputs, getFunctionGraphReturnValues, getFunctionInputArguments, getFunctionReturnValues, isFunctionGraphNodeType, migrateFunctionGraphEntry } from '../../studio-server/src/engine/FunctionGraphContract.js';
import { validateDiscordSemanticValue } from '../../studio-server/src/engine/DiscordValueValidation.js';
import { hasImportableTextContent } from '../../studio-server/src/storage/ImportContentReview.js';
//
const LEGACY_EMBED_PIN_FIELDS = {
  title: ['title', 'value'], description: ['description', 'value'], url: ['url', 'url'], color: ['color', 'value'],
  author_name: ['author', 'name'], author_url: ['author', 'url'], author_icon: ['author', 'icon'],
  footer_text: ['footer', 'text'], footer_icon: ['footer', 'icon'], thumbnail_url: ['thumbnail', 'url'], image_url: ['image', 'url']
};
const DISCORD_RPC_BUTTON_LABELS = ['Get ARC Studio', 'Create your Discord bot', 'Build bots visually', 'Explore ARC Studio'];
const DEFAULT_SETTINGS = {
  snapToGrid: true,
  zoomCanvasWithScroll: false,
  canvasRightClickPan: false,
  canvasQuality: 'fast',
  showMinimap: false,
  showCanvasTimeline: true,
  showFrequentlyUsedLibraryItems: true,
  debugMode: false,
  rendererDebug: DEFAULT_RENDERER_DEBUG_SETTINGS,
  wirePulse: true,
  wireStyle: 'bezier',
  progressiveSocketReveal: true,
  compactNodes: false,
  nodeAbstraction: true,
  doubleClickWireToCut: false,
  requireModifierToCutWires: false,
  magneticSnap: true,
  showGrid: true,
  reduceMotion: false,
  uiScale: '100',
  fontScale: '100',
  autoSave: true,
  autoSaveIntervalSeconds: 30,
  autoSnapshots: true,
  snapshotIntervalMinutes: 30,
  snapshotRetentionHours: 12,
  uiSounds: false,
  themeColorNodeOutlines: false,
  themePinWireColors: true,
  highContrast: false,
  appIconTheme: 'auto',
  themeCursorTrail: true,
  autoResizeDockOnScroll: true,
  showWorkspaceLatencyInStatusBar: true,
  desktopNotifications: true,
  nativeContextMenus: true,
  nativePromptWindows: true,
  nativeDialogs: true,
  autoUpdateChecks: true,
  compactContextMenus: false,
  discordRpcEnabled: true,
  discordRpcRedactWorkspace: false,
  discordRpcRedactProject: false,
  discordRpcRedactGraph: false,
  discordRpcRedactBot: false
};
const MAX_OPEN_GRAPH_TABS = 12;
const SIDEBAR_WIDTH_MIN = 280;
const SIDEBAR_WIDTH_MAX = 480;
const DEFAULT_SIDEBAR_WIDTHS = { projects: 320, library: 320, plugins: 360, bot: 360, variables: 320 };
const APP_EMOJI_CACHE_TTL = 14 * 24 * 60 * 60 * 1000;
const PROJECT_STARTER_ICONS = { blank: Plus, ticket: Ticket, leveling: TrendingUp, moderation: ShieldCheck, basic: Bot, utility: Braces };
function LazyFeatureLoading({ label = 'Opening feature…', kind = 'modal', isDesktop = false, width }) {
  if (isDesktop) return <div className="studio-lazy-feature-loading" role="status" aria-live="polite"><span aria-hidden="true" />{label}</div>;
  return <div className={`studio-lazy-skeleton studio-lazy-skeleton-${kind}`} role="status" aria-label={label} style={width ? { '--arc-sidebar-width': `${width}px` } : undefined}>
    {kind === 'sidebar' ? <><div className="studio-skeleton-header"><i /><i /><i /></div><div className="studio-skeleton-tabs"><i /><i /><i /></div><div className="studio-skeleton-content"><i /><i /><i /><i /><i /><i /></div></>
      : kind === 'editor' ? <div className="studio-skeleton-editor-lines"><i /><i /><i /><i /><i /><i /></div>
        : kind === 'page' ? <div className="studio-skeleton-page"><i /><i /><i /><i /><i /></div>
          : <div className="studio-skeleton-modal"><div className="studio-skeleton-header"><i /><i /><i /></div><div className="studio-skeleton-content"><i /><i /><i /><i /><i /></div></div>}
  </div>;
}
function LazyMountedFeature({ Component, isOpen, loadingLabel, loadingKind = 'modal', isDesktop = false, ...props }) {
  const [hasOpened, setHasOpened] = useState(isOpen);
  useEffect(() => { if (isOpen) setHasOpened(true); }, [isOpen]);
  if (!hasOpened) return null;
  return <RenderErrorBoundary onError={() => {
    props.onClose?.();
    arcEvents.emit('toast:notify', { title: `${loadingLabel?.replace(/^Opening /, '').replace(/…$/, '') || 'Studio'} closed`, message: 'Something went wrong while opening this view. You are back where you were.', type: 'error' });
  }}><Suspense fallback={<LazyFeatureLoading label={loadingLabel} kind={loadingKind} isDesktop={isDesktop} width={props.sidebarWidth} />}><Component {...props} isOpen={isOpen} /></Suspense></RenderErrorBoundary>;
}
function StudioErrorGuard({ name, onRecover, children }) {
  return <RenderErrorBoundary onError={() => {
    onRecover?.();
    arcEvents.emit('toast:notify', { title: `${name} closed`, message: `Something went wrong while opening ${name}. You are back on the graph.`, type: 'error' });
  }}>{children}</RenderErrorBoundary>;
}
const TAG_GROUP_COLORS = [
  { id: 'blue', label: 'Blue', value: '#5798ee' },
  { id: 'purple', label: 'Purple', value: '#a77af4' },
  { id: 'teal', label: 'Teal', value: '#39b8b1' },
  { id: 'green', label: 'Green', value: '#62bd74' },
  { id: 'amber', label: 'Amber', value: '#e6aa4b' },
  { id: 'red', label: 'Red', value: '#e47777' }
];

function getShortcutDisplayTokens(shortcut) {
  return String(shortcut).replace(/([⌘⇧⌥])/g, ' $1 ').trim().split(/\s+/).filter(Boolean);
}

function getContextShortcutTokens(shortcut, platform) {
  const value = String(shortcut || '');
  if (platform === 'macos') return value.match(/⌘|⌃|⌥|⇧|Backspace|Delete|Enter|Return|Escape|Esc|Space|Arrow(?:Up|Down|Left|Right)|F\d{1,2}|./g) || [];
  return value.split(/\s*\+\s*/).filter(Boolean);
}

function getShortcutHelpRows({ settings, desktopMode, localDesktopWorkspace, shortcutPlatform }) {
  const shortcuts = settings?.shortcuts || {};
  const mod = shortcutPlatform === 'macos' ? '⌘' : 'Ctrl';
  const platform = shortcutPlatform || 'browser';
  const binding = (name) => Object.prototype.hasOwnProperty.call(shortcuts, name)
    ? (shortcuts[name] ? formatShortcut(shortcuts[name], platform) : 'Unassigned')
    : formatShortcut(DEFAULT_SHORTCUTS[name], platform);
  return [
    ['New graph', binding('newGraph')],
    ['New blank graph', binding('newBlankGraph')],
    ['Next / previous graph tab', `${binding('switchTabNext')} / ${binding('switchTabPrevious')}`],
    ['Close active graph tab', binding('closeTab')],
    ['Add node', binding('addNode')],
    ['Add note', binding('addNote')],
    ['Find in sidebar or canvas', mod === '⌘' ? '⌘F' : 'Ctrl+F'],
    ['Next / previous find result', mod === '⌘' ? '⌘G / ⌘⇧G' : 'Ctrl+G / Ctrl+Shift+G'],
    ['Draw arrow', `${platform === 'macos' ? '⌥ Option' : 'Alt'} + Shift + drag`],
    ['Cut wires', `${platform === 'macos' ? '⌥ Option' : 'Alt'} + click or drag`],
    ...(localDesktopWorkspace ? [['Arrange nodes', binding('arrangeNodes')]] : []),
    ['Move nodes between colored sections', `${platform === 'macos' ? '⌥ Option' : 'Alt'} + drag`],
    ['Toggle Library', binding('toggleLibrary')],
    ['Open node search', binding('openSearch')],
    ['Toggle interactive preview', binding('togglePreviewMode')],
    ['Lock or unlock active editor tab', Object.prototype.hasOwnProperty.call(shortcuts, 'toggleEditorLock')
      ? (!shortcuts.toggleEditorLock ? 'Unassigned' : formatShortcut(shortcuts.toggleEditorLock === DEFAULT_SHORTCUTS.toggleEditorLock ? getDefaultShortcut('toggleEditorLock', platform) : shortcuts.toggleEditorLock, platform))
      : formatShortcut(getDefaultShortcut('toggleEditorLock', platform), platform)],
    ['Open emoji picker in a text field', binding('emojiPicker')],
    ['Export bot', binding('exportBot')],
    ['Toggle server console', binding('toggleConsole')],
    ['Connect / disconnect gateway', binding('connectGateway')],
    ['Rename selected node', binding('renameNode')],
    ['Reload ARC Studio', binding('reloadStudio')],
    ...(localDesktopWorkspace || !desktopMode ? [['Save graph', binding('saveGraph')]] : []),
    ['Undo', binding('undo')],
    ['Redo', Object.prototype.hasOwnProperty.call(shortcuts, 'redo')
      ? (!shortcuts.redo ? 'Unassigned' : formatShortcut(shortcuts.redo === DEFAULT_SHORTCUTS.redo ? getDefaultShortcut('redo', platform) : shortcuts.redo, platform))
      : formatShortcut(getDefaultShortcut('redo', platform), platform)],
    ['Move selected nodes', 'Arrow keys, hold to move faster'],
    ['Copy / paste selected node', `${mod} + C / V`],
    ['Increase / decrease UI scale', `${mod} + + / −`],
    ['Pan canvas', 'Space + drag']
  ];
}

const studioLockKey = (projectId, graphId, studioId) => JSON.stringify([projectId || '', graphId || '', studioId || '']);
const studioLockRoomPrefix = (projectId, graphId) => `${JSON.stringify([projectId || '', graphId || '']).slice(0, -1)},`;
const isStudioLockActive = (locks, projectId, graphId, studioId) => Boolean(studioId && locks[studioLockKey(projectId, graphId, studioId)]?.locked);
const EMPTY_STUDIO_LOCKS = Object.freeze({});
const clientEditorLockKey = (projectId, graphId, editorId) => JSON.stringify([projectId || '', graphId || '', editorId || '']);
const isClientEditorLockActive = (locks, projectId, graphId, editorId) => Boolean(editorId && locks[clientEditorLockKey(projectId, graphId, editorId)]);

function ExportReviewDisclosure({ title, summary, expanded, onToggle, children }) {
  return <section className="export-preflight-disclosure">
    <button type="button" className="export-preflight-disclosure-toggle" aria-expanded={expanded} onClick={onToggle}>
      <span><strong>{title}</strong><small>{summary}</small></span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {expanded && <div className="export-preflight-disclosure-content">{children}</div>}
  </section>;
}

function collectTemplateValuePaths(value, root, depth = 0, output = [], seen = new Set()) {
  if (depth >= 6 || output.length >= 400 || value == null || typeof value !== 'object' || seen.has(value)) return output;
  seen.add(value);
  const entries = Array.isArray(value)
    ? value.slice(0, 10).map((_item, index) => [index, value[index]])
    : Object.entries(value).slice(0, 40).filter(([key]) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key));
  for (const [key, child] of entries) {
    if (output.length >= 400) break;
    const path = Array.isArray(value) ? `${root}[${key}]` : `${root}.${key}`;
    output.push({ path, label: path });
    collectTemplateValuePaths(child, path, depth + 1, output, seen);
  }
  seen.delete(value);
  return output;
}

function slashAttachmentVariables(nodes = [], existingVariables = []) {
  const usedNames = new Set(existingVariables.map((variable) => String(variable?.name || '').toLowerCase()).filter(Boolean));
  return nodes.filter((node) => node?.type === 'event_slash_command').flatMap((node) => {
    const commandName = String(node.data?.commandName || 'command').replace(/[^A-Za-z0-9_-]/g, '_');
    return flattenSlashParameters(node.data?.options).filter(({ option, path }) => Number(option?.type) === 11 && path.every(isValidSlashName)).map(({ option, path }) => ({
      option,
      path,
      baseName: `${commandName}_${path.join('_')}`.slice(0, 64)
    })).map(({ option, path, baseName }) => {
      let name = baseName;
      let suffix = 2;
      while (usedNames.has(name.toLowerCase())) {
        const marker = `_${suffix++}`;
        name = `${baseName.slice(0, 64 - marker.length)}${marker}`;
      }
      usedNames.add(name.toLowerCase());
      return {
        id: `slash_attachment_${node.id}_${path.join('.')}`,
        name,
        type: 'attachment',
        initialValue: { id: '', filename: '', url: '', content_type: '', size: 0 },
        persist: false,
        readOnly: true,
        sourceNodeId: node.id,
        sourceOptionName: option.name,
        sourceOptionPinId: slashOptionPinId(path)
      };
    });
  });
}

function addSlashOptionEditorIds(options = [], nodeId, path = []) {
  return (Array.isArray(options) ? options : []).map((option, index) => {
    const segment = String(option?.name || index);
    const optionPath = [...path, segment];
    return {
      ...option,
      id: option.id || `option:${nodeId}:${optionPath.join('.')}`,
      choices: (Array.isArray(option.choices) ? option.choices : []).map((choice, choiceIndex) => ({ ...choice, id: choice.id || `choice:${nodeId}:${optionPath.join('.')}:${choiceIndex}` })),
      ...([1, 2].includes(Number(option.type)) ? { options: addSlashOptionEditorIds(option.options, nodeId, optionPath) } : {})
    };
  });
}

function stableJson(value) {
  const parts = [];
  const ancestors = new WeakSet();
  const stack = [{ kind: 'value', value }];
  while (stack.length) {
    const frame = stack.pop();
    if (frame.kind === 'text') { parts.push(frame.text); continue; }
    if (frame.kind === 'leave') { ancestors.delete(frame.value); continue; }
    const current = frame.value;
    if (Array.isArray(current)) {
      if (ancestors.has(current)) throw new Error('The graph contains a circular reference and cannot be exported.');
      ancestors.add(current);
      parts.push('[');
      stack.push({ kind: 'leave', value: current });
      stack.push({ kind: 'text', text: ']' });
      for (let index = current.length - 1; index >= 0; index -= 1) {
        stack.push({ kind: 'value', value: current[index] });
        if (index > 0) stack.push({ kind: 'text', text: ',' });
      }
      continue;
    }
    if (current && typeof current === 'object') {
      if (ancestors.has(current)) throw new Error('The graph contains a circular reference and cannot be exported.');
      ancestors.add(current);
      const keys = Object.keys(current).sort().filter((key) => current[key] !== undefined);
      parts.push('{');
      stack.push({ kind: 'leave', value: current });
      stack.push({ kind: 'text', text: '}' });
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const key = keys[index];
        stack.push({ kind: 'value', value: current[key] });
        stack.push({ kind: 'text', text: `${JSON.stringify(key)}:` });
        if (index > 0) stack.push({ kind: 'text', text: ',' });
      }
      continue;
    }
    const encoded = JSON.stringify(current);
    parts.push(encoded === undefined ? 'null' : encoded);
  }
  return parts.join('');
}

async function sha256Hex(value) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 integrity checks are unavailable in this browser.');
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function getSlashOptionSample(option) {
  const typeNum = Number(option?.type || 3);
  const choiceVal = option?.choices?.[0]?.value;
  const val = choiceVal ?? (typeNum === 4 || typeNum === 10 ? 0 : typeNum === 5 ? true : 'sample_value');
  const base = { value: val, name: option?.name || 'option' };
  if (typeNum === 6) return { ...base, id: '123456789012345678', username: 'sample_user', tag: 'sample_user#0000', bot: false };
  if (typeNum === 7) return { ...base, id: '123456789012345678', name: 'general', type: 0 };
  if (typeNum === 8) return { ...base, id: '123456789012345678', name: 'role', color: 0 };
  if (typeNum === 11) return { ...base, id: '123456789012345678', filename: 'attachment.png', url: 'https://cdn.discordapp.com/attachments/...', size: 1024, content_type: 'image/png' };
  if (typeNum === 9) return { ...base, id: '123456789012345678', username: 'sample_target' };
  return base;
}

function getNodeOutputSample(source, pinId, variables, graphNodes, callableGraphs = []) {
  if (!source) return undefined;
  if (source.type === 'function_call') {
    const called = callableGraphs.find((item) => item.id === source.data?.graphId);
    const returned = getFunctionGraphReturnValues(called).find((item) => functionReturnOutputPinId(item) === pinId);
    if (returned) return returned.defaultValue;
    const control = getFunctionGraphControlOutputs(called).find((item) => item.id === pinId);
    if (control) return control.defaultValue;
  }
  if (source.type === 'variable_get' && pinId === 'value') return variables.find((item) => item.id === source.data?.variableId)?.initialValue;
  if (source.type === 'event_modal_submit' && pinId === 'submitted_values') return [{ type: 1, components: [{ custom_id: 'field_id', value: 'text value', values: ['selected_value'] }] }];
  if (source.type === 'build_modal' && pinId === 'modal') {
    const modal = source.data?.modal || {};
    return { custom_id: modal.customId, title: modal.title, components: (modal.components || []).map((field) => ({ type: 18, component: { custom_id: field.customId, value: '', values: [] } })) };
  }
  if (source.type === 'data_get_modal_value' && pinId === 'value') {
    const fieldId = String(source.data?.custom_id || '');
    const field = graphNodes.flatMap((item) => item.type === 'build_modal' ? item.data?.modal?.components || [] : []).find((item) => item.customId === fieldId);
    return ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select', 'checkbox_group'].includes(field?.type) ? ['selected_value'] : '';
  }
  if (source.type === 'event_slash_command' || source.type === 'event_slash_autocomplete') {
    const commandSource = source.type === 'event_slash_command'
      ? source
      : (graphNodes || []).find((node) => node.type === 'event_slash_command');
    if (pinId === 'options') {
      const sample = { $subcommand: 'subcommand', $subcommand_group: 'group' };
      for (const { option, path } of flattenSlashParameters(commandSource?.data?.options)) {
        if (!path.length || !option?.name) continue;
        sample[option.name] = getSlashOptionSample(option);
      }
      return sample;
    }
    if (pinId.startsWith('option_')) {
      const matched = flattenSlashParameters(commandSource?.data?.options).find((item) => item.pinId === pinId || `option_${item.option?.name}` === pinId);
      if (matched?.option) return getSlashOptionSample(matched.option);
    }
    if (pinId === 'interaction') {
      return { id: '123456789012345678', token: 'sample_token', command_name: commandSource?.data?.commandName || 'command' };
    }
    if (pinId === 'query') return 'search query';
    if (pinId === 'focused_option') return 'focused_option_name';
  }
  if (source.type === 'value_text' || source.type === 'value_number' || source.type === 'value_boolean') return source.data?.value;
  if (source.type === 'data_array_create' && pinId === 'array') return Object.keys(source.data || {}).filter((key) => /^item_\d+$/.test(key)).sort().map((key) => source.data[key]);
  const direct = source.data?.[pinId];
  if (direct !== undefined && typeof direct !== 'string') return direct;
  if (pinId === 'value' && source.data?.value !== undefined) return source.data.value;
  return undefined;
}

function getTemplatePreviewInputs(graph, node, variables) {
  if (!graph || !node) return {};
  const byId = new Map((graph.nodes || []).map((item) => [item.id, item]));
  const connections = graph.connections || [];
  const sample = (source, pinId, seen = new Set()) => {
    if (!source || seen.has(source.id) || seen.size > 24) return undefined;
    const direct = getNodeOutputSample(source, pinId, variables, graph.nodes || []);
    if (direct !== undefined) return direct;
    const nextSeen = new Set(seen).add(source.id);
    const input = (id, fallback) => {
      const wire = connections.find((item) => item.targetNodeId === source.id && item.targetPinId === id);
      return wire ? sample(byId.get(wire.sourceNodeId), wire.sourcePinId, nextSeen) : source.data?.[id] ?? fallback;
    };
    if (source.type.startsWith('math_')) {
      if (pinId !== 'result') return undefined;
      const definition = BuiltInNodeDefinitions.find((item) => item.type === source.type);
      const inputs = Object.fromEntries((definition?.inputs || []).map((pin) => [pin.id, input(pin.id, pin.defaultValue)]));
      return evaluateMathNode(source.type, inputs, source.data || {});
    }
    if (source.type === 'data_array_get') {
      const array = input('array', []); const index = Math.trunc(Number(input('index', 0)));
      if (pinId === 'found') return Array.isArray(array) && index >= 0 && index < array.length;
      return Array.isArray(array) && index >= 0 && index < array.length ? array[index] : null;
    }
    if (source.type === 'data_check_value') {
      const value = input('value', undefined); const fallback = input('fallback', '');
      const state = value === undefined ? 'missing' : value === null ? 'null' : typeof value === 'string' && !value.trim() ? 'empty' : 'value';
      return ({ value: state === 'value' ? value : fallback, state, is_missing: state === 'missing', is_null: state === 'null', is_empty: state === 'empty', has_value: state === 'value' })[pinId];
    }
    if (source.type === 'data_object_get' || source.type === 'data_get_value_by_path') {
      const object = input(source.type === 'data_object_get' ? 'object' : 'value', {});
      const path = String(input(source.type === 'data_object_get' ? 'key' : 'path', '') || '');
      let result = { exists: false, value: undefined };
      if (source.type === 'data_object_get') {
        if (path && object != null && Object.hasOwn(Object(object), path)) result = { exists: true, value: object[path] };
      } else {
        const parts = []; let offset = 0; let valid = Boolean(path) && path.length <= 512;
        while (valid && offset < path.length) {
          if (path[offset] === '.') { if (offset === 0 || offset === path.length - 1 || path[offset + 1] === '.' || path[offset + 1] === '[') { valid = false; break; } offset += 1; continue; }
          const remaining = path.slice(offset);
          const bracket = /^\[(?:(\d+)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\]/.exec(remaining);
          const property = /^[A-Za-z_$][A-Za-z0-9_$-]*/.exec(remaining);
          if (bracket) { parts.push(bracket[1] !== undefined ? bracket[1] : (bracket[2] ?? bracket[3]).replace(/\\([\\"'])/g, '$1')); offset += bracket[0].length; }
          else if (property) { parts.push(property[0]); offset += property[0].length; }
          else { valid = false; break; }
          if (parts.length > 64) { valid = false; break; }
        }
        let value = object;
        if (valid) for (const key of parts) {
          if (['__proto__', 'prototype', 'constructor'].includes(String(key)) || value == null || (typeof value !== 'object' && typeof value !== 'string') || !Object.hasOwn(Object(value), key)) { valid = false; break; }
          value = value[key];
        }
        if (valid && parts.length) result = { exists: true, value };
      }
      return ({ value: result.exists ? result.value : source.type === 'data_get_value_by_path' ? input('fallback', '') : null, exists: result.exists })[pinId];
    }
    if (source.type === 'data_find_array_item' || source.type === 'data_filter_array') {
      const array = input('array', []); const items = Array.isArray(array) ? array.slice(0, 10000) : [];
      const path = String(input('path', '') || ''); const wanted = input('value', '');
      const matches = items.map((item, index) => {
        let actual = { exists: true, value: item };
        if (path) {
          const parts = []; let offset = 0; let valid = path.length <= 512;
          while (valid && offset < path.length) {
            if (path[offset] === '.') { if (offset === 0 || offset === path.length - 1 || path[offset + 1] === '.' || path[offset + 1] === '[') { valid = false; break; } offset += 1; continue; }
            const remaining = path.slice(offset); const bracket = /^\[(?:(\d+)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\]/.exec(remaining); const property = /^[A-Za-z_$][A-Za-z0-9_$-]*/.exec(remaining);
            if (bracket) { parts.push(bracket[1] !== undefined ? bracket[1] : (bracket[2] ?? bracket[3]).replace(/\\([\\"'])/g, '$1')); offset += bracket[0].length; }
            else if (property) { parts.push(property[0]); offset += property[0].length; } else { valid = false; break; }
            if (parts.length > 64) valid = false;
          }
          let value = item;
          if (valid) for (const key of parts) { if (['__proto__', 'prototype', 'constructor'].includes(String(key)) || value == null || (typeof value !== 'object' && typeof value !== 'string') || !Object.hasOwn(Object(value), key)) { valid = false; break; } value = value[key]; }
          actual = valid && parts.length ? { exists: true, value } : { exists: false, value: undefined };
        }
        const operator = source.type === 'data_filter_array' ? input('operator', 'equals') : 'equals';
        const value = actual.value;
        const matched = operator === 'exists' ? actual.exists
          : operator === 'is_empty' ? actual.exists && (value == null || value === '' || Array.isArray(value) && !value.length || typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)
            : !actual.exists ? false
              : operator === 'not_equals' ? !Object.is(value, wanted)
                : operator === 'contains' ? typeof value === 'string' ? value.includes(String(wanted ?? '')) : Array.isArray(value) && value.some((entry) => Object.is(entry, wanted))
                  : operator === 'starts_with' ? typeof value === 'string' && value.startsWith(String(wanted ?? ''))
                    : operator === 'ends_with' ? typeof value === 'string' && value.endsWith(String(wanted ?? ''))
                      : operator === 'greater_than' ? value > wanted
                        : operator === 'greater_or_equal' ? value >= wanted
                          : operator === 'less_than' ? value < wanted
                            : operator === 'less_or_equal' ? value <= wanted
                              : Object.is(value, wanted);
        return { item, index, matched };
      }).filter((entry) => entry.matched);
      if (source.type === 'data_find_array_item') { const found = matches[0]; return ({ item: found?.item ?? null, index: found?.index ?? -1, found: Boolean(found) })[pinId]; }
      if (pinId === 'count') return matches.length;
      return pinId === 'array' ? matches.map(({ item }) => item) : undefined;
    }
    return undefined;
  };
  return Object.fromEntries(connections.filter((wire) => wire.targetNodeId === node.id).map((wire) => [wire.targetPinId, sample(byId.get(wire.sourceNodeId), wire.sourcePinId)]).filter(([, value]) => value !== undefined));
}

function getEventTemplatePaths(graph) {
  if (!graph) return [];
  const definitions = new Map(BuiltInNodeDefinitions.map((definition) => [definition.type, definition]));
  const eventTypes = new Set((graph.nodes || []).map((node) => node?.type).filter((type) => definitions.get(type)?.templatePaths?.length));
  const paths = new Map();
  for (const node of graph.nodes || []) {
    const definition = definitions.get(node?.type);
    for (const item of definition?.templatePaths || []) {
      if (!item?.path) continue;
      const key = item.path.toLowerCase();
      if (paths.has(key)) continue;
      const label = eventTypes.size > 1 ? `${definition.label || 'Event'} · ${item.label || item.path}` : (item.label || item.path);
      paths.set(key, { path: item.path, label });
    }
    if (node?.type === 'event_slash_command') {
      const slashOptions = flattenSlashParameters(node.data?.options).filter(({ path: p }) => p.every(isValidSlashName));
      for (const { option, path: optionPath } of slashOptions) {
        const optionName = option?.name;
        if (!optionName) continue;
        const typeNum = Number(option.type || 3);
        const typeLabel = ({
          3: 'Text', 4: 'Integer', 5: 'Boolean', 6: 'User', 7: 'Channel', 8: 'Role', 9: 'Mentionable', 10: 'Number', 11: 'Attachment'
        })[typeNum] || 'Argument';
        let choiceDesc = '';
        if (Array.isArray(option.choices) && option.choices.length > 0) {
          choiceDesc = ` · Choices: ${option.choices.map((c) => c.name || c.value).join(', ')}`;
        } else if (option.autocomplete) {
          choiceDesc = ' · Autocomplete';
        }
        const optionLabel = `${optionPath.join(' / ')} (${typeLabel})${choiceDesc}`;
        for (const root of [`interaction.options.${optionName}`, `options.${optionName}`]) {
          const key = root.toLowerCase();
          if (!paths.has(key)) paths.set(key, { path: root, label: `Slash Argument · ${optionLabel}` });
        }
        let subProps = [
          { key: 'value', label: 'Value' },
          { key: 'name', label: 'Name' }
        ];
        if (typeNum === 6) subProps.push(...(DISCORD_OBJECT_PROPERTIES.user || []));
        else if (typeNum === 7) subProps.push(...(DISCORD_OBJECT_PROPERTIES.channel || []));
        else if (typeNum === 8) subProps.push(...(DISCORD_OBJECT_PROPERTIES.role || []));
        else if (typeNum === 11) subProps.push({ key: 'id', label: 'Attachment ID' }, { key: 'filename', label: 'Filename' }, { key: 'url', label: 'URL' }, { key: 'content_type', label: 'Content Type' }, { key: 'size', label: 'Size' });
        else if (typeNum === 9) subProps.push({ key: 'id', label: 'Snowflake ID' }, { key: 'username', label: 'Username' });
        for (const prop of subProps) {
          for (const root of [`interaction.options.${optionName}.${prop.key}`, `options.${optionName}.${prop.key}`]) {
            const key = root.toLowerCase();
            if (!paths.has(key)) paths.set(key, { path: root, label: `Slash Argument · ${optionName}.${prop.label || prop.key}` });
          }
        }
      }
    }
    if (node?.type === 'function_input') {
      const args = getFunctionInputArguments(node);
      for (const arg of args) {
        const name = arg.name;
        if (!name) continue;
        for (const root of [`args.${name}`, name]) {
          const key = root.toLowerCase();
          if (!paths.has(key)) paths.set(key, { path: root, label: `Function Argument · ${name} (${arg.valueType})` });
        }
        let subProps = [];
        if (arg.valueType === 'user_id' || /(^|_)user(_|$)|author|member/i.test(name)) subProps = DISCORD_OBJECT_PROPERTIES.user || [];
        else if (arg.valueType === 'channel_id' || arg.valueType === 'thread_id' || /(^|_)channel(_|$)|thread/i.test(name)) subProps = DISCORD_OBJECT_PROPERTIES.channel || [];
        else if (arg.valueType === 'role_id' || /(^|_)role(_|$)/i.test(name)) subProps = DISCORD_OBJECT_PROPERTIES.role || [];
        for (const prop of subProps) {
          for (const root of [`args.${name}.${prop.key}`, `${name}.${prop.key}`]) {
            const key = root.toLowerCase();
            if (!paths.has(key)) paths.set(key, { path: root, label: `Function Argument · ${name}.${prop.label || prop.key}` });
          }
        }
      }
    }
  }
  return [...paths.values()];
}

function getTemplateVariableValue(variable) {
  const value = variable?.initialValue;
  if (String(variable?.type || '').toLowerCase() !== 'object' || typeof value !== 'string') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : value;
  } catch {
    return value;
  }
}

function getTemplateValuePaths(graph, node, variables, mediaAssets = [], callableGraphs = []) {
  const paths = TEMPLATE_SYSTEM_PATHS.map((item) => ({ path: item.path, label: item.label || item.path }));
  for (const asset of mediaAssets) {
    if (!asset?.filename || /[{}]/.test(asset.filename)) continue;
    paths.push({ path: `path://${asset.filename}`, label: `path://${asset.filename} · Project media` });
  }
  for (const variable of variables) {
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable.name || '')) collectTemplateValuePaths(getTemplateVariableValue(variable), variable.name, 0, paths);
  }
  if (!graph || !node) return paths;
  const nodeById = new Map((graph.nodes || []).map((item) => [item.id, item]));
  for (const wire of graph.connections || []) {
    if (wire.targetNodeId !== node.id) continue;
    const argument = /^arg_(\d+)$/.exec(wire.targetPinId);
    const slot = /^slot_(.+)$/.exec(wire.targetPinId);
    if (!argument && !slot) continue;
    const root = argument ? `arg${argument[1]}` : slot[1];
    const sample = getNodeOutputSample(nodeById.get(wire.sourceNodeId), wire.sourcePinId, variables, graph.nodes || [], callableGraphs);
    collectTemplateValuePaths(sample, root, 0, paths);
  }
  for (const called of callableGraphs) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(called?.name || '') || isReservedTemplateRoot(called.name)) continue;
    const prefix = `${called.name}()`;
    for (const output of getFunctionGraphReturnValues(called)) {
      const outputName = output.legacy ? '' : String(output.name || output.returnId);
      if (!outputName || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(outputName)) continue;
      paths.push({ path: `${prefix}.${outputName}`, label: `${called.name} · ${outputName}` });
      collectTemplateValuePaths(output.defaultValue, `${prefix}.${outputName}`, 0, paths);
    }
    if (getFunctionGraphControlOutputs(called).length) {
      paths.push({ path: `${prefix}.func.success`, label: `${called.name} · func.success` });
      paths.push({ path: `${prefix}.func.error`, label: `${called.name} · func.error` });
    }
  }
  for (const item of getEventTemplatePaths(graph)) {
    const root = item.path.split(/[.[]/)[0].toLowerCase();
    if (variables.some((variable) => String(variable?.name || '').toLowerCase() === root)) continue;
    paths.push(item);
  }
  return [...new Map(paths.map((item) => [item.path, item])).values()];
}

function getTemplateSocketSuggestions(graph, targetNode) {
  if (!graph) return [];
  const definitions = new Map(BuiltInNodeDefinitions.map((definition) => [definition.type, definition]));
  const suggestions = [];
  const seen = new Set();
  for (const sourceNode of graph.nodes || []) {
    if (sourceNode.id === targetNode?.id) continue;
    const definition = definitions.get(sourceNode.type);
    for (const pin of definition?.outputs || []) {
      if (pin.type === 'exec' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(pin.id) || seen.has(pin.id.toLowerCase())) continue;
      seen.add(pin.id.toLowerCase());
      suggestions.push({ name: pin.id, label: `${sourceNode.label || definition.label} · ${pin.label || pin.id}` });
    }
  }
  if (targetNode?.type === 'format_text') {
    const definition = definitions.get(targetNode.type);
    for (const pin of getNodeArgumentPins(targetNode, definition?.inputs || [], graph.connections || [])) {
      const name = pin.id.replace(/^arg_/, 'arg');
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      suggestions.push({ name, label: pin.label || name });
    }
  }
  return suggestions;
}

function mergeCollaborativeAttachments(current, incoming) {
  const localByName = new Map((current || []).filter((item) => item?.filename).map((item) => [item.filename, item]));
  return (incoming || []).map((item) => {
    const local = localByName.get(item?.filename);
    return { ...item, ...(item?.data ? {} : local?.data ? { data: local.data } : {}) };
  });
}

function collaborativeAttachments(attachments = []) {
  return attachments.map(({ data, ...metadata }) => data && data.length <= 80_000 ? { ...metadata, data } : metadata);
}

function collaborativeEmbedDraft(studio) {
  return { name: studio.name, content: studio.content || '', blocks: studio.blocks || [], components: studio.components || [], componentsV2Layout: studio.componentsV2Layout || [], componentsV2Enabled: Boolean(studio.componentsV2Enabled), attachments: collaborativeAttachments(studio.attachments || []) };
}

function getTextEdit(base, next) {
  let start = 0;
  while (start < base.length && start < next.length && base[start] === next[start]) start += 1;
  let suffix = 0;
  while (suffix < base.length - start && suffix < next.length - start && base[base.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1;
  return { start, deleteCount: base.length - start - suffix, insertText: next.slice(start, next.length - suffix) };
}

function applyTextEdit(value, edit) {
  return `${value.slice(0, edit.start)}${edit.insertText}${value.slice(edit.start + edit.deleteCount)}`;
}

function mergeCollaborativeText(base, local, remote, localUserId, remoteUserId) {
  if (local === base) return remote;
  if (remote === base || local === remote) return local;
  if (remote.includes(local)) return remote;
  if (local.includes(remote)) return local;
  const localEdit = getTextEdit(base, local);
  const remoteEdit = getTextEdit(base, remote);
  const localEnd = localEdit.start + localEdit.deleteCount;
  const remoteEnd = remoteEdit.start + remoteEdit.deleteCount;
  const sameInsertPoint = localEdit.deleteCount === 0 && remoteEdit.deleteCount === 0 && localEdit.start === remoteEdit.start;
  if (!sameInsertPoint && localEnd <= remoteEdit.start) return applyTextEdit(applyTextEdit(base, localEdit), { ...remoteEdit, start: remoteEdit.start + localEdit.insertText.length - localEdit.deleteCount });
  if (!sameInsertPoint && remoteEnd <= localEdit.start) return applyTextEdit(applyTextEdit(base, remoteEdit), { ...localEdit, start: localEdit.start + remoteEdit.insertText.length - remoteEdit.deleteCount });
  return String(localUserId || '') <= String(remoteUserId || '') ? local : remote;
}

function makeExportJsonSafe(value, ancestors = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value !== 'object') return undefined;
  if (ancestors.has(value)) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (ArrayBuffer.isView(value)) return Array.from(value, (item) => makeExportJsonSafe(item, ancestors));
  ancestors.add(value);
  let safe;
  if (Array.isArray(value)) {
    safe = value.map((item) => {
      const result = makeExportJsonSafe(item, ancestors);
      return result === undefined ? null : result;
    });
  } else {
    safe = {};
    for (const [key, item] of Object.entries(value)) {
      const result = makeExportJsonSafe(item, ancestors);
      if (result !== undefined) safe[key] = result;
    }
  }
  ancestors.delete(value);
  return safe;
}

function exportGraphPayload(graph) {
  return makeExportJsonSafe({
    id: graph?.id,
    name: graph?.name,
    ...(graph?.enabled === false ? { enabled: false } : {}),
    graphType: graph?.graphType,
    variables: graph?.variables || [],
    nodes: graph?.nodes || [],
    connections: graph?.connections || [],
    tagGroups: graph?.tagGroups || [],
    notes: graph?.notes || [],
    arrows: (graph?.arrows || []).filter((arrow) => arrow?.locked)
  });
}

function getInitialTheme() {
  const savedTheme = readAppStorage('arc_theme');
  if (savedTheme === 'dark' || savedTheme === 'light') return savedTheme;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function updateNativeTheme(choice) {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function'
    ? invoke('set_application_theme', { choice })
    : Promise.resolve();
}

function hasSavedThemeChoice() {
  const savedTheme = readAppStorage('arc_theme');
  return savedTheme === 'dark' || savedTheme === 'light';
}

function hasSavedColorThemeChoice() {
  if (readAppStorage('arc_color_theme_choice') === 'true') return true;
  const savedColorTheme = readAppStorage('arc_color_theme');
  return Boolean(savedColorTheme && normalizeThemePreset(savedColorTheme) !== 'default');
}

function safeStorageGet(key, fallback = '') {
  return readAppStorage(key, fallback);
}

function safeStorageSet(key, value) {
  try {
    if (localStorage.getItem('arc_safe_mode') === 'true' && ['arc_editor_settings', 'arc_theme', 'arc_color_theme', 'arc_color_theme_choice', 'arc_custom_theme'].includes(key)) return;
  } catch {}
  writeAppStorage(key, value);
}

function safeStorageRemove(key) {
  removeAppStorage(key);
}

function graphWarningIdentity(item) {
  return JSON.stringify([item?.projectId || '', item?.graphId || '', item?.nodeId || '', item?.message || '']);
}

function readIgnoredGraphWarnings() {
  try {
    const stored = JSON.parse(safeStorageGet('arc_ignored_graph_warnings', '[]'));
    return Array.isArray(stored) ? stored.filter((item) => item && item.projectId && item.graphId && item.nodeId && item.message) : [];
  } catch { return []; }
}

function applyIgnoredGraphWarnings(report, projectId, ignoredWarnings) {
  if (!report) return report;
  const issueItems = Array.isArray(report.issueItems) ? report.issueItems : [];
  const ignored = [];
  const remaining = [];
  for (const item of issueItems) {
    const shouldIgnore = item.kind === 'warning' && item.nodeId && ignoredWarnings.some((entry) => graphWarningIdentity(entry) === graphWarningIdentity({ ...item, projectId }));
    (shouldIgnore ? ignored : remaining).push(item);
  }
  const warningIssues = remaining.filter((item) => item.kind === 'warning');
  const warnings = [...new Set(warningIssues.map((item) => item.message))];
  const warningNodeIds = Object.fromEntries(warningIssues.filter((item) => item.nodeId).map((item) => [item.message, item.nodeId]));
  return { ...report, warnings, warningNodeIds, issueItems: remaining, ignoredIssueItems: ignored };
}

function readLocalDesktopSessionToken() {
  try { return localStorage.getItem('arc_local_session_token') || ''; }
  catch { return ''; }
}

function writeLocalDesktopSessionToken(token) {
  try { localStorage.setItem('arc_local_session_token', token); }
  catch {}
}

function removeLocalDesktopSessionToken() {
  try { localStorage.removeItem('arc_local_session_token'); }
  catch {}
  try { window.__TAURI_INTERNALS__?.invoke?.('delete_local_session_token').catch(() => {}); }
  catch {}
}

function getInitialAuthToken(desktopMode) {
  if (desktopMode) {
    try {
      if (readWindowStorage('arc_workspace_mode') !== 'remote') {
        return readLocalDesktopSessionToken() || safeStorageGet('arc_token');
      }
    } catch {}
  }
  return safeStorageGet('arc_token');
}

function readStoredJson(key, fallback) {
  try {
    const saved = readAppStorage(key);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

function readSidebarWidths() {
  const saved = readStoredJson('arc_sidebar_widths', DEFAULT_SIDEBAR_WIDTHS);
  return Object.fromEntries(Object.keys(DEFAULT_SIDEBAR_WIDTHS).map((id) => {
    const value = Number(saved[id]);
    return [id, Number.isFinite(value) ? Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, value)) : DEFAULT_SIDEBAR_WIDTHS[id]];
  }));
}

function nodeTopLeftAtCenter(type, center) {
  const definition = BuiltInNodeDefinitions.find((item) => item.type === type);
  const rows = Math.max(definition?.inputs?.length || 0, definition?.outputs?.length || 0);
  return { x: (center?.x || 0) - 124, y: (center?.y || 0) - (76 + rows * 23) / 2 };
}

const CANONICAL_UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

function projectIdFromRouteSegment(segment) {
  const value = String(segment || '');
  if (/^project_/i.test(value)) return value;
  return CANONICAL_UUID.test(value) ? `project_${value.toLowerCase()}` : value;
}

function projectIdToRouteSegment(projectId) {
  const match = String(projectId || '').match(/^project_([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
  return match ? match[1].toLowerCase() : String(projectId || '');
}

function graphIdFromRouteSegment(segment) {
  const value = String(segment || '');
  if (CANONICAL_UUID.test(value)) return `graph_${value.toLowerCase()}`;
  const imported = value.match(/^import_([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
  if (imported) return `graph_import_${imported[1].toLowerCase()}`;
  return value;
}

function graphIdToRouteSegment(graphId) {
  const value = String(graphId || '');
  const imported = value.match(/^graph_import_([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
  if (imported) return `import_${imported[1].toLowerCase()}`;
  const match = value.match(/^graph_([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i);
  return match ? match[1].toLowerCase() : value;
}

function assetIdToRouteSegment(assetId, kind) {
  const prefix = kind === 'popup-modal' ? 'modal_asset_' : kind === 'components' || kind === 'components-v2' ? 'components_v2_asset_' : 'embed_asset_';
  return String(assetId || '').startsWith(prefix) ? String(assetId).slice(prefix.length) : String(assetId || '');
}

function assetIdFromRouteSegment(segment, kind) {
  const value = decodeURIComponent(String(segment || ''));
  if (!value || value.includes('_asset_')) return value;
  const prefix = kind === 'popup-modal' ? 'modal_asset_' : kind === 'components' || kind === 'components-v2' ? 'components_v2_asset_' : 'embed_asset_';
  return `${prefix}${value}`;
}

function savedStandaloneStudioRoute(studio, asset, kind) {
  const routeKind = kind === 'popup-modal' ? 'popup-modal' : asset?.kind === 'components-v2' ? 'components' : 'embed';
  return { ...(studio?.route || {}), kind: routeKind, mode: 'asset', assetId: asset?.id, standaloneTab: true };
}

function readBrowserStudioRoute() {
  const match = window.location.pathname.match(/^\/projects\/([^/]+)(?:\/(?:graphs\/([^/]+)|assets\/([^/]+)\/([^/]+)|assets\/([^/]+)))?\/?$/);
  const params = new URLSearchParams(window.location.search);
  try {
    return {
      projectId: match ? projectIdFromRouteSegment(decodeURIComponent(match[1])) : '',
      graphId: match?.[2] ? graphIdFromRouteSegment(decodeURIComponent(match[2])) : '',
      nodeId: params.get('node') || '',
      panel: params.get('panel') || '',
      librarySection: params.get('library') || '',
      variableScope: params.get('variableScope') || '',
      emptyWorkspace: params.get('empty') === '1',
      studio: {
        kind: params.get('studio') || (match?.[3] ? decodeURIComponent(match[3]) : match?.[5] ? 'embed' : ''),
        nodeId: params.get('studioNode') || '',
        fieldKey: params.get('studioField') || '',
        label: params.get('studioLabel') || '',
        maxLength: Number(params.get('studioMax')) || 0,
        scope: params.get('studioScope') || '',
        variableId: params.get('studioVariable') || '',
        mode: params.get('studioMode') || (match?.[3] ? 'asset' : ''),
        standaloneTab: params.get('studioStandalone') === '1' || Boolean(match?.[3] || match?.[5]),
        tab: params.get('studioTab') || (match?.[3] && match[3] === 'components' ? 'components' : match?.[3] ? 'embed' : ''),
        assetId: params.get('studioAsset') || (match?.[4] ? assetIdFromRouteSegment(match[4], decodeURIComponent(match[3])) : match?.[5] ? decodeURIComponent(match[5]) : ''),
        mediaAssetId: params.get('studioMediaAsset') || '',
        blockId: params.get('studioBlock') || '',
        blockKey: params.get('studioBlockField') || '',
        blockCollection: params.get('studioBlockCollection') || ''
      }
    };
  } catch { return { projectId: '', graphId: '', nodeId: '', panel: '', librarySection: '', variableScope: '', emptyWorkspace: false, studio: { kind: '' } }; }
}

function writeStudioRouteParams(params, route) {
  if (!route?.kind) return;
  const fields = {
    studio: route.kind,
    studioNode: route.nodeId,
    studioField: route.fieldKey,
    studioLabel: route.label,
    studioMax: route.maxLength,
    studioScope: route.scope,
    studioVariable: route.variableId,
    studioMode: route.mode,
    studioStandalone: route.standaloneTab ? '1' : '',
    studioTab: route.tab,
    studioAsset: route.assetId,
    studioMediaAsset: route.mediaAssetId,
    studioBlock: route.blockId,
    studioBlockField: route.blockKey,
    studioBlockCollection: route.blockCollection
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && String(value) !== '') params.set(key, String(value));
  }
}
export function App() {
  const appIconRevisionRef = useRef(0);
  const appIconUpdateQueueRef = useRef(Promise.resolve());
  useEffect(() => {
    const expandNativeTextLimit = (element) => {
      const tag = element?.tagName;
      const inputType = String(element?.type || '').toLowerCase();
      if (tag !== 'TEXTAREA' && !(tag === 'INPUT' && ['text', 'search', 'url', 'tel', 'email', 'password'].includes(inputType))) return;
      const attributeLimit = Number(element.getAttribute('maxlength'));
      const softLimit = Number(element.getAttribute('data-soft-maxlength'));
      const previousLogicalLimit = Number(element.dataset.arcLogicalMaxlength);
      const previousExpandedLimit = Number(element.dataset.arcExpandedMaxlength);
      const configuredLimit = Number.isSafeInteger(softLimit) && softLimit > 0
        ? softLimit
        : attributeLimit === previousExpandedLimit && previousLogicalLimit > 0 ? previousLogicalLimit : attributeLimit;
      if (!Number.isSafeInteger(configuredLimit) || configuredLimit <= 0) return;
      const desiredExpandedLimit = Math.min(2147483647, Math.max(1024, configuredLimit * 15));
      if (attributeLimit === desiredExpandedLimit && previousLogicalLimit === configuredLimit && previousExpandedLimit === desiredExpandedLimit) return;
      const logicalLimit = configuredLimit;
      const expandedLimit = desiredExpandedLimit;
      element.dataset.arcLogicalMaxlength = String(logicalLimit);
      element.dataset.arcExpandedMaxlength = String(expandedLimit);
      if (attributeLimit !== expandedLimit) element.setAttribute('maxlength', String(expandedLimit));
    };
    const scan = (root) => {
      if (root?.matches?.('[maxlength]')) expandNativeTextLimit(root);
      root?.querySelectorAll?.('[maxlength]').forEach(expandNativeTextLimit);
    };
    scan(document.documentElement);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') expandNativeTextLimit(record.target);
        else for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) scan(node);
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['maxlength'] });
    return () => observer.disconnect();
  }, []);
  const desktopMode = Boolean(window.__ARC_STUDIO_CONFIG__?.desktop);
  const intelMacDevDesktop = desktopMode
    && import.meta.env.DEV
    && window.__ARC_STUDIO_CONFIG__?.platform === 'macos'
    && /^(?:x86_64|x64)-/.test(String(window.__ARC_STUDIO_CONFIG__?.target || ''));
  const desktopReleaseChannel = window.__ARC_STUDIO_CONFIG__?.releaseChannel === 'nightly' ? 'nightly' : 'stable';
  const initialBrowserRouteRef = useRef(null);
  if (!desktopMode && initialBrowserRouteRef.current === null) initialBrowserRouteRef.current = readBrowserStudioRoute();
  const browserRouteHandledRef = useRef(false);
  const browserProjectSwitchRef = useRef(false);
  const browserInitialRouteSettledRef = useRef(false);
  const browserStudioRestorePendingRef = useRef(Boolean(initialBrowserRouteRef.current?.studio?.kind));
  const shortcutPlatform = window.__ARC_STUDIO_CONFIG__?.platform || (/Mac|iPhone|iPad/.test(navigator.platform) ? 'macos' : /Linux/i.test(navigator.platform) ? 'linux' : 'windows');
  const macOSDesktop = desktopMode && shortcutPlatform === 'macos';
  const [workspaceMode, setWorkspaceMode] = useState(() => {
    try { return desktopMode && readWindowStorage('arc_workspace_mode') === 'remote' ? 'remote' : 'local'; }
    catch { return 'local'; }
  });
  const workspaceModeRef = useRef(workspaceMode);
  workspaceModeRef.current = workspaceMode;
  const desktopPasskeyBridgeState = (() => {
    if (desktopMode) return '';
    try { return new URLSearchParams(window.location.search).get('arc_passkey_state') || ''; } catch { return ''; }
  })();
  const externalCollaborativeWorkspace = !desktopMode || workspaceMode === 'remote';
  const [workspaceSwitchOpen, setWorkspaceSwitchOpen] = useState(false);
  const localSessionRef = useRef(null);
  const workspaceReturnRef = useRef(null);
  const authCompleteRef = useRef(null);
  const connectWorkspaceRef = useRef(null);
  if (desktopMode && !localSessionRef.current) {
    const savedLocalToken = readLocalDesktopSessionToken();
    if (savedLocalToken) localSessionRef.current = { token: savedLocalToken, user: null };
  }
  const localDesktopWorkspace = desktopMode && workspaceMode === 'local';
  const [remoteWorkspaceUrl, setRemoteWorkspaceUrl] = useState(() => {
    try { return desktopMode ? readWindowStorage('arc_remote_workspace_url') || '' : ''; }
    catch { return ''; }
  });
  const [remoteWorkspaceName, setRemoteWorkspaceName] = useState(() => {
    try { return desktopMode ? (safeStorageGet('arc_remote_workspace_name') || '').slice(0, 35) : ''; }
    catch { return ''; }
  });
  const externalWorkspaceName = remoteWorkspaceName || 'Private Workspace';
  const [supportedWorkspaceNodeTypes, setSupportedWorkspaceNodeTypes] = useState(null);
  const [failedWorkspaceNodeTypes, setFailedWorkspaceNodeTypes] = useState(() => new Set());
  const [workspaceCompatibilityNotice, setWorkspaceCompatibilityNotice] = useState('');
  const [pluginDefinitionsRevision, setPluginDefinitionsRevision] = useState(0);
  const nodeRegistryRevisionRef = useRef('');
  const availableNodeDefinitions = useMemo(() => getAvailableNodeDefinitions(BuiltInNodeDefinitions, supportedWorkspaceNodeTypes, failedWorkspaceNodeTypes), [failedWorkspaceNodeTypes, pluginDefinitionsRevision, supportedWorkspaceNodeTypes]);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const [networkOnline, setNetworkOnline] = useState(() => navigator.onLine !== false);
  const [appUpdate, setAppUpdate] = useState(null);
  const [desktopUpdateChecking, setDesktopUpdateChecking] = useState(false);
  const [desktopUpdateCooldownUntil, setDesktopUpdateCooldownUntil] = useState(0);
  const desktopUpdateCooldownUntilRef = useRef(0);
  const [serverUpdate, setServerUpdate] = useState(null);
  const [downloadedUpdateReady, setDownloadedUpdateReady] = useState(null);
  const [releaseNotesNotice, setReleaseNotesNotice] = useState(null);
  const [updateNotice, setUpdateNotice] = useState(null);
  const [updateInstallPromptOpen, setUpdateInstallPromptOpen] = useState(false);
  const [installUpdateConfirmOpen, setInstallUpdateConfirmOpen] = useState(false);
  const [updatePermissionHelpOpen, setUpdatePermissionHelpOpen] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const updateRef = useRef(null);
  const desktopUpdateCheckRef = useRef(null);
  const stableAutoDownloadVersionRef = useRef('');
  const startupStagedUpdateCheckedRef = useRef(false);
  const autoInstallStagedUpdateOnLaunchRef = useRef(false);
  const [canResetPrimaryAdminWithMasterKey, setCanResetPrimaryAdminWithMasterKey] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [authToken, setAuthToken] = useState(() => getInitialAuthToken(desktopMode));
  const [showLandscapePrompt, setShowLandscapePrompt] = useState(false);
  const orientationFullscreenRef = useRef(false);
  useEffect(() => {
    if (!authToken || desktopMode || !window.matchMedia?.('(pointer: coarse)').matches) {
      setShowLandscapePrompt(false);
      return undefined;
    }
    const updateOrientationPrompt = () => setShowLandscapePrompt(window.matchMedia('(orientation: portrait)').matches);
    updateOrientationPrompt();
    window.addEventListener('resize', updateOrientationPrompt);
    window.screen?.orientation?.addEventListener?.('change', updateOrientationPrompt);
    return () => {
      window.removeEventListener('resize', updateOrientationPrompt);
      window.screen?.orientation?.removeEventListener?.('change', updateOrientationPrompt);
    };
  }, [authToken, desktopMode]);
  useEffect(() => {
    if (authToken || !orientationFullscreenRef.current) return;
    window.screen?.orientation?.unlock?.();
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    orientationFullscreenRef.current = false;
  }, [authToken]);
  const forceSignOutRef = useRef(null);
  const [localSessionRestoreReady, setLocalSessionRestoreReady] = useState(() => !desktopMode || workspaceMode !== 'local' || Boolean(getInitialAuthToken(desktopMode)));
  const [currentUser, setCurrentUser] = useState(null);
  const [collaborators, setCollaborators] = useState([]);
  const [projectCollaboration, setProjectCollaboration] = useState({ projectId: '', graphIds: [], tabsInitialized: false, users: [] });
  const [remoteCollaborationActions, setRemoteCollaborationActions] = useState([]);
  const [sharedStudioLocks, setStudioLocks] = useState({});
  const studioLocks = localDesktopWorkspace ? EMPTY_STUDIO_LOCKS : sharedStudioLocks;
  const previousStudioLocksRef = useRef(studioLocks);
  const [graphChatBubbles, setGraphChatBubbles] = useState([]);
  const [graphChatHistory, setGraphChatHistory] = useState([]);
  const graphChatNotificationTimesRef = useRef(new Map());
  const graphChatHistoryUserRef = useRef(null);
  useEffect(() => {
    const userId = currentUser?.id || null;
    if (graphChatHistoryUserRef.current && graphChatHistoryUserRef.current !== userId) setGraphChatHistory([]);
    graphChatHistoryUserRef.current = userId;
  }, [currentUser?.id]);
  useEffect(() => {
    const incoming = graphChatBubbles.filter((bubble) => bubble?.id && typeof bubble.content === 'string' && bubble.projectId);
    if (!incoming.length) return;
    setGraphChatHistory((current) => {
      const byKey = new Map(current.map((item) => [item.clientActionId || item.id, item]));
      let changed = false;
      for (const bubble of incoming) {
        const key = bubble.clientActionId || bubble.id;
        if (byKey.get(key) !== bubble) {
          byKey.set(key, bubble);
          changed = true;
        }
      }
      return changed ? [...byKey.values()].slice(-80) : current;
    });
  }, [graphChatBubbles]);
  const [transientCanvasArrows, setTransientCanvasArrows] = useState([]);
  const [followCollaboratorRequest, setFollowCollaboratorRequest] = useState(null);
  const [noteEditLockState, setNoteEditLockState] = useState({ roomKey: '', locks: {} });
  const [nodeMoveLockState, setNodeMoveLockState] = useState({ roomKey: '', locks: {} });
  const [collaborationSocketStatus, setCollaborationSocketStatus] = useState('connecting');
  const [collaborationLatencyMs, setCollaborationLatencyMs] = useState(null);
  const [minimumRequiredClientVersion, setMinimumRequiredClientVersion] = useState('');
  const [collaborationConnectionFlaky, setCollaborationConnectionFlaky] = useState(false);
  const [hasEstablishedCollaboration, setHasEstablishedCollaboration] = useState(false);
  const [transientCanvasMotionSupported, setTransientCanvasMotionSupported] = useState(false);
//
  const [workspaceSupportsPasskeys, setWorkspaceSupportsPasskeys] = useState(false);
  const remoteGraphConflictsRef = useRef(new Set());
  const deletedGraphsRef = useRef(new Set());
  const noteEditConflictToastRef = useRef(new Set());
  const [socketReadyRevision, setSocketReadyRevision] = useState(0);
  const socketReadyRevisionRef = useRef(socketReadyRevision);
  socketReadyRevisionRef.current = socketReadyRevision;
  const [liveSyncRevision, setLiveSyncRevision] = useState(0);
  const [localAccountUsername, setLocalAccountUsername] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [studioVersion, setStudioVersion] = useState(studioPackage.version);
  const [studioServerVersion, setStudioServerVersion] = useState('');
  const currentUpdateChannel = desktopMode
    ? desktopReleaseChannel
    : /-(?:alpha|beta|rc|nightly)(?:[.-]|$)/i.test(studioServerVersion || studioVersion) ? 'nightly' : 'stable';
  const [isReady, setIsReady] = useState(false);
  const desktopStartupRevealRef = useRef(false);
  useEffect(() => {
    if (!desktopMode || (!isReady && !desktopPasskeyBridgeState) || desktopStartupRevealRef.current) return;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') return;
    desktopStartupRevealRef.current = true;
    invoke('show_main_window_after_startup').catch(() => { desktopStartupRevealRef.current = false; });
  }, [desktopMode, desktopPasskeyBridgeState, isReady]);
  const [safeMode, setSafeModeState] = useState(resolveSafeMode);
  const [theme, setTheme] = useState(() => safeMode ? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : getInitialTheme());
  const [hasThemeChoice, setHasThemeChoice] = useState(() => !safeMode && hasSavedThemeChoice());
  const [colorTheme, setColorTheme] = useState(() => safeMode ? 'default' : normalizeThemePreset(readAppStorage('arc_color_theme')));
  const [hasColorThemeChoice, setHasColorThemeChoice] = useState(() => !safeMode && hasSavedColorThemeChoice());
  const [customTheme, setCustomTheme] = useState(() => {
    if (safeMode) return null;
    try { return validateThemeDocument(JSON.parse(readAppStorage('arc_custom_theme', 'null'))); }
    catch { return null; }
  });
  const customThemeSaveTimerRef = useRef(null);
  useEffect(() => {
    window.clearTimeout(customThemeSaveTimerRef.current);
    if (safeMode || !customTheme) return undefined;
    customThemeSaveTimerRef.current = window.setTimeout(() => {
      safeStorageSet('arc_custom_theme', JSON.stringify(customTheme));
    }, 250);
    return () => window.clearTimeout(customThemeSaveTimerRef.current);
  }, [customTheme, safeMode]);
  const hasColorThemeChoiceRef = useRef(hasColorThemeChoice);
  const [settings, setSettings] = useState(() => {
    if (safeMode) return { ...DEFAULT_SETTINGS, uiSounds: desktopMode };
    const stored = readStoredJson('arc_editor_settings', { ...DEFAULT_SETTINGS, uiSounds: desktopMode });
    const { canvasRenderer: _removedRenderer, ...cleanSettings } = stored;
    const storedRendererDebug = stored.rendererDebug && typeof stored.rendererDebug === 'object' && !Array.isArray(stored.rendererDebug) ? stored.rendererDebug : {};
    const { showSocketHitAreas: _legacySocketHitAreas, ...cleanRendererDebug } = storedRendererDebug;
    const nextSettings = { ...DEFAULT_SETTINGS, ...cleanSettings, rendererDebug: { ...DEFAULT_SETTINGS.rendererDebug, ...cleanRendererDebug } };
    if (desktopMode && stored.nativeDesktopOptionsDefaultsVersion !== 1) {
      nextSettings.nativeContextMenus = true;
      nextSettings.nativePromptWindows = true;
      nextSettings.nativeDialogs = true;
      nextSettings.nativeDesktopOptionsDefaultsVersion = 1;
      safeStorageSet('arc_editor_settings', JSON.stringify(nextSettings));
    }
    return nextSettings;
  });
  useEffect(() => {
    if (!desktopMode || settings.nativeContextMenus === false) return undefined;
    return installNativeContextMenuBridge();
  }, [desktopMode, settings.nativeContextMenus]);
  useEffect(() => {
    const stored = readStoredJson('arc_editor_settings', null);
    const storedRendererDebug = stored?.rendererDebug && typeof stored.rendererDebug === 'object' && !Array.isArray(stored.rendererDebug) ? stored.rendererDebug : {};
    if (!safeMode && stored && (Object.hasOwn(stored, 'canvasRenderer') || Object.hasOwn(storedRendererDebug, 'showSocketHitAreas'))) {
      safeStorageSet('arc_editor_settings', JSON.stringify(settings));
    }
  }, []);
  const uiScale = ['80', '90', '100', '110', '120', '130', '140'].includes(String(settings.uiScale)) ? String(settings.uiScale) : '100';
  const fontScale = ['80', '90', '100', '110', '120', '130', '140'].includes(String(settings.fontScale)) ? String(settings.fontScale) : '100';
  const searchShortcutBinding = Object.hasOwn(settings.shortcuts || {}, 'openSearch')
    ? settings.shortcuts.openSearch
    : DEFAULT_SHORTCUTS.openSearch;
  const searchPaletteTooltip = `Search${searchShortcutBinding ? ` · ${formatShortcut(searchShortcutBinding, shortcutPlatform)}` : ''}`;
  const libraryShortcutBinding = Object.hasOwn(settings.shortcuts || {}, 'toggleLibrary')
    ? settings.shortcuts.toggleLibrary
    : DEFAULT_SHORTCUTS.toggleLibrary;
  const libraryTooltip = `Library${libraryShortcutBinding ? ` · ${formatShortcut(libraryShortcutBinding, shortcutPlatform)}` : ''}`;
  const reduceMotion = settings.debugMode === true && typeof settings.rendererDebug?.reduceMotion === 'boolean'
    ? settings.rendererDebug.reduceMotion
    : settings.reduceMotion === true;
  useEffect(() => {
    document.documentElement.style.setProperty('--arc-font-scale', String(Number(fontScale) / 100));
  }, [fontScale]);
  const [clientEditorLocks, setClientEditorLocks] = useState(() => {
    if (safeMode) return {};
    try {
      const saved = JSON.parse(readAppStorage('arc_ui_locked_tabs', '{}'));
      return saved && typeof saved === 'object' && !Array.isArray(saved)
        ? Object.fromEntries(Object.entries(saved).filter(([, locked]) => locked === true))
        : {};
    } catch { return {}; }
  });
  const [isUserMgmtOpen, setIsUserMgmtOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState('canvas');
  const [settingsInitialSettingId, setSettingsInitialSettingId] = useState('');
  const [themeReviewCandidate, setThemeReviewCandidate] = useState(null);
  const [settingsAboutOnly, setSettingsAboutOnly] = useState(false);
  const [consoleOpenRequest, setConsoleOpenRequest] = useState(0);
  const [testsOpenRequest, setTestsOpenRequest] = useState(0);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isProjectsOpen, setIsProjectsOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  const [projectStarters, setProjectStarters] = useState([]);
  const [projectUsers, setProjectUsers] = useState({});
  const [projectLastSeen, setProjectLastSeen] = useState({});
  const [maxProjects, setMaxProjects] = useState(() => localDesktopWorkspace ? null : 10);
  const [projectLimitExpanded, setProjectLimitExpanded] = useState(false);
  useEffect(() => { if (localDesktopWorkspace) setMaxProjects(null); }, [localDesktopWorkspace]);
  const [projectSearch, setProjectSearch] = useState('');
  const projectQuery = projectSearch.trim().toLowerCase();
  const filteredProjects = projectQuery
    ? projects.filter((project) => String(project.name || '').toLowerCase().includes(projectQuery))
    : projects;
  const [needsProjectOnboarding, setNeedsProjectOnboarding] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState(() => desktopMode
    ? safeStorageGet('arc_active_project_id', window.__ARC_STUDIO_CONFIG__?.startupProjectId || '')
    : '');
  const [ignoredGraphWarnings, setIgnoredGraphWarnings] = useState(readIgnoredGraphWarnings);
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  if (desktopMode) window.__ARC_ACTIVE_PROJECT_ID__ = activeProjectId || window.__ARC_STUDIO_CONFIG__?.startupProjectId || '';
  useEffect(() => {
    if (desktopMode && activeProjectId) safeStorageSet('arc_active_project_id', activeProjectId);
  }, [activeProjectId, desktopMode, remoteWorkspaceUrl, workspaceMode]);
  const remoteProjectNotificationPresenceRef = useRef({ projectId: '', userIds: null });
  const startupProjectHandledRef = useRef(false);
  const projectVariablesSaveRef = useRef({ timer: null, revision: 0, projectId: '', pending: false });
  const projectVariablesSavePendingFor = (projectId) => {
    const save = projectVariablesSaveRef.current;
    return Boolean(save.pending && save.projectId && save.projectId === projectId);
  };
  const [savingProjectVariables, setSavingProjectVariables] = useState(false);
  const [projectVariables, setProjectVariables] = useState([]);
  const [disabledBuiltInVariables, setDisabledBuiltInVariables] = useState([]);
  const [newProjectName, setNewProjectName] = useState('');
  const [projectError, setProjectError] = useState('');
  const [projectBusy, setProjectBusy] = useState(false);
  const projectWorkspaceConnected = localDesktopWorkspace || collaborationSocketStatus === 'connected';
  const projectActionsDisabled = projectBusy || !projectWorkspaceConnected;
  const canManageProjects = Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write') || currentUser?.role === 'admin');
  const canManageTeam = Boolean((!desktopMode || workspaceMode === 'remote') && (currentUser?.isPrimaryAdmin === true || currentUser?.permissions?.includes('*')));
  const [exportInProgress, setExportInProgress] = useState(false);
  const [exportReview, setExportReview] = useState(null);
  const [exportReviewSections, setExportReviewSections] = useState({});
  const exportInFlightRef = useRef(false);
  useEffect(() => {
    if (desktopMode) return undefined;
    const handleBrowserContextMenu = (event) => {
      if (event.altKey) {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
    };
    document.addEventListener('contextmenu', handleBrowserContextMenu, true);
    return () => document.removeEventListener('contextmenu', handleBrowserContextMenu, true);
  }, [desktopMode]);
  const [projectMenu, setProjectMenu] = useState(null);
  const [projectRename, setProjectRename] = useState(null);
  const [projectRenameName, setProjectRenameName] = useState('');
  const [projectRenameError, setProjectRenameError] = useState('');
  const [projectDelete, setProjectDelete] = useState(null);
  const [projectDeleteName, setProjectDeleteName] = useState('');
  const [projectDeleteError, setProjectDeleteError] = useState('');
  const [projectDeletePromptError, setProjectDeletePromptError] = useState('');
  const [projectDeleteFieldShake, setProjectDeleteFieldShake] = useState(false);
  const projectDeleteInputRef = useRef(null);
  const projectDeleteFeedbackTimerRef = useRef(null);
  const projectDeleteShakeTimerRef = useRef(null);
  const [projectImportFile, setProjectImportFile] = useState(null);
  const [projectImportRenameRequired, setProjectImportRenameRequired] = useState(false);
  const [projectImportName, setProjectImportName] = useState('');
  const projectImportFileRef = useRef(null);
  const projectImportPathRef = useRef(null);
  const projectImportSessionRef = useRef('');
  const projectImportRequestRef = useRef(null);
  const projectImportNativeUploadRef = useRef('');
  const projectImportActiveRef = useRef(false);
  const projectImportCancelRequestedRef = useRef(false);
  const [projectImportProgress, setProjectImportProgress] = useState(null);
  const [openedProjectFiles, setOpenedProjectFiles] = useState([]);
  const [desktopFileImportBusy, setDesktopFileImportBusy] = useState(false);
  const desktopGraphImportHandlerRef = useRef(null);
  const desktopAssetImportHandlersRef = useRef({});
  const droppedAssetQueueRef = useRef([]);
  const openNextDroppedAssetRef = useRef(null);
  const activeAssetStudioContextRef = useRef(null);
  const [projectImportTrusted, setProjectImportTrusted] = useState(false);
  const [projectImportEncrypted, setProjectImportEncrypted] = useState(false);
  const [projectImportHasText, setProjectImportHasText] = useState(false);
  const [projectImportAnalysisStatus, setProjectImportAnalysisStatus] = useState('idle');
  const [projectImportPassword, setProjectImportPassword] = useState('');
  const [projectImportSharingWarning, setProjectImportSharingWarning] = useState(null);
  const [projectImportSharingApproved, setProjectImportSharingApproved] = useState(false);
  const [projectImportPlugins, setProjectImportPlugins] = useState([]);
  const [projectImportPluginsApproved, setProjectImportPluginsApproved] = useState(false);
  const [projectImportError, setProjectImportError] = useState('');
  const [projectImportCompatibility, setProjectImportCompatibility] = useState(null);
  const [projectImportOldVersionApproved, setProjectImportOldVersionApproved] = useState(false);
  const [projectExportDialog, setProjectExportDialog] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [promptDialog, setPromptDialog] = useState(null);

  const requestConfirmation = useCallback(async ({ title = 'Confirm action', subtitle, message, confirmText = 'Confirm', cancelText = 'Cancel', variant = 'danger', icon = AlertCircle }) => {
    if (desktopMode && settings.nativeDialogs !== false) {
      try {
        const body = [subtitle, message].filter(Boolean).join('\n\n');
        return await showNativeAsk(body || title, {
          title,
          kind: variant === 'danger' ? 'warning' : 'info',
          okLabel: confirmText,
          cancelLabel: cancelText
        });
      } catch (error) {
        console.warn('[ARC] Native confirmation dialog is unavailable. Using the in app dialog.', error);
      }
    }
    return new Promise((resolve) => {
      setConfirmDialog({
        title,
        subtitle,
        message,
        confirmText,
        cancelText,
        variant,
        icon,
        resolve: (value) => {
          setConfirmDialog(null);
          resolve(Boolean(value));
        }
      });
    });
  }, [desktopMode, settings.nativeDialogs]);

  const requestPrompt = useCallback(async ({ title = 'Enter value', subtitle, message, label, defaultValue = '', placeholder = '', confirmText = 'Save', cancelText = 'Cancel', icon = FileCode2, kind = 'text', expectedValue, maxLength, variant, required = false }) => {
    if (desktopMode && settings.nativePromptWindows !== false) {
      try {
        const result = await showDesktopPrompt({ kind, title, subtitle, message, label, defaultValue, placeholder, confirmText, cancelText, expectedValue, maxLength, variant, required });
        return typeof result === 'string' ? result : null;
      } catch (error) {
        console.warn('[ARC] Native prompt window is unavailable. Using the in app prompt.', error);
      }
    }
    return new Promise((resolve) => {
      setPromptDialog({
        title,
        subtitle,
        message,
        label,
        value: defaultValue,
        placeholder,
        confirmText,
        cancelText,
        icon,
        expectedValue,
        maxLength,
        variant,
        resolve: (value) => {
          setPromptDialog(null);
          resolve(value);
        }
      });
    });
  }, [desktopMode, settings.nativePromptWindows]);
  const [fileDropCanvasBounds, setFileDropCanvasBounds] = useState(null);
  const [projectTemplateDialog, setProjectTemplateDialog] = useState(false);
  const [newProjectTemplate, setNewProjectTemplate] = useState('ticket');
  const [projectNameManuallyEdited, setProjectNameManuallyEdited] = useState(false);
  const [isPluginStoreOpen, setIsPluginStoreOpen] = useState(false);
  const [installedPlugins, setInstalledPlugins] = useState([]);
  const installedPluginsRef = useRef([]);
  const [isBotSettingsOpen, setIsBotSettingsOpen] = useState(false);
  const [isBotSidebarOpen, setIsBotSidebarOpen] = useState(false);
  const [commandBrowserRequest, setCommandBrowserRequest] = useState(0);
  const [isVariablesOpen, setIsVariablesOpen] = useState(false);
  const [variableScope, setVariableScope] = useState('project');
  const [requestedVariableView, setRequestedVariableView] = useState('variables');
  const [requestedVariableFocus, setRequestedVariableFocus] = useState(null);
  const [paletteNodePosition, setPaletteNodePosition] = useState(null);
  const viewportCenterRef = useRef({ x: 0, y: 0 });
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isControlDockOpen, setIsControlDockOpen] = useState(false);
  const [librarySection, setLibrarySection] = useState('graphs');
  const [sidebarWidths, setSidebarWidths] = useState(readSidebarWidths);
  const canvasWorkspaceRef = useRef(null);
  useEffect(() => {
    const workspace = canvasWorkspaceRef.current?.parentElement;
    if (!workspace) return undefined;

    let gesture = null;
    let railGesture = null;
    const openRailSidebar = (sidebar) => {
      setProjectError('');
      setIsProjectsOpen(sidebar === 'projects');
      setIsLibraryOpen(sidebar === 'library');
      setIsVariablesOpen(sidebar === 'variables');
      setIsBotSidebarOpen(sidebar === 'bot');
      setIsPluginStoreOpen(sidebar === 'plugins');
    };
    const railSidebarFromTarget = (target) => target?.closest('.workspace-rail [data-sidebar]')?.dataset.sidebar || '';
    const resetGesture = (springBack = true) => {
      if (!gesture) return;
      window.clearTimeout(gesture.endTimer);
      window.clearTimeout(gesture.cleanupTimer);
      const { panel, workspace: gestureWorkspace } = gesture;
      gesture = null;
      gestureWorkspace?.style.removeProperty('--arc-sidebar-swipe-width');
      if (springBack && panel.isConnected) {
        panel.style.transition = 'translate 190ms cubic-bezier(.2,.8,.2,1)';
        panel.style.translate = '0px 0px';
        window.setTimeout(() => {
          if (!panel.isConnected) return;
          panel.style.removeProperty('translate');
          panel.style.removeProperty('transition');
          panel.style.removeProperty('will-change');
        }, 210);
      }
    };
    const settleGesture = () => {
      if (!gesture) return;
      const { panel, offset } = gesture;
      const panelWidth = panel.getBoundingClientRect().width;
      const closeButton = panel.querySelector('button[aria-label^="Close"]');
      const closeThreshold = Math.max(100, Math.min(170, panelWidth * 0.3));
      if (offset <= -closeThreshold && closeButton && !closeButton.disabled) {
        gesture.finishing = true;
        panel.style.transition = 'translate 170ms cubic-bezier(.2,.8,.2,1)';
        panel.style.translate = `${-panelWidth}px 0px`;
        gesture.cleanupTimer = window.setTimeout(() => {
          const currentCloseButton = panel.querySelector('button[aria-label^="Close"]');
          if (panel.isConnected && currentCloseButton && !currentCloseButton.disabled) {
            currentCloseButton.click();
            const gestureWorkspace = panel.closest('.canvas-workspace');
            requestAnimationFrame(() => requestAnimationFrame(() => gestureWorkspace?.style.removeProperty('--arc-sidebar-swipe-width')));
          }
          else resetGesture(true);
        }, 180);
      } else {
        resetGesture(true);
      }
    };
    const onWheel = (event) => {
      if (event.defaultPrevented || event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || event.shiftKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [data-no-sidebar-swipe], .modal-overlay')) return;
      const mostlyHorizontal = Math.abs(event.deltaX) >= Math.max(10, Math.abs(event.deltaY) * 1.6);
      const railSidebar = railSidebarFromTarget(target);
      if (railSidebar) {
        if (!mostlyHorizontal || event.deltaX >= 0) return;
        event.preventDefault();
        if (!railGesture || railGesture.sidebar !== railSidebar) railGesture = { sidebar: railSidebar, distance: 0, endTimer: 0, opened: false };
        railGesture.distance += -event.deltaX;
        window.clearTimeout(railGesture.endTimer);
        if (!railGesture.opened && railGesture.distance >= 105) {
          railGesture.opened = true;
          openRailSidebar(railSidebar);
        }
        railGesture.endTimer = window.setTimeout(() => { railGesture = null; }, 190);
        return;
      }
      const panel = target.closest('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar');
      if (!panel || !workspace.contains(panel)) return;
      if (gesture?.finishing) {
        event.preventDefault();
        return;
      }

      if (!mostlyHorizontal || event.deltaX <= 0) return;

      for (let element = target; element && element !== panel; element = element.parentElement) {
        if (element.scrollWidth > element.clientWidth + 2 && element.scrollLeft > 0) return;
      }

      if (!gesture) {
        gesture = { panel, offset: 0, endTimer: 0, cleanupTimer: 0 };
        panel.style.transition = 'none';
        panel.style.willChange = 'translate';
      } else if (gesture.panel !== panel) {
        resetGesture(true);
        return;
      }

      event.preventDefault();
      gesture.offset = Math.min(0, Math.max(-panel.getBoundingClientRect().width, gesture.offset - event.deltaX));
      panel.style.translate = `${gesture.offset}px 0px`;
      const closeThreshold = Math.max(100, Math.min(170, panel.getBoundingClientRect().width * 0.3));
      if (gesture.offset <= -closeThreshold) {
        gesture.workspace ||= panel.closest('.canvas-workspace');
        gesture.workspace?.style.setProperty('--arc-sidebar-swipe-width', '0px');
      } else {
        gesture.workspace?.style.removeProperty('--arc-sidebar-swipe-width');
      }
      window.clearTimeout(gesture.endTimer);
      gesture.endTimer = window.setTimeout(settleGesture, 170);
    };

    workspace.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      workspace.removeEventListener('wheel', onWheel);
      if (railGesture) window.clearTimeout(railGesture.endTimer);
      if (gesture) {
        window.clearTimeout(gesture.endTimer);
        window.clearTimeout(gesture.cleanupTimer);
        gesture.workspace?.style.removeProperty('--arc-sidebar-swipe-width');
        if (gesture.panel.isConnected) {
          gesture.panel.style.removeProperty('translate');
          gesture.panel.style.removeProperty('transition');
          gesture.panel.style.removeProperty('will-change');
        }
      }
    };
  }, [isLibraryOpen, isProjectsOpen, isVariablesOpen, isBotSidebarOpen, isPluginStoreOpen]);
  const [nameDialog, setNameDialog] = useState(null);
  const [nameDialogError, setNameDialogError] = useState('');
  const graphNameInputRef = useRef(null);
  const [nodeRenameDialog, setNodeRenameDialog] = useState(null);
  const [nodeRenameValue, setNodeRenameValue] = useState('');
  const [tagGroupDialog, setTagGroupDialog] = useState(null);
  const [tagGroupName, setTagGroupName] = useState('');
  const [tagGroupColor, setTagGroupColor] = useState(TAG_GROUP_COLORS[0].value);
  const [tagGroupNodeIds, setTagGroupNodeIds] = useState([]);
  const [tagGroupNoteIds, setTagGroupNoteIds] = useState([]);
  const [tagGroupSearch, setTagGroupSearch] = useState('');
  const [tagGroupError, setTagGroupError] = useState('');
  const [closeGraphDialog, setCloseGraphDialog] = useState(null);
  const [recoveryLoadedKey, setRecoveryLoadedKey] = useState('');
  const recoveryDraftsRef = useRef([]);
  const [gatewayIntentConfirm, setGatewayIntentConfirm] = useState([]);
  const [validationResult, setValidationResult] = useState(null);
  const [botStatus, setBotStatus] = useState('DISCONNECTED');
  const [projectHasBotToken, setProjectHasBotToken] = useState(false);
  const [botMetrics, setBotMetrics] = useState({ latencyMs: null, averageLatencyMs: null, jitterMs: null, rateLimitedUntil: 0, rateLimitScope: null });
  const [discordAuthWarning, setDiscordAuthWarning] = useState(null);
  const botStartPendingRef = useRef(false);
  const rateLimitAnnouncedUntilRef = useRef(0);
  const [gatewayStartedRequest, setGatewayStartedRequest] = useState(0);
  const [botProfile, setBotProfile] = useState(null);
  const [appEmojis, setAppEmojis] = useState([]);
  const [appEmojisLoading, setAppEmojisLoading] = useState(false);
  const [appEmojisCachedAt, setAppEmojisCachedAt] = useState(0);
  const emojiCacheStorageKey = `arc_bot_emojis:${workspaceMode}:${activeProjectId}:${botProfile?.application?.id || 'no-app'}`;
  const handleAppEmojisChange = useCallback((emojis) => {
    const list = Array.isArray(emojis) ? emojis : [];
    const cachedAt = Date.now();
    setAppEmojis(list);
    setAppEmojisCachedAt(cachedAt);
    writeAppStorage(emojiCacheStorageKey, JSON.stringify({ cachedAt, emojis: list }));
  }, [emojiCacheStorageKey]);
  const [tabs, setTabs] = useState([]);
  const projectTabSyncRef = useRef({ projectId: '', socketRevision: -1, graphIds: [] });
  const projectTabStartupPendingRef = useRef(!localDesktopWorkspace);
  const projectTabStartupBaselineRef = useRef(new Set());
  const projectTabSafeRestorePendingRef = useRef(!localDesktopWorkspace);
  const projectTabSafeRestoreProjectRef = useRef('');
  const remoteProjectTabGraphsRef = useRef(new Map());
  const unsharedProjectTabIdsRef = useRef(new Set());
  const initialGraphStatesRef = useRef(new Map());
  const [savedGraphs, setSavedGraphs] = useState([]);
  useEffect(() => {
    const openIds = new Set(tabs.map((tab) => tab.id));
    for (const id of initialGraphStatesRef.current.keys()) if (!openIds.has(id)) initialGraphStatesRef.current.delete(id);
    for (const tab of tabs) if (!initialGraphStatesRef.current.has(tab.id)) initialGraphStatesRef.current.set(tab.id, snapshotGraph(tab));
  }, [tabs]);
  const savedGraphsRef = useRef(savedGraphs);
  savedGraphsRef.current = savedGraphs;
  const [saveFeedback, setSaveFeedback] = useState(null);
  const [graphTemplates, setGraphTemplates] = useState([]);
  const [graphSnapshots, setGraphSnapshots] = useState([]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const liveGraphBaseRef = useRef(new Map());
  const reconnectGraphBaseRef = useRef(new Map());
  const liveGraphRevisionRef = useRef(new Map());
  const lastLiveGraphSentRef = useRef(new Map());
  const pendingLiveGraphRef = useRef(new Map());
  const liveGraphSendTimersRef = useRef(new Map());
  const rejectedLiveGraphToastRef = useRef(new Set());
  const liveGraphReadyRef = useRef(new Set());
  const graphPatchSupportRef = useRef(new Map());
  const autoSaveInFlightRef = useRef(new Set());
  const collaborationClientIdRef = useRef(globalThis.crypto?.randomUUID?.() || `arc-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const graphSaveClientIdRef = useRef(globalThis.crypto?.randomUUID?.() || `arc-save-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const collaborationActionTimerRef = useRef(null);
  const collaborationMotionSendIntervalRef = useRef(COLLABORATION_ACTION_BATCH_MS);
  const pendingCollaborationActionRef = useRef(new Map());
  const pendingNodeMoveLockRequestsRef = useRef(new Map());
  const latestRemoteCollaborationRevisionRef = useRef(new Map());
  const pendingRemoteCollaborationActionsRef = useRef(new Map());
  const remoteCollaborationActionTimerRef = useRef(null);
  const pendingCanvasArrowActionsRef = useRef(new Map());
  const localCanvasMotionRoomRef = useRef('');
  const collaborationPresenceRef = useRef({ projectId: '', graphId: '' });
  const errorPulseUntilRef = useRef(new Map());
  const autoSnapshotInFlightRef = useRef(false);
  useEffect(() => {
    if (!desktopMode) return undefined;
    const queue = window.__ARC_STUDIO_OPEN_FILES__;
    if (Array.isArray(queue) && queue.length) {
      setOpenedProjectFiles((current) => [...new Set([...current, ...queue.filter((path) => typeof path === 'string')])]);
      window.__ARC_STUDIO_OPEN_FILES__ = [];
    }
    const onFileOpened = (event) => {
      if (typeof event.detail === 'string') {
        const queuedIndex = window.__ARC_STUDIO_OPEN_FILES__?.indexOf(event.detail) ?? -1;
        if (queuedIndex >= 0) window.__ARC_STUDIO_OPEN_FILES__.splice(queuedIndex, 1);
        setOpenedProjectFiles((current) => current.includes(event.detail) || projectImportPathRef.current === event.detail ? current : [...current, event.detail]);
      }
    };
    window.addEventListener('arc:desktop-file-opened', onFileOpened);
    return () => window.removeEventListener('arc:desktop-file-opened', onFileOpened);
  }, [desktopMode]);
  useEffect(() => {
    if (!desktopMode || projectImportFile || desktopFileImportBusy || themeReviewCandidate || !openedProjectFiles.length) return;
    const [path, ...remaining] = openedProjectFiles;
    const normalizedPath = String(path).replace(/\\/g, '/');
    const name = normalizedPath.split('/').pop() || 'project.arcproject';
    const lowerName = name.toLowerCase();
    if (lowerName.endsWith('.asset.arc') && !activeProjectId) return;
    setOpenedProjectFiles(remaining);
    if (lowerName.endsWith('.asset.arc')) {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') {
        arcEvents.emit('toast:notify', { title: 'Open failed', message: 'ARC Studio could not read this asset file.', type: 'error' });
        return;
      }
      setDesktopFileImportBusy(true);
      invoke('read_arc_asset_file', { path })
        .then((contents) => {
          const bytes = new Uint8Array(contents);
          if (bytes.byteLength > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error('This asset exceeds the 140 MiB import limit.');
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          const payload = JSON.parse(text);
          const file = { name, size: bytes.byteLength, text: async () => text };
          if (payload?.format === 'arc-popup-modal') {
            desktopAssetImportHandlersRef.current.createModalAsset?.({ kind: 'popup-modal', mode: 'new' }, file);
          } else if (payload?.format === 'arc-message-asset') {
            if (payload.componentsV2Enabled === true) {
              desktopAssetImportHandlersRef.current.createComponentsV2Asset?.({ kind: 'components', mode: 'new', tab: 'components' }, file);
            } else {
              desktopAssetImportHandlersRef.current.createEmbedAsset?.({ kind: 'embed', mode: 'new', tab: 'embed' }, file);
            }
          } else {
            throw new Error('This is not a supported ARC asset file.');
          }
        })
        .catch((error) => arcEvents.emit('toast:notify', { title: 'Open failed', message: error.message || 'Could not read this asset file.', type: 'error' }))
        .finally(() => setDesktopFileImportBusy(false));
      return;
    }
    if (lowerName.endsWith('.theme.arc')) {
      if (safeMode) {
        arcEvents.emit('toast:notify', { title: 'Safe mode is on', message: 'Turn off safe mode before importing a theme.', type: 'warning' });
        return;
      }
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') {
        arcEvents.emit('toast:notify', { title: 'Open failed', message: 'ARC Studio could not read this theme file.', type: 'error' });
        return;
      }
      setDesktopFileImportBusy(true);
      invoke('read_arc_theme_file', { path })
        .then(async (contents) => {
          const bytes = new Uint8Array(contents);
          if (bytes.byteLength > MAX_THEME_FILE_BYTES) throw new Error('Theme file exceeds the 3 MiB limit.');
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          return readThemeFileForReview({ name, size: bytes.byteLength, text: async () => text });
        })
        .then(setThemeReviewCandidate)
        .catch((error) => arcEvents.emit('toast:notify', { title: 'Open failed', message: error.message || 'Could not read this theme file.', type: 'error' }))
        .finally(() => setDesktopFileImportBusy(false));
      return;
    }
    if (lowerName.endsWith('.arcgraph')) {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') {
        arcEvents.emit('toast:notify', { title: 'Open failed', message: 'ARC Studio could not read this graph file.', type: 'error' });
        return;
      }
      setDesktopFileImportBusy(true);
      invoke('read_arc_graph_file', { path })
        .then((contents) => desktopGraphImportHandlerRef.current?.({ name, arrayBuffer: async () => new Uint8Array(contents).buffer }))
        .catch((error) => arcEvents.emit('toast:notify', { title: 'Open failed', message: error.message || 'Could not read this graph file.', type: 'error' }))
        .finally(() => setDesktopFileImportBusy(false));
      return;
    }
    if (!lowerName.endsWith('.arcproject')) {
      arcEvents.emit('toast:notify', { title: 'Unsupported file', message: 'Choose an .arcgraph file or .arcproject file.', type: 'error' });
      return;
    }
    projectImportPathRef.current = path;
    setProjectImportSharingWarning(null);
    setProjectImportSharingApproved(false);
    setProjectImportFile({ name, path });
    setProjectImportTrusted(false);
    setProjectImportError('');
    setProjectImportCompatibility(null);
    setProjectImportOldVersionApproved(false);
  }, [activeProjectId, desktopFileImportBusy, desktopMode, openedProjectFiles, projectImportFile, safeMode, themeReviewCandidate]);
  useEffect(() => {
    const getCanvasDropBounds = (event) => {
      const eventTarget = event.target instanceof Element ? event.target : null;
      if (eventTarget?.closest('[data-arc-media-drop-target]')) return null;
      const pointTarget = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
        ? document.elementFromPoint(event.clientX, event.clientY)
        : null;
      if (pointTarget?.closest('[data-arc-media-drop-target]')) return null;
      const canvas = pointTarget
        ? pointTarget.closest('.node-canvas')
        : eventTarget?.closest('.node-canvas');
      if (!canvas) return null;
      const workspace = canvas.closest('.canvas-workspace');
      if (!workspace) return null;
      const canvasRect = canvas.getBoundingClientRect();
      const workspaceRect = workspace.getBoundingClientRect();
      let { left, top, right, bottom } = canvasRect;

      const sidebar = workspace.querySelector('.project-sidebar, .graph-library-panel, .plugin-store-sidebar, .bot-settings-sidebar, .graph-variables-sidebar, .studio-lazy-skeleton-sidebar');
      if (sidebar && getComputedStyle(sidebar).display !== 'none') {
        const sidebarRect = sidebar.getBoundingClientRect();
        if (sidebarRect.left <= left + 1 && sidebarRect.right > left && sidebarRect.top <= top && sidebarRect.bottom > top) {
          left = Math.max(left, sidebarRect.right);
        }
      }

      const dock = document.querySelector('.control-dock');
      if (dock && getComputedStyle(dock).display !== 'none') {
        const dockRect = dock.getBoundingClientRect();
        if (dockRect.left < right && dockRect.right > left) bottom = Math.min(bottom, dockRect.top);
      }

      const width = right - left;
      const height = bottom - top;
      if (width <= 0 || height <= 0) return null;

      const appRoot = workspace.closest('.app-root');
      const appRootRect = appRoot?.getBoundingClientRect();
      const scaleX = appRootRect?.width > 0 && appRoot.offsetWidth > 0 ? appRootRect.width / appRoot.offsetWidth : 1;
      const scaleY = appRootRect?.height > 0 && appRoot.offsetHeight > 0 ? appRootRect.height / appRoot.offsetHeight : 1;
      return {
        left: (left - workspaceRect.left) / scaleX,
        top: (top - workspaceRect.top) / scaleY,
        width: width / scaleX,
        height: height / scaleY
      };
    };

    const isExternalFileDrag = (event) => {
      if (window.__arcNodeDragPayload || window.__arcGraphDragPayload || window.__arcEmbedDragPayload || window.__arcComponentsV2DragPayload) {
        return false;
      }
      const transfer = event.dataTransfer;
      return Boolean(
        Array.from(transfer?.types || []).some((type) => type === 'Files' || type === 'application/x-moz-file')
        || Array.from(transfer?.items || []).some((item) => item.kind === 'file')
        || transfer?.files?.length
      );
    };

    const handleDragEnter = (event) => {
      if (!isExternalFileDrag(event)) {
        setFileDropCanvasBounds(null);
        return;
      }
      event.preventDefault();
      const bounds = getCanvasDropBounds(event);
      if (!bounds) {
        setFileDropCanvasBounds(null);
        return;
      }
      setFileDropCanvasBounds(bounds);
    };

    const handleDragOver = (event) => {
      if (!isExternalFileDrag(event)) {
        setFileDropCanvasBounds(null);
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      const bounds = getCanvasDropBounds(event);
      if (!bounds) {
        setFileDropCanvasBounds(null);
        return;
      }
      setFileDropCanvasBounds(bounds);
    };

    const handleDragLeave = (event) => {
      if (!isExternalFileDrag(event) || getCanvasDropBounds(event)) return;
      setFileDropCanvasBounds(null);
    };

    const handleDrop = async (event) => {
      if (!isExternalFileDrag(event)) {
        setFileDropCanvasBounds(null);
        return;
      }
      event.preventDefault();
      const files = Array.from(event.dataTransfer?.files || []);
      const themeFiles = files.filter((file) => String(file.name || '').toLowerCase().endsWith('.theme.arc'));
      if (themeFiles.length) {
        event.preventDefault();
        event.stopPropagation();
        setFileDropCanvasBounds(null);
        if (safeMode) {
          arcEvents.emit('toast:notify', { title: 'Safe mode is on', message: 'Turn off safe mode before importing a theme.', type: 'warning' });
          return;
        }
        if (files.length !== 1) {
          arcEvents.emit('toast:notify', { title: 'Choose one theme', message: 'Review one .theme.arc file at a time.', type: 'warning' });
          return;
        }
        try { setThemeReviewCandidate(await readThemeFileForReview(themeFiles[0])); }
        catch (error) { arcEvents.emit('toast:notify', { title: 'Theme file rejected', message: error.message || 'This theme file is invalid.', type: 'error' }); }
        return;
      }
      if (!getCanvasDropBounds(event)) {
        setFileDropCanvasBounds(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setFileDropCanvasBounds(null);

      if (!files.length) return;

      const assetFiles = files.filter((file) => String(file.name || '').toLowerCase().endsWith('.asset.arc'));
      if (assetFiles.length) {
        if (files.length !== assetFiles.length) {
          arcEvents.emit('toast:notify', { title: 'Drop ARC assets separately', message: 'Drop .asset.arc files without other file types.', type: 'warning' });
          return;
        }
        if (assetFiles.length > 10) {
          arcEvents.emit('toast:notify', { title: 'Asset limit reached', message: 'Drop up to 10 .asset.arc files at a time.', type: 'warning' });
          return;
        }
        try {
          const imports = [];
          for (const file of assetFiles) {
            if (file.size > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error(`${file.name || 'An asset'} exceeds the 140 MiB import limit.`);
            const payload = JSON.parse(await file.text());
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)
              || (payload.attachments !== undefined && !Array.isArray(payload.attachments))
              || (payload.attachments?.length || 0) > 10) {
              throw new Error(`${file.name || 'This asset'} has an invalid attachment list.`);
            }
            if (payload.format === 'arc-popup-modal' && payload.version === 1 && payload.modal && typeof payload.modal === 'object' && !Array.isArray(payload.modal)) {
              imports.push({ file, kind: 'popup-modal', reuseEmptyStudio: imports.length === 0 });
            } else if (payload.format === 'arc-message-asset' && payload.version === 1) {
              imports.push({ file, kind: payload.componentsV2Enabled === true ? 'components-v2' : 'embed', reuseEmptyStudio: imports.length === 0 });
            } else {
              throw new Error(`${file.name || 'This file'} is not a supported ARC asset.`);
            }
          }
          droppedAssetQueueRef.current.push(...imports);
          openNextDroppedAssetRef.current?.();
        } catch (error) {
          arcEvents.emit('toast:notify', { title: 'Asset import failed', message: error.message || 'Could not read this asset file.', type: 'error' });
        }
        return;
      }

      for (const file of files) {
        const name = file.name || '';
        const lowerName = name.toLowerCase();

        if (lowerName.endsWith('.arcproject')) {
          projectImportPathRef.current = null;
          setProjectImportTrusted(false);
          setProjectImportError('');
          setProjectImportSharingWarning(null);
          setProjectImportSharingApproved(false);
          setProjectImportCompatibility(null);
          setProjectImportOldVersionApproved(false);
          setProjectImportFile(file);
        } else if (lowerName.endsWith('.arcgraph')) {
          await desktopGraphImportHandlerRef.current?.(file);
        } else if (lowerName.endsWith('.json')) {
          try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            if (parsed?.format === 'arc-project' || parsed?.format === 'arc-project-encrypted' || (parsed?.graphs && parsed?.settings)) {
              projectImportPathRef.current = null;
              setProjectImportTrusted(false);
              setProjectImportError('');
              setProjectImportSharingWarning(null);
              setProjectImportSharingApproved(false);
              setProjectImportCompatibility(null);
              setProjectImportOldVersionApproved(false);
              setProjectImportFile(file);
            } else if (parsed?.format === 'arc-graph' || Array.isArray(parsed?.nodes) || Array.isArray(parsed?.graph?.nodes)) {
              await desktopGraphImportHandlerRef.current?.({ name: file.name, text: async () => text });
            } else {
              arcEvents.emit('toast:notify', {
                title: 'Unsupported JSON file',
                message: `“${name}” is not an ARC Studio project or graph.`,
                type: 'warning'
              });
            }
          } catch (err) {
            arcEvents.emit('toast:notify', {
              title: 'Could not parse file',
              message: err.message || `Could not read ${name}.`,
              type: 'error'
            });
          }
        } else {
          arcEvents.emit('toast:notify', {
            title: 'Unsupported file type',
            message: `“${name}” is not an .arcproject or .arcgraph file.`,
            type: 'warning'
          });
        }
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [safeMode]);
  useEffect(() => {
    const previousFile = projectImportFileRef.current;
    if (previousFile && previousFile !== projectImportFile && projectImportSessionRef.current) {
      const previousSessionId = projectImportSessionRef.current;
      projectImportSessionRef.current = '';
      projectImportCancelRequestedRef.current = true;
      projectImportRequestRef.current?.abort();
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (projectImportNativeUploadRef.current && typeof invoke === 'function') invoke('cancel_project_import_upload', { uploadId: projectImportNativeUploadRef.current }).catch(() => {});
      if (authToken) fetch(apiUrl(`/api/projects/import/${encodeURIComponent(previousSessionId)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } }).catch(() => {});
    }
    projectImportFileRef.current = projectImportFile;
  }, [authToken, projectImportFile]);
  useEffect(() => {
    setProjectImportEncrypted(false);
    setProjectImportHasText(false);
    setProjectImportPassword('');
    setProjectImportSharingWarning(null);
    setProjectImportSharingApproved(false);
    setProjectImportPlugins([]);
    setProjectImportPluginsApproved(false);
    setProjectImportError('');
    setProjectImportRenameRequired(false);
    setProjectImportName('');
    setProjectImportProgress(null);
    if (!projectImportFile) {
      setProjectImportAnalysisStatus('idle');
      return;
    }
    setProjectImportAnalysisStatus('ready');
  }, [projectImportFile]);
  useEffect(() => {
    if (!projectImportFile || projectImportAnalysisStatus !== 'ready' || projectImportEncrypted || !projectImportHasText || !externalCollaborativeWorkspace) {
      setProjectImportSharingWarning(null);
      setProjectImportSharingApproved(false);
      return;
    }
    setProjectImportSharingWarning({ workspaceName: externalWorkspaceName });
    setProjectImportSharingApproved(false);
  }, [externalCollaborativeWorkspace, externalWorkspaceName, projectImportAnalysisStatus, projectImportEncrypted, projectImportFile, projectImportHasText]);
  useEffect(() => {
    let active = true;
    let probeInFlight = false;
    let confirmedOffline = false;
    let probeGeneration = 0;
    const updateNetworkState = async () => {
      if (navigator.onLine !== false) {
        probeGeneration += 1;
        confirmedOffline = false;
        setNetworkOnline(true);
        return;
      }
      setNetworkOnline(false);
      if (localDesktopWorkspace || probeInFlight || confirmedOffline) return;
      probeInFlight = true;
      const generation = ++probeGeneration;
      const reachable = await probeInternetConnectivity();
      probeInFlight = false;
      if (!active) return;
      if (generation !== probeGeneration) {
        if (navigator.onLine === false) void updateNetworkState();
        return;
      }
      if (reachable) {
        setNetworkOnline(true);
        return;
      }
      confirmedOffline = true;
      setNetworkOnline(false);
      {
        const socket = wsRef.current;
        if (socket && [WebSocket.CONNECTING, WebSocket.OPEN].includes(socket.readyState)) socket.close(4000, 'Network unavailable');
      }
      arcEvents.emit('toast:notify', {
        id: 'arc-offline-signout',
        title: 'Signed out',
        message: 'ARC Studio could not reach the internet. Sign in again when your connection is restored.',
        type: 'warning',
        duration: 6000
      });
      forceSignOutRef.current?.();
    };
    window.addEventListener('online', updateNetworkState);
    window.addEventListener('offline', updateNetworkState);
    void updateNetworkState();
    return () => {
      active = false;
      probeGeneration += 1;
      window.removeEventListener('online', updateNetworkState);
      window.removeEventListener('offline', updateNetworkState);
    };
  }, [localDesktopWorkspace]);

  useEffect(() => {
    if (settings.autoUpdateChecks === false) { setServerUpdate(null); return undefined; }
    if (desktopMode && workspaceMode === 'local') { setServerUpdate(null); return undefined; }
    if (!networkOnline || !studioServerVersion) return undefined;
    let active = true;
    const checkForServerUpdate = async () => {
      try {
        const endpoint = currentUpdateChannel === 'nightly'
          ? 'https://api.github.com/repos/relentiousdragon/arc-studio/releases?per_page=100'
          : 'https://api.github.com/repos/relentiousdragon/arc-studio/releases/latest';
        const response = await fetch(endpoint, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        const releases = Array.isArray(data) ? data : [data];
        const release = releases.filter((item) => !item.draft && (currentUpdateChannel === 'nightly' ? item.prerelease === true : item.prerelease !== true) && compareArcVersions(item.tag_name, studioServerVersion) === 1)
          .sort((left, right) => compareArcVersions(right.tag_name, left.tag_name) || 0)[0];
        if (!active) return;
        if (!release) { setServerUpdate(null); return; }
        const version = String(release.tag_name || '').replace(/^v/i, '');
        setServerUpdate({
          version,
          url: release.html_url || `https://github.com/relentiousdragon/arc-studio/releases/tag/v${encodeURIComponent(version)}`,
          title: release.name || `ARC Studio Server ${version}`,
          kind: classifyArcUpdate(version, studioServerVersion)
        });
      } catch {}
    };
    checkForServerUpdate();
    const interval = window.setInterval(checkForServerUpdate, 6 * 60 * 60 * 1000);
    return () => { active = false; window.clearInterval(interval); };
  }, [currentUpdateChannel, desktopMode, networkOnline, settings.autoUpdateChecks, studioServerVersion, workspaceMode]);

  useEffect(() => {
    if (!desktopMode) return;
    window.__TAURI_INTERNALS__?.invoke?.('mark_update_healthy').catch((error) => console.warn('Could not confirm ARC Studio started after its update:', error));
  }, [desktopMode]);

  useEffect(() => {
    const disableNotifications = () => {
      setSettings((current) => {
        if (!current.desktopNotifications) return current;
        const next = { ...current, desktopNotifications: false };
        safeStorageSet('arc_editor_settings', JSON.stringify(next));
        return next;
      });
    };
    window.addEventListener('arc:desktop-notifications-denied', disableNotifications);
    return () => window.removeEventListener('arc:desktop-notifications-denied', disableNotifications);
  }, []);

  useEffect(() => {
    if (!desktopMode || !settings.desktopNotifications) return undefined;
    let active = true;
    let attempted = false;
    const requestPermission = async () => {
      if (!active || attempted) return;
      const granted = await requestDesktopNotificationPermission();
      if (granted === null) return;
      attempted = true;
      if (granted !== 'granted') {
        setSettings((current) => {
          if (!current.desktopNotifications) return current;
          const next = { ...current, desktopNotifications: false };
          safeStorageSet('arc_editor_settings', JSON.stringify(next));
          return next;
        });
        arcEvents.emit('toast:notify', {
          title: 'Notifications unavailable',
          message: 'Allow ARC Studio notifications in your system settings, then turn them on again in Editor Settings.',
          type: 'warning'
        });
      }
    };
    void requestPermission();
    window.addEventListener('focus', requestPermission);
    document.addEventListener('visibilitychange', requestPermission);
    return () => {
      active = false;
      window.removeEventListener('focus', requestPermission);
      document.removeEventListener('visibilitychange', requestPermission);
    };
  }, [desktopMode, settings.desktopNotifications]);

  useEffect(() => {
    if (!desktopMode || workspaceMode !== 'local' || !settings.desktopNotifications) return;
    if (!window.__ARC_STUDIO_CONFIG__?.startupError) return;
    void notifyDesktopInBackground({
      enabled: settings.desktopNotifications,
      title: 'ARC Studio server failed to start',
      body: 'Open ARC Studio to review the local workspace startup error.'
    });
  }, [desktopMode, settings.desktopNotifications, workspaceMode]);

  useEffect(() => {
    const collaboration = projectCollaboration;
    const previous = remoteProjectNotificationPresenceRef.current;
    if (!desktopMode || workspaceMode !== 'remote' || !authToken || !activeProjectId) {
      remoteProjectNotificationPresenceRef.current = { projectId: '', userIds: null };
      return;
    }
    if (collaboration.projectId !== activeProjectId) {
      if (previous.projectId !== activeProjectId) remoteProjectNotificationPresenceRef.current = { projectId: activeProjectId, userIds: null };
      return;
    }

    const users = Array.isArray(collaboration.users) ? collaboration.users : [];
    const userIds = new Set(users.map((user) => String(user?.userId || '')).filter(Boolean));
    if (previous.projectId !== activeProjectId || !previous.userIds) {
      remoteProjectNotificationPresenceRef.current = { projectId: activeProjectId, userIds };
      return;
    }

    const newUsers = users.filter((user) => user?.userId && String(user.userId) !== String(currentUser?.id || '')
      && !previous.userIds.has(String(user.userId)));
    remoteProjectNotificationPresenceRef.current = { projectId: activeProjectId, userIds };
    if (!settings.desktopNotifications || !newUsers.length) return;

    const message = newUsers.length === 1
      ? 'Another workspace user opened the project you are in.'
      : `${newUsers.length} workspace users opened the project you are in.`;
    void notifyDesktopInBackground({
      enabled: settings.desktopNotifications,
      title: 'Project activity',
      body: message
    });
  }, [activeProjectId, authToken, currentUser?.id, desktopMode, projectCollaboration, settings.desktopNotifications, workspaceMode]);

  useEffect(() => {
    if (!desktopMode) {
      setAppUpdate(null);
      return undefined;
    }
    let active = true;
    let checkInFlight = null;
    const checkForDesktopUpdate = (manual = false) => {
      if (checkInFlight) {
        if (manual) setDesktopUpdateChecking(true);
        return manual
          ? checkInFlight.finally(() => { if (active) setDesktopUpdateChecking(false); })
          : checkInFlight;
      }
      if (manual) setDesktopUpdateChecking(true);
      const check = async () => {
        try {
          const invoke = window.__TAURI_INTERNALS__?.invoke;
          if (typeof invoke !== 'function') return;
          if (!active) return;
          const staged = await invoke('get_staged_update_status', { channel: desktopReleaseChannel });
          if (!active) return;
          if (!startupStagedUpdateCheckedRef.current) {
            startupStagedUpdateCheckedRef.current = true;
            autoInstallStagedUpdateOnLaunchRef.current = desktopReleaseChannel === 'stable' && Boolean(staged?.staged);
          }
          if (staged?.staged) {
            setAppUpdate(null);
            setDownloadedUpdateReady({ version: staged.version });
            return;
          }
          setDownloadedUpdateReady(null);
          if (!manual && (settings.autoUpdateChecks === false || !networkOnline)) {
            setAppUpdate(null);
            return;
          }
          const metadata = await invoke('check_channel_update', { channel: desktopReleaseChannel });
          const { Update } = await import('@tauri-apps/plugin-updater');
          const update = metadata ? new Update(metadata) : null;
          if (!active) { await update?.close(); return; }
          const previous = updateRef.current;
          updateRef.current = update;
          if (previous && previous !== update) await previous.close().catch(() => {});
          if (!update) { setAppUpdate(null); return; }
          const version = String(update.version || '').replace(/^v/i, '');
          setAppUpdate({
            native: true,
            version,
            title: `ARC Studio ${version}`,
            notes: String(update.body || '').slice(0, 6000),
            kind: classifyArcUpdate(version, update.currentVersion || studioVersion),
            url: `https://github.com/relentiousdragon/arc-studio/releases/tag/v${encodeURIComponent(version)}`
          });
        } catch (error) {
          if (active) {
            console.warn('ARC Studio update check failed:', error);
            if (manual) {
              const message = error?.message || 'ARC Studio could not check for updates.';
              arcEvents.emit('toast:notify', { title: 'Update check failed', message, type: 'error' });
              return { error: message };
            }
          }
        }
      };
      checkInFlight = check().finally(() => {
        checkInFlight = null;
        if (manual && active) setDesktopUpdateChecking(false);
      });
      return checkInFlight;
    };
    desktopUpdateCheckRef.current = () => checkForDesktopUpdate(true);
    checkForDesktopUpdate();
    const interval = window.setInterval(checkForDesktopUpdate, 6 * 60 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
      desktopUpdateCheckRef.current = null;
      setDesktopUpdateChecking(false);
      const update = updateRef.current;
      updateRef.current = null;
      update?.close().catch(() => {});
    };
  }, [desktopMode, networkOnline, settings.autoUpdateChecks, studioVersion, desktopReleaseChannel]);

  const handleManualDesktopUpdateCheck = useCallback(() => {
    if (!desktopMode || workspaceMode !== 'local' || !networkOnline) return Promise.resolve();
    const now = Date.now();
    if (now < desktopUpdateCooldownUntilRef.current) return Promise.resolve({ cooldownUntil: desktopUpdateCooldownUntilRef.current });
    const check = desktopUpdateCheckRef.current;
    if (typeof check !== 'function') return Promise.resolve();
    const cooldownUntil = now + 5000;
    desktopUpdateCooldownUntilRef.current = cooldownUntil;
    setDesktopUpdateCooldownUntil(cooldownUntil);
    return Promise.resolve(check()).then((result) => ({ ...(result && typeof result === 'object' ? result : {}), cooldownUntil }));
  }, [desktopMode, networkOnline, workspaceMode]);

  useEffect(() => {
    const detected = appUpdate?.version
      ? { version: appUpdate.version, title: appUpdate.title, url: appUpdate.url, notes: appUpdate.notes, kind: 'install' }
      : null;
    if (!desktopMode || !detected) return undefined;
    if (desktopReleaseChannel === 'stable') {
      setUpdateNotice(null);
      return undefined;
    }

    const noticeKey = `arc_seen_update_notice_${desktopReleaseChannel}_${detected.version}`;
    try {
      if (localStorage.getItem(noticeKey)) return undefined;
      localStorage.setItem(noticeKey, '1');
      const seenKey = 'arc_seen_release_notes_versions';
      const stored = JSON.parse(localStorage.getItem(seenKey) || '[]');
      const seenVersions = Array.isArray(stored) ? stored.filter((version) => typeof version === 'string') : [];
      if (!seenVersions.includes(detected.version)) seenVersions.push(detected.version);
      if (studioVersion && !seenVersions.includes(studioVersion)) seenVersions.push(studioVersion);
      localStorage.setItem(seenKey, JSON.stringify(seenVersions.slice(-100)));
    } catch {}

    setReleaseNotesNotice(null);
    setUpdateNotice({ ...detected, notes: detected.notes || 'Loading release notes…' });
    if (detected.notes) return undefined;

    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    fetch(apiUrl(`/api/release-notes/${encodeURIComponent(detected.version)}`), { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`Release notes request failed (${response.status}).`)))
      .then((release) => {
        if (active) setUpdateNotice((current) => current?.version === detected.version ? { ...current, title: release.title || current.title, notes: String(release.notes || '').trim() || 'This update does not include release notes.', url: release.url || current.url } : current);
      })
      .catch(() => {
        if (active) setUpdateNotice((current) => current?.version === detected.version ? { ...current, notes: 'Release notes could not be loaded. You can read them on the ARC Studio release page.' } : current);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [appUpdate?.notes, appUpdate?.title, appUpdate?.url, appUpdate?.version, desktopMode, desktopReleaseChannel]);

  useEffect(() => {
    if (!settings.uiSounds) return undefined;
    const playControl = (target) => {
      const control = target.closest?.('button, [role="button"], [role="tab"], [role="option"], [role="checkbox"], [role="switch"], input[type="checkbox"], input[type="radio"], a[href]');
      if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true' || control.dataset.sound === 'off') return;
      unlockUiSounds();
      playUiSound('click');
    };
    const onPointerDown = (event) => playControl(event.target);
    const onKeyDown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') playControl(event.target);
    };
    const stopToastSound = arcEvents.on('toast:notify', (toast) => playUiSound(toast?.type || 'info'));
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      stopToastSound();
    };
  }, [settings.uiSounds]);
  useEffect(() => {
    if (botStatus === 'ONLINE' && botStartPendingRef.current) {
      botStartPendingRef.current = false;
      setGatewayStartedRequest((request) => request + 1);
      arcEvents.emit('toast:notify', { title: 'Bot started', message: 'The gateway is connected and ready.', type: 'success' });
    }
    if (botStatus === 'ERROR') botStartPendingRef.current = false;
  }, [botStatus]);
  useEffect(() => {
    if (!saveFeedback) return undefined;
    const timeout = window.setTimeout(() => setSaveFeedback(null), 1500);
    return () => window.clearTimeout(timeout);
  }, [saveFeedback]);
  const [nodePrefabs, setNodePrefabs] = useState(() => {
    try { const saved = readAppStorage('arc_node_prefabs'); const parsed = saved ? JSON.parse(saved) : []; return Array.isArray(parsed) ? parsed : []; }
    catch { return []; }
  });
  const [embedAssets, setEmbedAssets] = useState([]);
  const [regressionTests, setRegressionTests] = useState(() => {
    return readProjectRegressionTests(activeProjectId);
  });
  useEffect(() => { setRegressionTests(readProjectRegressionTests(activeProjectId)); }, [activeProjectId]);
  const [mediaAssets, setMediaAssets] = useState([]);
  const mediaTextLoadRef = useRef(null);
  const mediaUploadLimiterRef = useRef({ active: 0, queue: [] });
  const [embedStudio, setEmbedStudioState] = useState(null);
  const embedStudioRef = useRef(null);
  const embedStudioHistoryRef = useRef(new Map());
  const snapshotEmbedStudio = (studio) => structuredClone({
    name: studio?.name || '',
    content: studio?.content || '',
    blocks: studio?.blocks || [],
    components: studio?.components || [],
    componentsV2Layout: studio?.componentsV2Layout || [],
    componentsV2Enabled: Boolean(studio?.componentsV2Enabled),
    attachments: studio?.attachments || []
  });
  const recordEmbedStudioHistory = (studio) => {
    if (!studio?.collabId) return;
    let history = embedStudioHistoryRef.current.get(studio.collabId);
    if (!history) {
      history = { past: [], future: [], lastAt: 0 };
      embedStudioHistoryRef.current.set(studio.collabId, history);
    }
    const now = Date.now();
    if (now - history.lastAt > 500) {
      history.past.push(snapshotEmbedStudio(studio));
      if (history.past.length > 100) history.past.shift();
    }
    history.future = [];
    history.lastAt = now;
    setHistoryRevision((revision) => revision + 1);
  };
  const setEmbedStudio = useCallback((update) => {
    const current = embedStudioRef.current;
    const next = typeof update === 'function' ? update(current) : update;
    if (next?.collabId && next.collabId !== current?.collabId) {
      embedStudioHistoryRef.current.set(next.collabId, { past: [], future: [], lastAt: 0 });
    }
    embedStudioRef.current = next;
    setEmbedStudioState(next);
  }, []);
  const saveEmbedShortcutRef = useRef(null);
  const collaborativeEmbedBaseRef = useRef(new Map());
  const [discordTextStudio, setDiscordTextStudio] = useState(null);
  const textCollaborationRef = useRef(new Map());
  const [permissionStudio, setPermissionStudio] = useState(null);
  const [slashCommandStudio, setSlashCommandStudioState] = useState(null);
  const slashCommandStudioRef = useRef(null);
  const slashCommandStudioHistoryRef = useRef(new Map());
  const recordSlashCommandStudioHistory = (studio, force = false) => {
    if (!studio?.collabId) return;
    let history = slashCommandStudioHistoryRef.current.get(studio.collabId);
    if (!history) {
      history = { past: [], future: [], lastAt: 0 };
      slashCommandStudioHistoryRef.current.set(studio.collabId, history);
    }
    const now = Date.now();
    if (force || now - history.lastAt > 500) {
      history.past.push(structuredClone(Array.isArray(studio.options) ? studio.options : []));
      if (history.past.length > 100) history.past.shift();
    }
    history.future = [];
    history.lastAt = now;
    setHistoryRevision((revision) => revision + 1);
  };
  const setSlashCommandStudio = useCallback((update) => {
    const current = slashCommandStudioRef.current;
    const next = typeof update === 'function' ? update(current) : update;
    if (next?.collabId && next.collabId !== current?.collabId) {
      slashCommandStudioHistoryRef.current.set(next.collabId, { past: [], future: [], lastAt: 0 });
    }
    slashCommandStudioRef.current = next;
    setSlashCommandStudioState(next);
  }, []);
  const [modalStudio, setModalStudio] = useState(null);
  const modalStudioBaseRef = useRef(new Map());
  const [studioWorkspaceTab, setStudioWorkspaceTab] = useState(null);
  const [studioWorkspaceTabs, setStudioWorkspaceTabs] = useState([]);
  const [activeStudioTabId, setActiveStudioTabId] = useState(null);
  const studioDraftsRef = useRef(new Map());
  const studioViewStatesRef = useRef(new Map());
  const pendingStudioOpenRef = useRef(null);
  const pendingStudioCloseKindRef = useRef('');
  const studioFocusReturnRef = useRef(null);
  const studioCanvasReturnRef = useRef(null);
  const studioWasOpenRef = useRef(false);
  const slashCommandBaseRef = useRef(new Map());
  const [graphUploadProgress, setGraphUploadProgress] = useState(null);
  const [savingGraphIds, setSavingGraphIds] = useState([]);
  const [isAutoSavingActiveGraph, setIsAutoSavingActiveGraph] = useState(false);
  const autoSavingDismissTimerRef = useRef(null);
  const [nodePrefabDialog, setNodePrefabDialog] = useState(null);
  const [nodePrefabError, setNodePrefabError] = useState('');
  const [defaultGraphId, setDefaultGraphId] = useState('tab_slash_help');
  const [activeTabId, setActiveTabId] = useState(null);
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const flushRemoteCollaborationActions = useCallback(() => {
    remoteCollaborationActionTimerRef.current = null;
    const updates = [...pendingRemoteCollaborationActionsRef.current.values()];
    pendingRemoteCollaborationActionsRef.current.clear();
    if (!updates.length) return;
    setRemoteCollaborationActions((current) => mergeRemoteCollaborationActions(
      current,
      updates,
      activeProjectIdRef.current,
      activeTabIdRef.current
    ));
  }, []);
  const queueRemoteCollaborationAction = useCallback((action) => {
    const key = `${action.projectId}:${action.graphId}:${action.userId}`;
    pendingRemoteCollaborationActionsRef.current.set(key, action);
    if (remoteCollaborationActionTimerRef.current === null) {
      remoteCollaborationActionTimerRef.current = window.requestAnimationFrame(flushRemoteCollaborationActions);
    }
  }, [flushRemoteCollaborationActions]);
  const clearRemoteCollaborationActionBatch = useCallback(() => {
    window.cancelAnimationFrame(remoteCollaborationActionTimerRef.current);
    remoteCollaborationActionTimerRef.current = null;
    pendingRemoteCollaborationActionsRef.current.clear();
  }, []);
  const maxWarmTabs = useMemo(() => {
    if (desktopMode) return 10;
    if (typeof navigator !== 'undefined') {
      const memory = navigator.deviceMemory || 4;
      const cores = navigator.hardwareConcurrency || 4;
      if (memory >= 8 && cores >= 8) return 10;
      if (memory >= 4 && cores >= 4) return 6;
      if (memory >= 2) return 3;
      return 1;
    }
    return 5;
  }, [desktopMode]);
  const isLowEndDevice = useMemo(() => {
    if (desktopMode) return false;
    if (typeof navigator !== 'undefined') {
      const memory = navigator.deviceMemory || 4;
      const cores = navigator.hardwareConcurrency || 4;
      return memory <= 4 || cores <= 4;
    }
    return false;
  }, [desktopMode]);
  const [warmTabIds, setWarmTabIds] = useState(() => (activeTabId ? [activeTabId] : []));
  const [loadingGraphIds, setLoadingGraphIds] = useState([]);
  const graphLoadingTimersRef = useRef(new Map());
  const observedGraphTabsRef = useRef(new Set());
  const markGraphLoading = useCallback((graphId, duration = isLowEndDevice ? 200 : 140) => {
    if (!graphId || graphLoadingTimersRef.current.has(graphId)) return;
    setLoadingGraphIds((current) => current.includes(graphId) ? current : [...current, graphId]);
    const timer = window.setTimeout(() => {
      graphLoadingTimersRef.current.delete(graphId);
      setLoadingGraphIds((current) => current.filter((id) => id !== graphId));
    }, duration);
    graphLoadingTimersRef.current.set(graphId, timer);
  }, [isLowEndDevice]);
  useEffect(() => {
    const currentIds = new Set(tabs.map((tab) => tab.id));
    for (const graphId of observedGraphTabsRef.current) {
      if (!currentIds.has(graphId)) {
        observedGraphTabsRef.current.delete(graphId);
        const timer = graphLoadingTimersRef.current.get(graphId);
        if (timer) window.clearTimeout(timer);
        graphLoadingTimersRef.current.delete(graphId);
        setLoadingGraphIds((current) => current.filter((id) => id !== graphId));
      }
    }
    for (const graphId of currentIds) {
      if (observedGraphTabsRef.current.has(graphId)) continue;
      observedGraphTabsRef.current.add(graphId);
      markGraphLoading(graphId);
    }
  }, [tabs, markGraphLoading]);
  const activeNodesGraphIdRef = useRef(activeTabId);
  useEffect(() => {
    if (!activeTabId) return;
    setWarmTabIds((current) => {
      const remaining = current.filter((id) => id !== activeTabId && tabs.some((tab) => tab.id === id));
      return [activeTabId, ...remaining].slice(0, maxWarmTabs);
    });
  }, [activeTabId, tabs, maxWarmTabs]);
  useEffect(() => {
    return () => {
      for (const timer of graphLoadingTimersRef.current.values()) window.clearTimeout(timer);
      graphLoadingTimersRef.current.clear();
    };
  }, []);
  const [selectedCanvasNodeId, setSelectedCanvasNodeId] = useState('');
  const [selectedCanvasNodeCount, setSelectedCanvasNodeCount] = useState(0);
  const [activeNodes, setActiveNodes] = useState([]);
  const [activeConnections, setActiveConnections] = useState([]);
  const [activePulseNodeIds, setActivePulseNodeIds] = useState([]);
  const [activePulseGraphId, setActivePulseGraphId] = useState(null);
  const [nodeFocusRequest, setNodeFocusRequest] = useState(null);
  const followCollaborator = (userId, graphId) => {
    if (!userId || !graphId) return;
    const requestId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    setActiveTabId(graphId);
    rememberUserGraph(graphId);
    setFollowCollaboratorRequest({ userId, graphId, requestId });
    window.setTimeout(() => setFollowCollaboratorRequest((current) => current?.requestId === requestId ? null : current), 5000);
  };
  const completeFollowCollaborator = useCallback((requestId) => setFollowCollaboratorRequest((current) => current?.requestId === requestId ? null : current), []);
  const handleCanvasNodeSelect = useCallback((nodeId) => setSelectedCanvasNodeId(nodeId || ''), []);
  useEffect(() => { setSelectedCanvasNodeId(''); setSelectedCanvasNodeCount(0); }, [activeTabId]);
  const traceRequestIdRef = useRef(0);
  const [activeDebugStep, setActiveDebugStep] = useState(null);
  const [activeSimulationOverlay, setActiveSimulationOverlay] = useState(null);
  const [logs, setLogs] = useState([]);
  const wsRef = useRef(null);
  const sendCollaborationAction = useCallback((action, immediate = false) => {
    if (tabsRef.current.find((tab) => tab.id === activeTabId)?.localRecoveryOnly) return;
    const activeSocket = wsRef.current;
    if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return;
    const entry = { action, projectId: activeProjectId, graphId: activeTabId };
    const actionKey = `${activeProjectId}:${activeTabId}:${action.kind}:${action.studioId || ''}`;
    pendingCollaborationActionRef.current.set(actionKey, entry);
    const roomKey = `${entry.projectId}:${entry.graphId}`;
    if (transientCanvasMotionSupported && (action.kind === 'node-drag' || action.kind === 'note-drag')) {
      localCanvasMotionRoomRef.current = roomKey;
      const graphKey = roomKey;
      const timer = liveGraphSendTimersRef.current.get(graphKey);
      if (timer) { window.clearTimeout(timer); liveGraphSendTimersRef.current.delete(graphKey); }
    }
    else if (localCanvasMotionRoomRef.current === roomKey && ['cursor', 'selection', 'idle'].includes(action.kind)) {
      localCanvasMotionRoomRef.current = '';
      setLiveSyncRevision((revision) => revision + 1);
    }
    const flush = () => {
      collaborationActionTimerRef.current = null;
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (socket.bufferedAmount > 16 * 1024) {
        collaborationActionTimerRef.current = window.setTimeout(flush, 16);
        return;
      }
      const pending = [...pendingCollaborationActionRef.current.values()];
      pendingCollaborationActionRef.current.clear();
      let flushedMotionCommit = false;
      for (const entry of pending) if (entry.projectId && entry.graphId) {
        socket.send(JSON.stringify({ type: 'COLLAB_ACTION', projectId: entry.projectId, graphId: entry.graphId, action: entry.action }));
        if (Array.isArray(entry.action.nodePositions) || Array.isArray(entry.action.notePositions)) flushedMotionCommit = true;
      }
      if (flushedMotionCommit) setLiveSyncRevision((revision) => revision + 1);
    };
    if (immediate || action.kind === 'idle') {
      window.clearTimeout(collaborationActionTimerRef.current);
      flush();
    } else if (!collaborationActionTimerRef.current) {
      const motionAction = ['node-drag', 'note-drag', 'wire-drag', 'arrow-drag'].includes(action.kind);
      collaborationActionTimerRef.current = window.setTimeout(flush, motionAction ? collaborationMotionSendIntervalRef.current : 16);
    }
  }, [activeProjectId, activeTabId, transientCanvasMotionSupported]);
  const commitNodePositions = useCallback((positions) => {
    const socket = wsRef.current;
    if (localDesktopWorkspace || !activeProjectId || !activeTabId || !Array.isArray(positions) || !positions.length) return;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({
      type: 'GRAPH_NODE_MOVE',
      projectId: activeProjectId,
      graphId: activeTabId,
      baseRevision: liveGraphRevisionRef.current.get(activeTabId) || 0,
      clientId: collaborationClientIdRef.current,
      positions: positions.map((position) => ({ id: position.id, x: Math.round(position.x), y: Math.round(position.y) }))
    }));
  }, [activeProjectId, activeTabId, localDesktopWorkspace]);
  const activeGraph = tabs.find((tab) => tab.id === activeTabId);
  const sendGraphChatMessage = useCallback((content, position) => {
    const socket = wsRef.current;
    if (localDesktopWorkspace || !activeProjectId || !activeTabId || !liveGraphReadyRef.current.has(`${activeProjectId}:${activeTabId}`)
      || !socket || socket.readyState !== WebSocket.OPEN) return false;
    const now = Date.now();
    const clientActionId = globalThis.crypto?.randomUUID?.() || `chat-${now}-${Math.random().toString(36).slice(2)}`;
    const cleanContent = Array.from(String(content || '').trim()).slice(0, 200).join('');
    if (!cleanContent || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return false;
    const length = Array.from(cleanContent).length;
    const stayMs = Math.min(30_000, 6_000 + Math.ceil((length / 200) * 24_000));
    const fadeMs = Math.min(2_500, 600 + Math.ceil((length / 200) * 1_900));
    setGraphChatBubbles((previous) => [...previous.filter((bubble) => bubble.expiresAt > now), {
      id: `local:${clientActionId}`, clientActionId, projectId: activeProjectId, graphId: activeTabId,
      userId: currentUser?.id || '', username: currentUser?.username || 'You', graphName: activeGraph?.name || 'Current graph', color: getLocalCollaboratorColor(currentUser?.id),
      content: cleanContent, x: position.x, y: position.y, createdAt: now, stayMs, fadeMs, expiresAt: now + stayMs + fadeMs
    }]);
    socket.send(JSON.stringify({ type: 'GRAPH_CHAT_SEND', projectId: activeProjectId, graphId: activeTabId, payload: { content: cleanContent, position, clientActionId } }));
    return true;
  }, [activeGraph?.name, activeProjectId, activeTabId, currentUser, localDesktopWorkspace]);
  const moveGraphChatBubble = useCallback((id, position) => {
    const socket = wsRef.current;
    if (localDesktopWorkspace || !activeProjectId || !activeTabId || !socket || socket.readyState !== WebSocket.OPEN) return;
    const clientActionId = globalThis.crypto?.randomUUID?.() || `chat-move-${Date.now()}`;
    socket.send(JSON.stringify({ type: 'GRAPH_CHAT_MOVE', projectId: activeProjectId, graphId: activeTabId, payload: { id, position, clientActionId } }));
  }, [activeProjectId, activeTabId, localDesktopWorkspace]);
  const sendCanvasArrowAction = useCallback((operation, payload) => {
    const socket = wsRef.current;
    if (!activeProjectId || !activeTabId || !liveGraphReadyRef.current.has(`${activeProjectId}:${activeTabId}`)
      || !socket || socket.readyState !== WebSocket.OPEN) return false;
    let actionPayload = { operation, ...payload };
    if (operation === 'create') {
      actionPayload.clientActionId ||= globalThis.crypto?.randomUUID?.() || `arrow-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    } else if (operation === 'move') {
      const clientActionId = globalThis.crypto?.randomUUID?.() || `arrow-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      actionPayload.clientActionId = clientActionId;
      if (payload?.id) pendingCanvasArrowActionsRef.current.set(payload.id, clientActionId);
      setTransientCanvasArrows((previous) => previous.map((arrow) => arrow.id === payload?.id
        ? { ...arrow, start: payload.start, end: payload.end, clientActionId } : arrow));
    } else if (operation === 'move-many' && Array.isArray(payload?.arrows)) {
      actionPayload.arrows = payload.arrows.map((move) => {
        const clientActionId = globalThis.crypto?.randomUUID?.() || `arrow-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        if (move?.id) pendingCanvasArrowActionsRef.current.set(move.id, clientActionId);
        return { ...move, clientActionId };
      });
      const moves = new Map(actionPayload.arrows.map((move) => [move.id, move]));
      setTransientCanvasArrows((previous) => previous.map((arrow) => moves.has(arrow.id)
        ? { ...arrow, ...moves.get(arrow.id) } : arrow));
    }
    socket.send(JSON.stringify({ type: 'CANVAS_ARROW_ACTION', projectId: activeProjectId, graphId: activeTabId, payload: actionPayload }));
    return true;
  }, [activeProjectId, activeTabId]);
  const requestNoteEditLock = useCallback((noteId) => {
    const socket = wsRef.current;
    if (!noteId || !activeProjectId || !activeTabId || !liveGraphReadyRef.current.has(`${activeProjectId}:${activeTabId}`)
      || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'NOTE_EDIT_LOCK_REQUEST', projectId: activeProjectId, graphId: activeTabId, noteId, clientId: collaborationClientIdRef.current }));
  }, [activeProjectId, activeTabId]);
  const releaseNoteEditLock = useCallback((noteId) => {
    const socket = wsRef.current;
    if (!noteId || !activeProjectId || !activeTabId || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'NOTE_EDIT_LOCK_RELEASE', projectId: activeProjectId, graphId: activeTabId, noteId, clientId: collaborationClientIdRef.current }));
  }, [activeProjectId, activeTabId]);
  const requestNodeMoveLock = useCallback((nodeIds) => {
    const socket = wsRef.current;
    const projectId = activeProjectId;
    const graphId = activeTabId;
    if (!Array.isArray(nodeIds) || !nodeIds.length || !projectId || !graphId
      || !liveGraphReadyRef.current.has(`${projectId}:${graphId}`)
      || !socket || socket.readyState !== WebSocket.OPEN) return Promise.resolve(false);
    const requestId = globalThis.crypto?.randomUUID?.() || `node-lock-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        pendingNodeMoveLockRequestsRef.current.delete(requestId);
        resolve({ granted: false, message: 'The node reservation request timed out.' });
      }, 4000);
      pendingNodeMoveLockRequestsRef.current.set(requestId, { resolve, timer, projectId, graphId });
      try {
        socket.send(JSON.stringify({
          type: 'NODE_MOVE_LOCK_REQUEST',
          projectId,
          graphId,
          requestId,
          clientId: collaborationClientIdRef.current,
          nodeIds
        }));
      } catch {
        window.clearTimeout(timer);
        pendingNodeMoveLockRequestsRef.current.delete(requestId);
        resolve({ granted: false, message: 'Could not send the node reservation request.' });
      }
    });
  }, [activeProjectId, activeTabId]);
  const releaseNodeMoveLock = useCallback((nodeIds, graphId = activeTabId, projectId = activeProjectId) => {
    const socket = wsRef.current;
    if (!Array.isArray(nodeIds) || !nodeIds.length || !projectId || !graphId
      || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({
      type: 'NODE_MOVE_LOCK_RELEASE',
      projectId,
      graphId,
      clientId: collaborationClientIdRef.current,
      nodeIds
    }));
  }, [activeProjectId, activeTabId]);
  useEffect(() => {
    clearRemoteCollaborationActionBatch();
    setRemoteCollaborationActions([]);
    if (activeProjectId && activeTabId) {
      clearRemoteCollaborationRevisions(latestRemoteCollaborationRevisionRef.current, activeProjectId, activeTabId);
    }
    setTransientCanvasArrows([]);
    setNodeMoveLockState({ roomKey: '', locks: {} });
    return () => sendCollaborationAction({ kind: 'idle' }, true);
  }, [activeProjectId, activeTabId, sendCollaborationAction, clearRemoteCollaborationActionBatch]);
  useEffect(() => {
    if (collaborationSocketStatus === 'connected') return;
    setNodeMoveLockState({ roomKey: '', locks: {} });
    for (const [requestId, request] of pendingNodeMoveLockRequestsRef.current) {
      window.clearTimeout(request.timer);
      request.resolve(false);
      pendingNodeMoveLockRequestsRef.current.delete(requestId);
    }
  }, [collaborationSocketStatus]);
  const loadingBarTimerRef = useRef(null);
  const graphCheckToastAtRef = useRef(0);
  const graphsHydratedRef = useRef(false);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const initialEmptyWorkspacePanelHandledRef = useRef(false);
  useEffect(() => {
    if (initialEmptyWorkspacePanelHandledRef.current || !workspaceHydrated || needsSetup) return;
    if (!localDesktopWorkspace && activeProjectId
      && (projectCollaboration.projectId !== activeProjectId || !projectCollaboration.tabsInitialized)) return;
    initialEmptyWorkspacePanelHandledRef.current = true;
    if (activeTabId || tabs.length) return;
    setIsProjectsOpen(false);
    setIsPluginStoreOpen(false);
    setIsBotSidebarOpen(false);
    setIsVariablesOpen(false);
    setIsLibraryOpen(true);
  }, [activeProjectId, activeTabId, localDesktopWorkspace, needsSetup, projectCollaboration, tabs.length, workspaceHydrated]);
  const discordRpcRequestRef = useRef(null);
  const discordRpcRevisionRef = useRef(0);
  const discordRpcInFlightRef = useRef(false);
  const [discordRpcButtonTitleIndex, setDiscordRpcButtonTitleIndex] = useState(0);
  const historyRef = useRef(new Map());
  const historyGroupRef = useRef(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const canWriteGraphs = Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'));
  const activeGraphSyncReady = tabs.length
    ? Boolean(activeTabId && activeGraph && (activeGraph.localRecoveryOnly || liveGraphReadyRef.current.has(`${activeProjectId}:${activeTabId}`)))
    : !activeTabId;
  const activeGraphIsLocalRecovery = Boolean(activeGraph?.localRecoveryOnly);
  const remoteWorkspaceStateReady = localDesktopWorkspace || Boolean(
    networkOnline
    && collaborationSocketStatus === 'connected'
    && graphsHydratedRef.current
    && (!activeProjectId || projectCollaboration.projectId === activeProjectId && projectCollaboration.tabsInitialized)
    && activeGraphSyncReady
  );
  const remoteWorkspaceBlocked = Boolean(
    authToken && currentUser && !localDesktopWorkspace
    && hasEstablishedCollaboration && !remoteWorkspaceStateReady
  );
  useEffect(() => {
    if (remoteWorkspaceStateReady) setHasEstablishedCollaboration(true);
  }, [remoteWorkspaceStateReady]);
  const graphVariables = useMemo(() => {
    const savedVariables = Array.isArray(activeGraph?.variables) ? activeGraph.variables : [];
    const graphNodes = activeGraph?.nodes || [];
    const graphConnections = activeGraph?.connections || [];
    const validVariableName = (name) => /^(?=.{1,64}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(name);
    const defaultValue = (type) => type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? {} : '';
    const resolveVariableType = (variableNode, seen = new Set()) => {
      if (!variableNode || seen.has(variableNode.id)) return null;
      const nextSeen = new Set(seen).add(variableNode.id);
      if (variableNode.type === 'variable_create') {
        const valueWire = graphConnections.find((item) => item.targetNodeId === variableNode.id && item.targetPinId === 'value');
        return valueWire ? resolveNodeType(valueWire.sourceNodeId, valueWire.sourcePinId, nextSeen) : variableNode.data?.valueType || 'string';
      }
      const referenceWire = graphConnections.find((item) => item.targetNodeId === variableNode.id && item.targetPinId === 'variable');
      if (referenceWire) {
        const referenceNode = graphNodes.find((item) => item.id === referenceWire.sourceNodeId);
        if (referenceNode && ['variable_create', 'variable_get', 'variable_set'].includes(referenceNode.type)) return resolveVariableType(referenceNode, nextSeen);
      }
      const saved = savedVariables.find((item) => item.id === variableNode.data?.variableId);
      if (saved) return saved.type || null;
      const created = graphNodes.find((item) => item.type === 'variable_create' && `nodevar_${item.id}` === variableNode.data?.variableId);
      return created ? resolveVariableType(created, nextSeen) : null;
    };
    const resolveNodeType = (sourceNodeId, sourcePinId, seen = new Set()) => {
      const key = `${sourceNodeId}:${sourcePinId}`;
      if (seen.has(key)) return null;
      const nextSeen = new Set(seen).add(key);
      const source = graphNodes.find((item) => item.id === sourceNodeId);
      if (!source) return null;
      if (['variable_create', 'variable_get', 'variable_set'].includes(source.type) && sourcePinId === 'variable') return 'variable';
      if (['variable_create', 'variable_get'].includes(source.type) && sourcePinId === 'value') return resolveVariableType(source, nextSeen);
      const definition = BuiltInNodeDefinitions.find((item) => item.type === source.type);
      const type = definition?.outputs?.find((pin) => pin.id === sourcePinId)?.type;
      if (type !== 'object') return type || null;
      if (['data_array_create', 'data_array_append', 'data_array_concat'].includes(source.type) || source.type === 'data_regex' && ['captures', 'matches'].includes(sourcePinId)) return 'array';
      if (source.type === 'data_parse_json' && !graphConnections.some((item) => item.targetNodeId === source.id && item.targetPinId === 'json')) {
        try { return Array.isArray(JSON.parse(source.data?.json || '')) ? 'array' : 'object'; } catch {}
      }
      return 'object';
    };
    const declaredVariableNames = new Set(savedVariables.map((variable) => String(variable?.name || '').toLowerCase()).filter(Boolean));
    const createdVariables = graphNodes.filter((node) => node.type === 'variable_create').flatMap((node) => {
      const name = String(node.data?.name || '').trim();
      if (!validVariableName(name) || declaredVariableNames.has(name.toLowerCase())) return [];
      const wire = graphConnections.find((item) => item.targetNodeId === node.id && item.targetPinId === 'value');
      const inferredType = wire ? resolveNodeType(wire.sourceNodeId, wire.sourcePinId) : null;
      const type = ['string', 'number', 'boolean', 'array', 'object'].includes(inferredType) ? inferredType
        : ['string', 'number', 'boolean', 'array', 'object'].includes(node.data?.valueType) ? node.data.valueType : 'string';
      return [{ id: `nodevar_${node.id}`, name, type, initialValue: wire ? defaultValue(type) : node.data?.value ?? defaultValue(type), persist: node.data?.persist !== false, nodeOwned: true, sourceNodeId: node.id }];
    });
    const existingIds = new Set(savedVariables.map((item) => item.id));
    const graphVariables = [...savedVariables, ...createdVariables.filter((variable) => !existingIds.has(variable.id))];
    return [...graphVariables, ...slashAttachmentVariables(graphNodes, graphVariables)];
  }, [activeGraph]);
  const availableVariables = useMemo(() => [
    ...graphVariables.map((variable) => ({ ...variable, scope: 'graph' })),
    ...projectVariables.map((variable) => ({ ...variable, scope: 'project' }))
  ], [graphVariables, projectVariables]);
  const eventTemplatePaths = useMemo(() => getEventTemplatePaths(activeGraph), [activeGraph]);
  const workspaceLabel = desktopMode
    ? workspaceMode === 'local' ? 'Local Workspace' : externalWorkspaceName
    : remoteWorkspaceName || 'Private Workspace';
  const graphLookup = useMemo(() => new Map([...savedGraphs, ...tabs].map((graph) => [graph.id, graph])), [savedGraphs, tabs]);
  const activeProjectName = projects.find((project) => project.id === activeProjectId)?.name || '';
  useEffect(() => {
    if (!desktopMode || !isReady || workspaceSwitchOpen || needsSetup || needsProjectOnboarding || !authToken || !currentUser) return undefined;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') return undefined;
    const parts = ['ARC Studio', workspaceLabel, activeProjectName]
      .map((part) => String(part || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64))
      .filter(Boolean);
    let cancelled = false;
    const updateTitle = async () => {
      let projectPath = null;
      const projectId = localDesktopWorkspace && macOSDesktop ? activeProjectId : null;
      if (projectId) {
        try {
          const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(projectId)}/location`), { headers: { 'x-arc-token': authToken } });
          const data = await response.json();
          if (response.ok) projectPath = data.directory || null;
        } catch {}
      }
      if (cancelled) return;
      invoke('set_editor_window_title', { title: parts.join(' · '), projectId, projectPath }).catch((error) => console.warn('[ARC Studio] Could not update the native window title.', error));
    };
    void updateTitle();
    return () => { cancelled = true; };
  }, [activeProjectId, activeProjectName, authToken, currentUser, desktopMode, isReady, localDesktopWorkspace, macOSDesktop, needsProjectOnboarding, needsSetup, workspaceLabel, workspaceSwitchOpen]);

  useEffect(() => {
    if (!desktopMode || !macOSDesktop) return undefined;
    const root = document.documentElement;
    let reveal = root.dataset.arcMacosTitlebarRevealed === 'true';
    const setRevealed = (next) => {
      if (reveal === next) return;
      reveal = next;
      root.dataset.arcMacosTitlebarRevealed = next ? 'true' : 'false';
    };
    const handlePointerMove = (event) => {
      if (root.dataset.arcMacosFullscreen !== 'true') {
        setRevealed(false);
        return;
      }
      if (event.clientY <= 8) setRevealed(true);
      else if (event.clientY > 81.3) setRevealed(false);
    };
    const handleFullscreenChange = () => {
      if (root.dataset.arcMacosFullscreen !== 'true') setRevealed(false);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('resize', handleFullscreenChange, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleFullscreenChange);
      root.dataset.arcMacosTitlebarRevealed = 'false';
    };
  }, [desktopMode, macOSDesktop]);
  const functionGraphs = useMemo(() => [...graphLookup.values()].filter((graph) => graph.graphType === 'function'), [graphLookup]);
  const callableGraphs = useMemo(() => [...graphLookup.values()], [graphLookup]);
  const setGraphWarningIgnored = useCallback((item, ignored) => {
    if (!item?.graphId || !item?.nodeId || !item?.message || !activeProjectId) return;
    const entry = { projectId: activeProjectId, graphId: item.graphId, nodeId: item.nodeId, message: item.message };
    setIgnoredGraphWarnings((current) => {
      const identity = graphWarningIdentity(entry);
      const next = ignored
        ? current.some((candidate) => graphWarningIdentity(candidate) === identity) ? current : [...current, entry]
        : current.filter((candidate) => graphWarningIdentity(candidate) !== identity);
      safeStorageSet('arc_ignored_graph_warnings', JSON.stringify(next));
      return next;
    });
  }, [activeProjectId]);
  const graphValidation = useMemo(() => applyIgnoredGraphWarnings(validateGraph(activeGraph ? { ...activeGraph, variables: graphVariables } : activeGraph, graphLookup, botProfile?.intentSummary, projectVariables), activeProjectId, ignoredGraphWarnings), [activeGraph, activeProjectId, graphVariables, graphLookup, botProfile?.intentSummary, projectVariables, ignoredGraphWarnings]);
  const graphValidationReportsList = useMemo(() => {
    return [...graphLookup.values()].map((graph) => ({
      graph,
      report: applyIgnoredGraphWarnings(validateGraph(
        graph.id === activeGraph?.id ? { ...activeGraph, variables: graphVariables } : graph,
        graphLookup,
        botProfile?.intentSummary,
        projectVariables
      ), activeProjectId, ignoredGraphWarnings)
    }));
  }, [graphLookup, activeGraph, activeProjectId, graphVariables, botProfile?.intentSummary, projectVariables, ignoredGraphWarnings]);
  const graphValidationReportsMap = useMemo(() => {
    const map = new Map();
    for (const item of graphValidationReportsList) {
      map.set(item.graph.id, item.report);
    }
    return map;
  }, [graphValidationReportsList]);
  const isStandaloneStudioTabActive = Boolean(studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id);
  useEffect(() => {
    const candidates = [
      ['embedStudio', embedStudio],
      ['modalStudio', modalStudio],
      ['discordTextStudio', discordTextStudio]
    ];
    for (const [key, studio] of candidates) {
      if (!studio?.standaloneTab || !studio.collabId) continue;
      const current = studioDraftsRef.current.get(studio.collabId) || {};
      studioDraftsRef.current.set(studio.collabId, { ...current, [key]: studio });
    }
  }, [embedStudio, modalStudio, discordTextStudio]);
  const embedStudioOpenForActiveGraph = Boolean(embedStudio && embedStudio.projectId === activeProjectId && (embedStudio.standaloneTab ? isStandaloneStudioTabActive : embedStudio.graphId === activeTabId));
  const discordTextStudioOpenForActiveGraph = Boolean(discordTextStudio && discordTextStudio.projectId === activeProjectId && (discordTextStudio.standaloneTab ? isStandaloneStudioTabActive : discordTextStudio.graphId === activeTabId));
  const permissionStudioOpenForActiveGraph = Boolean(permissionStudio && permissionStudio.graphId === activeTabId && permissionStudio.projectId === activeProjectId);
  const slashCommandStudioOpenForActiveGraph = Boolean(slashCommandStudio && slashCommandStudio.graphId === activeTabId && slashCommandStudio.projectId === activeProjectId);
  const modalStudioOpenForActiveGraph = Boolean(modalStudio && modalStudio.projectId === activeProjectId && (modalStudio.standaloneTab ? isStandaloneStudioTabActive : modalStudio.graphId === activeTabId));
  activeAssetStudioContextRef.current = {
    activeStudioTabId,
    studioWorkspaceTab,
    embedStudio,
    modalStudio,
    setEmbedStudio,
    setModalStudio
  };
  const embedTemplateSuggestions = useMemo(() => {
    if (!embedStudio?.nodeId) return [];
    const argumentNumbers = new Set(activeConnections
      .filter((wire) => wire.targetNodeId === embedStudio.nodeId)
      .map((wire) => /^arg_(\d+)$/.exec(wire.targetPinId)?.[1])
      .filter(Boolean));
    return [...argumentNumbers]
      .sort((left, right) => Number(left) - Number(right))
      .map((number) => ({ name: `arg${number}`, label: `arg${number}` }));
  }, [activeConnections, embedStudio?.nodeId]);
  const connectedTemplateArguments = useMemo(() => {
    const targetId = discordTextStudio?.nodeId || embedStudio?.nodeId;
    if (!targetId) return [];
    return activeConnections
      .filter((wire) => wire.targetNodeId === targetId && /^arg_(\d+)$/.test(wire.targetPinId))
      .sort((left, right) => Number(/^arg_(\d+)$/.exec(left.targetPinId)?.[1]) - Number(/^arg_(\d+)$/.exec(right.targetPinId)?.[1]))
      .map((wire) => {
        const number = /^arg_(\d+)$/.exec(wire.targetPinId)?.[1];
        const source = activeNodes.find((node) => node.id === wire.sourceNodeId);
        return { name: `arg${number}`, label: `arg${number}`, sourceLabel: source?.label || source?.type || 'Node', sourcePinId: wire.sourcePinId };
      });
  }, [activeConnections, activeNodes, discordTextStudio?.nodeId, embedStudio?.nodeId]);
  const embedTemplateValuePaths = useMemo(() => {
    const templateVariables = embedStudio?.standaloneTab ? projectVariables : availableVariables;
    return getTemplateValuePaths(activeGraph, activeGraph?.nodes?.find((node) => node.id === embedStudio?.nodeId), templateVariables, mediaAssets, callableGraphs);
  }, [activeGraph, availableVariables, callableGraphs, embedStudio?.nodeId, embedStudio?.standaloneTab, mediaAssets, projectVariables]);
  const anyStudioOpenForActiveGraph = embedStudioOpenForActiveGraph || discordTextStudioOpenForActiveGraph || permissionStudioOpenForActiveGraph || slashCommandStudioOpenForActiveGraph || modalStudioOpenForActiveGraph;
  const activeStudioKind = modalStudioOpenForActiveGraph ? 'popup-modal'
    : slashCommandStudioOpenForActiveGraph ? 'arguments'
      : permissionStudioOpenForActiveGraph ? 'permission'
        : discordTextStudioOpenForActiveGraph ? 'text'
          : embedStudioOpenForActiveGraph ? 'embed'
            : '';
  const clearStudioStates = useCallback(() => {
    setEmbedStudio(null);
    setDiscordTextStudio(null);
    setPermissionStudio(null);
    setSlashCommandStudio(null);
    setModalStudio(null);
    setStudioWorkspaceTab(null);
    setStudioWorkspaceTabs([]);
    studioDraftsRef.current.clear();
    studioViewStatesRef.current.clear();
    setActiveStudioTabId(null);
  }, [setEmbedStudio, setSlashCommandStudio]);
  const requestStudioOpen = useCallback((kind, openStudio, allowNested = false, standaloneTab = false) => {
    if (standaloneTab) {
      studioCanvasReturnRef.current = null;
      studioFocusReturnRef.current = null;
    } else if (!studioCanvasReturnRef.current) {
      studioCanvasReturnRef.current = {
        projectId: activeProjectId,
        graphId: activeTabId,
        nodeId: studioFocusReturnRef.current?.nodeId || null
      };
    }
    if (studioWorkspaceTab && activeStudioTabId && activeStudioTabId !== studioWorkspaceTab.id) {
      if (!standaloneTab) { openStudio(); return; }
      const existingKind = studioWorkspaceTab.kind === 'popup-modal' ? 'popup-modal' : studioWorkspaceTab.kind === 'text' ? 'text' : 'embed';
      pendingStudioOpenRef.current = openStudio;
      pendingStudioCloseKindRef.current = existingKind;
      setActiveStudioTabId(studioWorkspaceTab.id);
      requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('arc:studio-request-close', { detail: { kind: existingKind } }))));
      return;
    }
    if (standaloneTab && !activeStudioKind) {
      pendingStudioOpenRef.current = null;
      pendingStudioCloseKindRef.current = '';
      openStudio();
      return;
    }
    if (!activeStudioKind) {
      pendingStudioOpenRef.current = null;
      pendingStudioCloseKindRef.current = '';
      clearStudioStates();
      openStudio();
      return;
    }
    if (allowNested && kind === 'text' && activeStudioKind === 'embed' && embedStudioOpenForActiveGraph) {
      openStudio();
      return;
    }
    pendingStudioOpenRef.current = openStudio;
    pendingStudioCloseKindRef.current = activeStudioKind;
    window.dispatchEvent(new CustomEvent('arc:studio-request-close', { detail: { kind: activeStudioKind } }));
  }, [activeProjectId, activeStudioKind, activeTabId, activeStudioTabId, clearStudioStates, embedStudioOpenForActiveGraph, studioWorkspaceTab]);
  const openStudioInWorkspaceTab = useCallback((kind, tab, openStudio) => {
    const activateStudio = () => {
      if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) {
        studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
      }
      studioCanvasReturnRef.current = null;
      studioFocusReturnRef.current = null;
      const positionedTab = { ...tab, graphAnchorId: tab.graphAnchorId || activeTabId };
      setStudioWorkspaceTab(positionedTab);
      setStudioWorkspaceTabs((current) => current.some((item) => item.id === tab.id) ? current.map((item) => item.id === tab.id ? positionedTab : item) : [...current, positionedTab]);
      setActiveStudioTabId(tab.id);
      setEmbedStudio(null);
      setModalStudio(null);
      setDiscordTextStudio(null);
      openStudio();
    };
    if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) {
      activateStudio();
      return;
    }
    if (activeStudioTabId && studioWorkspaceTab && activeStudioTabId !== studioWorkspaceTab.id) {
      const existingKind = studioWorkspaceTab.kind === 'popup-modal' ? 'popup-modal' : studioWorkspaceTab.kind === 'text' ? 'text' : 'embed';
      pendingStudioOpenRef.current = activateStudio;
      pendingStudioCloseKindRef.current = existingKind;
      setActiveStudioTabId(studioWorkspaceTab.id);
      requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('arc:studio-request-close', { detail: { kind: existingKind } }))));
      return;
    }
    requestStudioOpen(kind, activateStudio, false, true);
  }, [activeStudioTabId, discordTextStudio, embedStudio, modalStudio, requestStudioOpen, setDiscordTextStudio, setEmbedStudio, studioWorkspaceTab]);
  const selectStudioWorkspaceTab = useCallback((id) => {
    if (id === activeStudioTabId) return;
    if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) {
      studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
    }
    const next = studioWorkspaceTabs.find((tab) => tab.id === id);
    if (!next) return;
    const draft = studioDraftsRef.current.get(id)
      || (embedStudio?.collabId === id || modalStudio?.collabId === id || discordTextStudio?.collabId === id
        ? { embedStudio: embedStudio?.collabId === id ? embedStudio : null, modalStudio: modalStudio?.collabId === id ? modalStudio : null, discordTextStudio: discordTextStudio?.collabId === id ? discordTextStudio : null }
        : null);
    if (draft) studioDraftsRef.current.set(id, draft);
    setStudioWorkspaceTab(next);
    setActiveStudioTabId(id);
    setEmbedStudio(draft?.embedStudio || null);
    setModalStudio(draft?.modalStudio || null);
    setDiscordTextStudio(draft?.discordTextStudio || null);
  }, [activeStudioTabId, discordTextStudio, embedStudio, modalStudio, setDiscordTextStudio, setEmbedStudio, studioWorkspaceTab, studioWorkspaceTabs]);
  const closeStudioWorkspaceTab = useCallback((id = studioWorkspaceTab?.id) => {
    const target = studioWorkspaceTabs.find((tab) => tab.id === id);
    if (!target) return;
    if (activeStudioTabId !== target.id) {
      selectStudioWorkspaceTab(target.id);
      const studioKind = target.kind === 'popup-modal' ? 'popup-modal' : target.kind === 'text' ? 'text' : 'embed';
      requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('arc:studio-request-close', { detail: { kind: studioKind } }))));
      return;
    }
    const studioKind = target.kind === 'popup-modal' ? 'popup-modal' : target.kind === 'text' ? 'text' : 'embed';
    window.dispatchEvent(new CustomEvent('arc:studio-request-close', { detail: { kind: studioKind } }));
  }, [activeStudioTabId, selectStudioWorkspaceTab, studioWorkspaceTab, studioWorkspaceTabs]);
  const clearStudioWorkspaceTab = useCallback((id) => {
    studioDraftsRef.current.delete(id);
    studioViewStatesRef.current.delete(id);
    const remaining = studioWorkspaceTabs.filter((tab) => tab.id !== id);
    setStudioWorkspaceTabs(remaining);
    if (activeStudioTabId === id && remaining.length) {
      const next = remaining[remaining.length - 1];
      const draft = studioDraftsRef.current.get(next.id);
      setStudioWorkspaceTab(next);
      setActiveStudioTabId(next.id);
      setEmbedStudio(draft?.embedStudio || null);
      setModalStudio(draft?.modalStudio || null);
      setDiscordTextStudio(draft?.discordTextStudio || null);
    }
    if (activeStudioTabId !== id || !remaining.length) {
      setStudioWorkspaceTab((current) => current?.id === id ? null : current);
      setActiveStudioTabId((current) => current === id ? null : current);
    }
  }, [activeStudioTabId, discordTextStudio, embedStudio, modalStudio, setDiscordTextStudio, setEmbedStudio, studioWorkspaceTabs]);
  const updateStudioWorkspaceRoute = useCallback((id, route, label) => {
    setStudioWorkspaceTab((tab) => tab?.id === id ? { ...tab, route, ...(label ? { label } : {}) } : tab);
    setStudioWorkspaceTabs((tabs) => tabs.map((tab) => tab.id === id ? { ...tab, route, ...(label ? { label } : {}) } : tab));
  }, []);
  const finishStudioClose = useCallback((kind, closeCurrent) => {
    if (pendingStudioOpenRef.current && pendingStudioCloseKindRef.current === kind) {
      const openStudio = pendingStudioOpenRef.current;
      pendingStudioOpenRef.current = null;
      pendingStudioCloseKindRef.current = '';
      clearStudioStates();
      openStudio();
      return;
    }
    closeCurrent();
  }, [clearStudioStates]);
  useEffect(() => {
    const cancelPendingOpen = () => {
      pendingStudioOpenRef.current = null;
      pendingStudioCloseKindRef.current = '';
    };
    window.addEventListener('arc:studio-switch-cancelled', cancelPendingOpen);
    return () => window.removeEventListener('arc:studio-switch-cancelled', cancelPendingOpen);
  }, []);
  useEffect(() => {
    if (activeStudioKind || !pendingStudioOpenRef.current) return;
    const openStudio = pendingStudioOpenRef.current;
    pendingStudioOpenRef.current = null;
    pendingStudioCloseKindRef.current = '';
    clearStudioStates();
    openStudio();
  }, [activeStudioKind, clearStudioStates]);
  useEffect(() => {
    document.body.classList.toggle('has-open-studio', anyStudioOpenForActiveGraph);
    return () => document.body.classList.remove('has-open-studio');
  }, [anyStudioOpenForActiveGraph]);
  useEffect(() => {
    if (anyStudioOpenForActiveGraph) { studioWasOpenRef.current = true; return; }
    if (!studioWasOpenRef.current) return;
    studioWasOpenRef.current = false;
    const target = studioCanvasReturnRef.current || studioFocusReturnRef.current;
    studioCanvasReturnRef.current = null;
    studioFocusReturnRef.current = null;
    if (!target) return;
    if (target.projectId && projects.length && !projects.some((p) => p.id === target.projectId)) return;
    const graphStillExists = tabs.some((t) => t.id === target.graphId) || savedGraphs.some((g) => g.id === target.graphId);
    if (!graphStillExists) {
      if (tabs.length && !tabs.some((t) => t.id === activeTabId)) {
        setActiveTabId(tabs[0].id);
      }
      return;
    }
    if (target.graphId && target.graphId !== activeTabId && tabs.some((t) => t.id === target.graphId)) {
      setActiveTabId(target.graphId);
    }
    if (target.nodeId) {
      setNodeFocusRequest({ id: target.nodeId });
      requestAnimationFrame(() => document.querySelector(`[data-node-card-id="${CSS.escape(target.nodeId)}"]`)?.focus({ preventScroll: true }));
    }
  }, [activeTabId, anyStudioOpenForActiveGraph, projects, savedGraphs, tabs]);
  const activeCollabStudio = discordTextStudioOpenForActiveGraph ? { id: discordTextStudio.collabId, projectId: discordTextStudio.projectId, graphId: discordTextStudio.graphId, type: 'text', label: discordTextStudio.label || 'Text editor', lockLabel: 'Text Studio' }
    : modalStudioOpenForActiveGraph ? { id: modalStudio.collabId, projectId: modalStudio.projectId, graphId: modalStudio.graphId, type: 'popup-modal', label: modalStudio.name || 'Popup Modal Studio', lockLabel: 'Popup Modal Studio' }
      : embedStudioOpenForActiveGraph ? { id: embedStudio.collabId, projectId: embedStudio.projectId, graphId: embedStudio.graphId, type: 'embed', label: 'Embed Studio', lockLabel: embedStudio.componentsV2Enabled || embedStudio.isComponentsBuilderNode || embedStudio.kind === 'components-v2' ? 'Component Studio' : 'Embed Studio' }
      : slashCommandStudioOpenForActiveGraph ? { id: slashCommandStudio.collabId, projectId: slashCommandStudio.projectId, graphId: slashCommandStudio.graphId, type: 'arguments', label: 'Command arguments', lockLabel: 'Command Studio' } : null;
  const activeLockProjectId = activeCollabStudio?.projectId || activeProjectId;
  const activeLockGraphId = activeCollabStudio?.graphId || activeTabId;
  const activeClientEditorId = activeCollabStudio?.id || activeStudioTabId || 'canvas';
  const activeClientLockKey = activeLockGraphId
    ? clientEditorLockKey(activeLockProjectId, activeLockGraphId, activeClientEditorId)
    : '';
  const activeClientLocked = Boolean(activeClientLockKey && clientEditorLocks[activeClientLockKey]);
  const activeSharedLockTarget = activeCollabStudio || (activeTabId
    ? { id: 'canvas', projectId: activeProjectId, graphId: activeTabId, type: 'canvas', lockLabel: 'canvas' }
    : null);
  const activeSharedLock = activeSharedLockTarget
    ? studioLocks[studioLockKey(activeSharedLockTarget.projectId, activeSharedLockTarget.graphId, activeSharedLockTarget.id)]
    : null;
  const activeCanvasClientLocked = isClientEditorLockActive(clientEditorLocks, activeProjectId, activeTabId, 'canvas');
  const activeCanvasSharedLocked = Boolean(studioLocks[studioLockKey(activeProjectId, activeTabId, 'canvas')]?.locked);
  const isLocked = activeCanvasClientLocked || activeCanvasSharedLocked;
  useEffect(() => {
    if (!localDesktopWorkspace) return;
    previousStudioLocksRef.current = EMPTY_STUDIO_LOCKS;
    setStudioLocks((current) => Object.keys(current).length ? {} : current);
  }, [localDesktopWorkspace]);
  useEffect(() => {
    const previousLocks = previousStudioLocksRef.current;
    previousStudioLocksRef.current = studioLocks;
    const changedKeys = [...new Set([...Object.keys(previousLocks), ...Object.keys(studioLocks)])]
      .filter((key) => Boolean(previousLocks[key]?.locked) !== Boolean(studioLocks[key]?.locked));
    if (!changedKeys.length) return;
    setClientEditorLocks((current) => {
      let next = current;
      for (const key of changedKeys) {
        let lockTarget;
        try {
          lockTarget = JSON.parse(key);
        } catch {
          continue;
        }
        if (!Array.isArray(lockTarget) || lockTarget.length !== 3) continue;
        const clientKey = clientEditorLockKey(...lockTarget);
        if (!current[clientKey]) continue;
        if (next === current) next = { ...current };
        delete next[clientKey];
      }
      if (next !== current) safeStorageSet('arc_ui_locked_tabs', JSON.stringify(next));
      return next;
    });
  }, [studioLocks]);
  useEffect(() => {
    if (safeMode || !activeTabId || readAppStorage('arc_ui_locked') !== 'true') return;
    safeStorageSet('arc_ui_locked', 'false');
    if (activeCanvasSharedLocked) return;
    const key = clientEditorLockKey(activeProjectId, activeTabId, 'canvas');
    setClientEditorLocks((current) => {
      if (Object.keys(current).length) return current;
      const next = { ...current, [key]: true };
      safeStorageSet('arc_ui_locked_tabs', JSON.stringify(next));
      return next;
    });
  }, [activeProjectId, activeCanvasSharedLocked, activeTabId, safeMode]);
  const handleToggleLock = useCallback(() => {
    if (safeMode || !activeClientLockKey || activeSharedLock?.locked) return;
    setClientEditorLocks((current) => {
      const next = { ...current };
      if (next[activeClientLockKey]) delete next[activeClientLockKey];
      else next[activeClientLockKey] = true;
      safeStorageSet('arc_ui_locked_tabs', JSON.stringify(next));
      return next;
    });
  }, [activeClientLockKey, activeSharedLock?.locked, safeMode]);
  const handleToggleSharedLock = useCallback(() => {
    if (localDesktopWorkspace || !activeSharedLockTarget || !canWriteGraphs) return;
    const { id: studioId, type: studioType } = activeSharedLockTarget;
    const projectId = activeSharedLockTarget.projectId || activeProjectId;
    const graphId = activeSharedLockTarget.graphId || activeTabId;
    const key = studioLockKey(projectId, graphId, studioId);
    const previousLock = studioLocks[key] || null;
    const locked = !previousLock?.locked;
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      arcEvents.emit('toast:notify', { title: 'Shared lock unavailable', message: 'Reconnect to the workspace before changing a shared lock.', type: 'warning' });
      return;
    }
    const nextLock = locked
      ? { projectId, graphId, studioId, studioType, locked: true, userId: currentUser?.id || '', username: currentUser?.username || '' }
      : null;
    setStudioLocks((current) => {
      const next = { ...current };
      if (nextLock) next[key] = nextLock;
      else delete next[key];
      return next;
    });
    try {
      socket.send(JSON.stringify({ type: 'STUDIO_LOCK_SET', projectId, graphId, studioId, studioType, locked }));
    } catch (error) {
      setStudioLocks((current) => {
        const next = { ...current };
        if (previousLock) next[key] = previousLock;
        else delete next[key];
        return next;
      });
      arcEvents.emit('toast:notify', { title: 'Shared lock failed', message: error.message || 'Could not change the shared lock.', type: 'error' });
    }
  }, [activeSharedLockTarget, activeProjectId, activeTabId, canWriteGraphs, currentUser?.id, currentUser?.username, localDesktopWorkspace, studioLocks]);
  const studioCollaborators = activeCollabStudio ? remoteCollaborationActions.filter((peer) => peer.action?.studioId === activeCollabStudio.id) : [];
  const textStudioCursors = studioCollaborators.filter((peer) => peer.action?.kind === 'studio-cursor' || peer.action?.kind === 'studio-draft').map((peer) => ({ username: peer.username, color: peer.color, caret: peer.action.kind === 'studio-cursor' ? peer.action.caret : peer.action.draft?.caret ?? 0 }));
  useEffect(() => {
    if (!activeCollabStudio?.id) return undefined;
    sendCollaborationAction({ kind: 'studio-focus', studioId: activeCollabStudio.id, studioType: activeCollabStudio.type, label: activeCollabStudio.label }, true);
    return () => sendCollaborationAction({ kind: 'idle', studioId: activeCollabStudio.id }, true);
  }, [activeCollabStudio?.id, activeCollabStudio?.label, activeCollabStudio?.type, sendCollaborationAction]);
  const graphTabStatuses = useMemo(() => new Map(tabs.map((tab) => [tab.id, {
    unsaved: Boolean(tab.isDirty) || !savedGraphs.some((saved) => saved.id === tab.id),
    hasErrors: validateGraph(tab, graphLookup, botProfile?.intentSummary, projectVariables).errors.length > 0
  }])), [tabs, savedGraphs, graphLookup, botProfile?.intentSummary, projectVariables]);
  const hasUnsavedStudioDraft = (draft) => {
    const embed = draft?.embedStudio;
    const modal = draft?.modalStudio;
    const text = draft?.discordTextStudio;
    return Boolean(
      embed?.isDirty
      || modal?.isDirty
      || (text && !text.readOnly && String(text.localDraft ?? text.value ?? '') !== String(text.value ?? ''))
    );
  };
  const hasUnsavedStudioChanges = [
    { embedStudio, modalStudio, discordTextStudio },
    ...studioWorkspaceTabs.map((tab) => studioDraftsRef.current.get(tab.id))
  ].some(hasUnsavedStudioDraft);
  useEffect(() => {
    if (desktopMode || (![...graphTabStatuses.values()].some((status) => status.unsaved) && !hasUnsavedStudioChanges)) return undefined;
    const warnBeforeLeaving = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [desktopMode, graphTabStatuses, hasUnsavedStudioChanges]);
  const historyAvailability = useMemo(() => {
    if (embedStudioOpenForActiveGraph) {
      const studioHistory = embedStudioHistoryRef.current.get(embedStudio?.collabId);
      return { canUndo: Boolean(studioHistory?.past.length), canRedo: Boolean(studioHistory?.future.length) };
    }
    if (slashCommandStudioOpenForActiveGraph) {
      const studioHistory = slashCommandStudioHistoryRef.current.get(slashCommandStudio?.collabId);
      return { canUndo: Boolean(studioHistory?.past.length), canRedo: Boolean(studioHistory?.future.length) };
    }
    const history = historyRef.current.get(activeTabId);
    return { canUndo: Boolean(history?.past.length), canRedo: Boolean(history?.future.length) };
  }, [activeTabId, embedStudio?.collabId, embedStudioOpenForActiveGraph, historyRevision, slashCommandStudio?.collabId, slashCommandStudioOpenForActiveGraph]);

  useEffect(() => {
    if (!desktopMode || settings.discordRpcEnabled === false) return undefined;
    const timer = window.setInterval(() => {
      setDiscordRpcButtonTitleIndex((index) => (index + 1) % DISCORD_RPC_BUTTON_LABELS.length);
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [desktopMode, settings.discordRpcEnabled]);

  useEffect(() => {
    if (!desktopMode) return undefined;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') return undefined;
    const enabled = settings.discordRpcEnabled !== false;
    const anonymous = settings.discordRpcRedactWorkspace
      && settings.discordRpcRedactProject
      && settings.discordRpcRedactGraph
      && settings.discordRpcRedactBot;
    const details = anonymous || settings.discordRpcRedactGraph
      ? 'Working on a Discord bot'
      : activeGraph?.name ? `Editing ${activeGraph.name}` : 'Building a Discord bot';
    const stateParts = [
      settings.discordRpcRedactWorkspace ? 'Workspace' : workspaceLabel,
      settings.discordRpcRedactProject ? 'Project' : activeProjectName,
      settings.discordRpcRedactBot ? '' : (botProfile?.application?.name || botProfile?.username || '')
    ].filter(Boolean);
    const stateText = anonymous ? 'Private workspace' : stateParts.join(' · ') || 'Workspace';
    const iconKey = getAppIconAssetKey(colorTheme, settings.appIconTheme, desktopReleaseChannel);
    const revision = ++discordRpcRevisionRef.current;
    discordRpcRequestRef.current = enabled
      ? { revision, details, stateText, iconKey, buttonLabel: DISCORD_RPC_BUTTON_LABELS[discordRpcButtonTitleIndex] }
      : { revision, clear: true };
    const publishLatest = async () => {
      if (discordRpcInFlightRef.current) return;
      discordRpcInFlightRef.current = true;
      let processedRevision = 0;
      try {
        while (discordRpcRequestRef.current) {
          const request = discordRpcRequestRef.current;
          processedRevision = request.revision;
          try {
            if (request.clear) await invoke('clear_discord_presence');
            else {
              await invoke('update_discord_presence', { details: request.details, stateText: request.stateText, activityType: 0, buttonLabel: request.buttonLabel, iconKey: request.iconKey });
            }
          } catch { /* app retries */ }
          if (discordRpcRequestRef.current?.revision === request.revision) break;
        }
      } finally {
        discordRpcInFlightRef.current = false;
        if (discordRpcRequestRef.current && discordRpcRequestRef.current.revision !== processedRevision) queueMicrotask(publishLatest);
      }
    };
    publishLatest();
    if (!enabled) return undefined;
    const retry = window.setInterval(publishLatest, 20000);
    return () => window.clearInterval(retry);
  }, [desktopMode, settings.discordRpcEnabled, discordRpcButtonTitleIndex, settings.appIconTheme, colorTheme, desktopReleaseChannel, settings.discordRpcRedactWorkspace, settings.discordRpcRedactProject, settings.discordRpcRedactGraph, settings.discordRpcRedactBot, workspaceLabel, activeProjectName, activeGraph?.id, activeGraph?.name, botProfile?.application?.name, botProfile?.username]);

  const triggerLoadingBar = useCallback(() => {
    const bar = document.getElementById('top-loading-bar');
    if (!bar) return;
    window.clearTimeout(loadingBarTimerRef.current);
    bar.classList.remove('is-loading', 'is-complete', 'is-fading');
    void bar.offsetWidth;
    bar.classList.add('is-loading');
    loadingBarTimerRef.current = window.setTimeout(() => {
      bar.classList.add('is-complete');
      loadingBarTimerRef.current = window.setTimeout(() => {
        bar.classList.add('is-fading');
        loadingBarTimerRef.current = window.setTimeout(() => {
          bar.classList.remove('is-loading', 'is-complete', 'is-fading');
          loadingBarTimerRef.current = null;
        }, 220);
      }, 260);
    }, 700);
  }, []);

  useEffect(() => () => window.clearTimeout(loadingBarTimerRef.current), []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.releaseChannel = currentUpdateChannel;
    applyThemePreset(document.documentElement, colorTheme, theme, currentUpdateChannel, settings.appIconTheme, safeMode ? null : customTheme, settings.highContrast === true && !customTheme);
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = getComputedStyle(document.documentElement).getPropertyValue('--chrome').trim() || (theme === 'dark' ? '#191c21' : '#f5f6f7');
    if (!safeMode && hasThemeChoice) safeStorageSet('arc_theme', theme);
    if (!safeMode && hasColorThemeChoice) safeStorageSet('arc_color_theme', colorTheme);
    if (!safeMode && !desktopMode) {
      document.cookie = `arc_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
  }, [theme, colorTheme, hasThemeChoice, hasColorThemeChoice, currentUpdateChannel, desktopMode, settings.appIconTheme, customTheme, settings.highContrast, safeMode]);

  useEffect(() => {
    const isCanvasGesture = (target) => target instanceof Element && Boolean(target.closest('.node-canvas'));
    const preventBrowserZoom = (event) => {
      if ((event.ctrlKey || event.metaKey) && !isCanvasGesture(event.target)) event.preventDefault();
    };
    const preventOutsideCanvasGesture = (event) => {
      if (!isCanvasGesture(event.target)) event.preventDefault();
    };
    document.addEventListener('wheel', preventBrowserZoom, { capture: true, passive: false });
    document.addEventListener('gesturestart', preventOutsideCanvasGesture, { capture: true, passive: false });
    document.addEventListener('gesturechange', preventOutsideCanvasGesture, { capture: true, passive: false });
    document.addEventListener('gestureend', preventOutsideCanvasGesture, { capture: true, passive: false });
    return () => {
      document.removeEventListener('wheel', preventBrowserZoom, true);
      document.removeEventListener('gesturestart', preventOutsideCanvasGesture, true);
      document.removeEventListener('gesturechange', preventOutsideCanvasGesture, true);
      document.removeEventListener('gestureend', preventOutsideCanvasGesture, true);
    };
  }, []);

  useEffect(() => {
    if (!isReady || !authToken || !currentUser || !studioVersion || !networkOnline) return undefined;
    const seenKey = 'arc_seen_release_notes_versions';
    let seenVersions = [];
    try {
      const stored = JSON.parse(localStorage.getItem(seenKey) || '[]');
      if (Array.isArray(stored)) seenVersions = stored.filter((version) => typeof version === 'string');
    } catch {}
    if (seenVersions.includes(studioVersion)) return undefined;

    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    const loadReleaseNotes = async () => {
      const releaseUrl = `https://github.com/relentiousdragon/arc-studio/releases/tag/v${encodeURIComponent(studioVersion)}`;
      try {
        const response = await fetch(apiUrl(`/api/release-notes/${encodeURIComponent(studioVersion)}`), {
          signal: controller.signal
        });
        if (!response.ok) throw new Error(`Release notes request failed (${response.status}).`);
        const release = await response.json();
        if (cancelled) return;
        setReleaseNotesNotice({
          version: studioVersion,
          title: release.title || `ARC Studio ${studioVersion}`,
          notes: String(release.notes || '').trim().slice(0, 12000) || 'This release does not include release notes.',
          url: release.url || releaseUrl
        });
      } catch (error) {
        if (cancelled || error?.name === 'AbortError' || navigator.onLine === false) return;
        setReleaseNotesNotice({
          version: studioVersion,
          title: `ARC Studio ${studioVersion}`,
          notes: 'Release notes could not be loaded. You can read them on the ARC Studio release page.',
          url: releaseUrl
        });
      } finally {
        window.clearTimeout(timeout);
      }
    };
    loadReleaseNotes();
    return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
  }, [authToken, currentUser, isReady, networkOnline, studioVersion]);

  const dismissReleaseNotes = useCallback(() => {
    if (releaseNotesNotice?.version) {
      const seenKey = 'arc_seen_release_notes_versions';
      try {
        const stored = JSON.parse(localStorage.getItem(seenKey) || '[]');
        const versions = Array.isArray(stored) ? stored.filter((version) => typeof version === 'string') : [];
        if (!versions.includes(releaseNotesNotice.version)) versions.push(releaseNotesNotice.version);
        localStorage.setItem(seenKey, JSON.stringify(versions.slice(-100)));
      } catch {}
    }
    setReleaseNotesNotice(null);
  }, [releaseNotesNotice]);

  useEffect(() => {
    if (!desktopMode) return;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') return;
    const revision = ++appIconRevisionRef.current;
    let cancelled = false;
    const updateDockIcon = async () => {
      try {
        const image = new Image();
        image.src = getThemeIconPath(colorTheme, settings.appIconTheme, desktopReleaseChannel, 512, safeMode ? null : customTheme);
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.filter = 'none';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob || cancelled || revision !== appIconRevisionRef.current) return;
        const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
        appIconUpdateQueueRef.current = appIconUpdateQueueRef.current
          .catch(() => {})
          .then(() => {
            if (cancelled || revision !== appIconRevisionRef.current) return;
            return invoke('set_application_icon', { iconPng: bytes });
          });
        await appIconUpdateQueueRef.current;
      } catch {}
    };
    updateDockIcon();
    return () => { cancelled = true; };
  }, [desktopMode, colorTheme, settings.appIconTheme, desktopReleaseChannel, customTheme, safeMode]);

  useEffect(() => {
    document.body.dataset.compactContext = settings.compactContextMenus ? 'true' : 'false';
    return () => { delete document.body.dataset.compactContext; };
  }, [settings.compactContextMenus]);

  useEffect(() => {
    if (hasThemeChoice || !window.matchMedia) return undefined;
    const preference = window.matchMedia('(prefers-color-scheme: light)');
    const syncTheme = (event) => setTheme(event.matches ? 'light' : 'dark');
    preference.addEventListener?.('change', syncTheme);
    if (!preference.addEventListener) preference.addListener?.(syncTheme);
    return () => {
      preference.removeEventListener?.('change', syncTheme);
      if (!preference.removeEventListener) preference.removeListener?.(syncTheme);
    };
  }, [hasThemeChoice]);

  const toggleTheme = useCallback(() => {
    if (safeMode) return;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setHasThemeChoice(true);
    setTheme(nextTheme);
    if (desktopMode) void emit('arc:desktop-theme-preferences', { appearance: nextTheme, appearanceChoice: nextTheme }).catch(() => {});
  }, [desktopMode, safeMode, theme]);

  const handleThemeChange = useCallback(async (choice) => {
    if (safeMode) return null;
    if (choice === 'system') {
      safeStorageRemove('arc_theme');
      let nativeSystemTheme = null;
      if (desktopMode) {
        try { nativeSystemTheme = await updateNativeTheme('system'); } catch {}
      }
      setHasThemeChoice(false);
      const preference = window.matchMedia?.('(prefers-color-scheme: light)');
      const nextTheme = nativeSystemTheme === 'light' || nativeSystemTheme === 'dark'
        ? nativeSystemTheme
        : preference?.matches ? 'light' : 'dark';
      setTheme(nextTheme);
      if (desktopMode) void emit('arc:desktop-theme-preferences', { appearance: nextTheme, appearanceChoice: 'system' }).catch(() => {});
      return nextTheme;
    }
    if (choice === 'dark' || choice === 'light') {
      setHasThemeChoice(true);
      setTheme(choice);
      if (desktopMode) {
        try { await updateNativeTheme(choice); } catch {}
        void emit('arc:desktop-theme-preferences', { appearance: choice, appearanceChoice: choice }).catch(() => {});
      }
      return choice;
    }
    return null;
  }, [desktopMode, safeMode]);

  const handleColorThemeChange = useCallback((choice) => {
    if (safeMode || customTheme) return colorTheme;
    const nextTheme = normalizeThemePreset(choice);
    hasColorThemeChoiceRef.current = true;
    setHasColorThemeChoice(true);
    setColorTheme(nextTheme);
    safeStorageSet('arc_color_theme_choice', 'true');
    safeStorageSet('arc_color_theme', nextTheme);
    if (desktopMode) void emit('arc:desktop-theme-preferences', { colorTheme: nextTheme }).catch(() => {});
    return nextTheme;
  }, [colorTheme, customTheme, desktopMode, safeMode]);

  const handleCustomThemeChange = useCallback((nextTheme) => {
    if (safeMode) return null;
    if (nextTheme == null) {
      setCustomTheme(null);
      safeStorageRemove('arc_custom_theme');
      return null;
    }
    const validated = validateThemeDocument(nextTheme);
    setCustomTheme(validated);
    return validated;
  }, [safeMode]);

  const handleSafeModeChange = useCallback((enabled) => {
    setSafeMode(enabled);
    window.location.reload();
  }, []);

  useEffect(() => {
    if (!desktopMode || workspaceMode !== 'local') {
      setLocalSessionRestoreReady(true);
      return undefined;
    }
    let cancelled = false;
    const keepSignedIn = (() => {
      try { return localStorage.getItem('arc_local_keep_signed_in') !== 'false'; }
      catch { return true; }
    })();
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (!keepSignedIn) {
      safeStorageRemove('arc_token');
      setAuthToken('');
      removeLocalDesktopSessionToken();
      setLocalSessionRestoreReady(true);
      return undefined;
    }
    if (authToken) {
      if (typeof invoke === 'function') invoke('save_local_session_token', { token: authToken }).catch(() => {});
      setLocalSessionRestoreReady(true);
      return undefined;
    }
    if (typeof invoke !== 'function') {
      setLocalSessionRestoreReady(true);
      return undefined;
    }
    invoke('get_local_session_token')
      .then((token) => {
        if (cancelled || typeof token !== 'string' || !token) return;
        writeLocalDesktopSessionToken(token);
        safeStorageSet('arc_token', token);
        localSessionRef.current = { token, user: null };
        setAuthToken(token);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLocalSessionRestoreReady(true); });
    return () => { cancelled = true; };
  }, [desktopMode, workspaceMode]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    triggerLoadingBar();
    setWorkspaceError('');
    const startupError = desktopMode && workspaceMode === 'local' ? window.__ARC_STUDIO_CONFIG__?.startupError : null;
    if (startupError) {
      setWorkspaceError(startupError);
      setNeedsSetup(false);
      setIsReady(true);
      return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
    }
    if (desktopMode && workspaceMode === 'local' && !localSessionRestoreReady) {
      return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
    }
    fetch(apiUrl('/api/system/status'), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Workspace returned HTTP ${res.status}.`);
        return res.json();
      })
      .then(async (system) => {
        if (cancelled) return;
        if (typeof system.isSetupCompleted !== 'boolean') throw new Error('Workspace returned an invalid status response.');
        if (desktopMode && workspaceMode === 'local' && system.desktopMode === false) {
          throw new Error('The Local Workspace is connected to the wrong server. Restart ARC Studio and try again. Your saved account has not been changed.');
        }
        const serverVersion = String(system.version || '').trim();
        const requiredClientVersion = String(system.minimumClientVersion || serverVersion).trim();
        setMinimumRequiredClientVersion(requiredClientVersion);
        const minimumVersionOrder = compareArcVersions(studioPackage.version, requiredClientVersion);
        if (minimumVersionOrder === null || minimumVersionOrder < 0) throw new Error(`Update ARC Studio to ${requiredClientVersion || 'the required version'} or newer to connect.`);
        const systemRegistryCompatibility = getNodeRegistryCompatibility({
          nodeRegistryProtocolVersion: system.nodeRegistryProtocolVersion,
          nodeRegistryFeatures: SUPPORTED_NODE_REGISTRY_FEATURES
        }, system.nodeRegistryRequiredFeatures);
        if (!systemRegistryCompatibility.compatible) {
          const unsupported = systemRegistryCompatibility.unsupportedFeatures.length
            ? ` Unsupported features: ${systemRegistryCompatibility.unsupportedFeatures.join(', ')}.`
            : '';
          throw new Error(`This workspace requires node registry protocol ${system.nodeRegistryProtocolVersion ?? 'unknown'}, which this client cannot use.${unsupported} Update ARC Studio to a compatible build.`);
        }
        const versionOrder = compareArcVersions(serverVersion, studioPackage.version);
        let serverNodeTypes = Array.isArray(system.supportedNodeTypes) ? system.supportedNodeTypes : null;
        let hasWorkspaceSchemas = false;
        let registryLoadIssue = '';
        if (authToken) {
          try {
            const registryResponse = await fetch(apiUrl('/api/nodes/registry'), { signal: controller.signal, cache: 'no-store', headers: { 'x-arc-token': authToken } });
            if (registryResponse.ok) {
              const registry = await registryResponse.json();
              const definitions = getNodeRegistryDefinitions(registry);
              if (definitions) {
                setWorkspaceNodeDefinitions(definitions, registry.categories);
                setFailedWorkspaceNodeTypes(new Set(Array.isArray(registry.failedNodeTypes) ? registry.failedNodeTypes : []));
                nodeRegistryRevisionRef.current = registry.registryRevision;
                registerPluginNodeDefinitions(installedPluginsRef.current);
                serverNodeTypes = definitions.map((definition) => definition.type);
                setPluginDefinitionsRevision((revision) => revision + 1);
                hasWorkspaceSchemas = true;
              } else {
                registryLoadIssue = 'Workspace node schemas are unavailable or use an unsupported schema version.';
              }
            } else {
              registryLoadIssue = `Workspace node schemas returned HTTP ${registryResponse.status}.`;
            }
          } catch (error) {
            if (error.name === 'AbortError' && cancelled) return;
            registryLoadIssue = `Workspace node schemas could not be loaded${error?.message ? `: ${error.message}` : '.'}`;
          }
        }
        if (!hasWorkspaceSchemas) {
          setWorkspaceNodeDefinitions(null);
          setFailedWorkspaceNodeTypes(new Set());
          nodeRegistryRevisionRef.current = '';
          registerPluginNodeDefinitions([]);
          setPluginDefinitionsRevision((revision) => revision + 1);
        }
        if (authToken && serverNodeTypes?.length && serverNodeTypes.every((type) => typeof type === 'string')) {
          const serverNodeTypeSet = new Set(serverNodeTypes);
          setSupportedWorkspaceNodeTypes(serverNodeTypeSet);
          setWorkspaceCompatibilityNotice(registryLoadIssue
            ? registryLoadIssue
            : versionOrder === null ? ''
              : versionOrder < 0 ? `Connected to older workspace version ${serverVersion}.`
                : versionOrder > 0 ? `Connected to newer workspace version ${serverVersion}. Some editor-specific controls may not be available.` : '');
        } else if (!authToken) {
          setWorkspaceNodeDefinitions(null);
          setSupportedWorkspaceNodeTypes(new Set());
          setFailedWorkspaceNodeTypes(new Set());
          setWorkspaceCompatibilityNotice('');
        } else {
          setWorkspaceNodeDefinitions(null);
          setSupportedWorkspaceNodeTypes(null);
          setFailedWorkspaceNodeTypes(new Set());
          setWorkspaceCompatibilityNotice(desktopMode && workspaceMode === 'remote'
            ? `Connected to workspace version ${serverVersion || 'unknown'}. ${registryLoadIssue || 'Its node registry is unavailable.'}`
            : registryLoadIssue);
        }
        if (typeof system.version === 'string' && system.version.trim()) setStudioServerVersion(system.version.trim());
        setTransientCanvasMotionSupported(system.collaborationFeatures?.transientCanvasMotion === true);
        setWorkspaceSupportsPasskeys(system.securityFeatures?.passkeys === true);
        if (!hasColorThemeChoiceRef.current) setColorTheme(normalizeThemePreset(system.defaultColorTheme));
        if (!desktopMode && typeof system.version === 'string' && system.version.trim()) setStudioVersion(system.version.trim());
        if (desktopMode && workspaceMode === 'local') {
          const ownerUsername = typeof system.localUsername === 'string' ? system.localUsername : '';
          setLocalAccountUsername(ownerUsername);
          if (ownerUsername) safeStorageSet('arc_local_username', ownerUsername);
        }
        setCanResetPrimaryAdminWithMasterKey(system.canResetPrimaryAdminWithMasterKey === true);
        if (typeof system.workspaceName === 'string' && system.workspaceName.trim()) {
          const name = system.workspaceName.trim().slice(0, 35);
          setRemoteWorkspaceName(name);
          if (desktopMode && workspaceMode === 'remote') {
            safeStorageSet('arc_remote_workspace_name', name);
          }
        }
        const localOwnerMissing = desktopMode && workspaceMode === 'local' && system.hasLocalAccount === false;
        if (!system.isSetupCompleted || localOwnerMissing) {
          setNeedsSetup(true);
          setAuthToken('');
          safeStorageRemove('arc_token');
          if (desktopMode && workspaceMode === 'local') {
            removeLocalDesktopSessionToken();
            localSessionRef.current = null;
          }
          setCurrentUser(null);
          setIsReady(true);
          return;
        }
        setNeedsSetup(false);
        let validSession = false;
        if (authToken) {
          try {
            const res = await fetch(apiUrl('/api/auth/me'), { headers: { 'x-arc-token': authToken }, signal: controller.signal });
            if (!res.ok) {
              if (res.status === 401) {
                safeStorageRemove('arc_token');
                setAuthToken('');
                setCurrentUser(null);
              }
              throw new Error(res.status === 401 ? 'Session invalid' : `Workspace returned HTTP ${res.status}.`);
            }
            const data = await res.json();
            validSession = true;
            if (!cancelled) setCurrentUser(data.user);
          } catch (error) {
            if (!cancelled && error.message === 'Session invalid') {
              setAuthToken('');
              safeStorageRemove('arc_token');
              if (desktopMode && workspaceMode === 'local') {
                removeLocalDesktopSessionToken();
                localSessionRef.current = null;
              }
            }
          }
        }
        if (validSession && !hasWorkspaceSchemas) throw new Error(`Could not load authoritative node schemas from this workspace. ${registryLoadIssue || 'Reconnect after updating the server.'}`);
        if (!cancelled) setIsReady(true);
      })
      .catch((error) => {
        if (!cancelled) {
          setWorkspaceError(error.name === 'AbortError'
            ? 'The workspace did not respond in time. Check that it is running and try again.'
            : error.message === 'Failed to fetch'
              ? workspaceMode === 'remote' ? 'Could not reach this workspace. Check its URL and network access.' : 'Could not reach the local workspace service. Restart ARC Studio and try again.'
              : error.message || 'Could not connect to the workspace.');
          setIsReady(true);
        }
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
  }, [workspaceRevision, workspaceMode, desktopMode, localSessionRestoreReady, authToken]);

  useEffect(() => {
    if (!authToken) { setProjectVariables([]); setDisabledBuiltInVariables([]); return undefined; }
    let cancelled = false;
    fetch(apiUrl('/api/variables/project'), { headers: { 'x-arc-token': authToken } })
      .then((response) => response.json())
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.variables) && !projectVariablesSavePendingFor(data.projectId || activeProjectId)) setProjectVariables(data.variables);
        if (Array.isArray(data.disabledBuiltInVariables)) setDisabledBuiltInVariables(data.disabledBuiltInVariables);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authToken, activeProjectId, workspaceRevision, workspaceMode]);

  useEffect(() => {
    if (!authToken || projectStarters.length) return undefined;
    let cancelled = false;
    fetch(apiUrl('/api/projects/templates'), { headers: { 'x-arc-token': authToken } })
      .then((response) => response.json())
      .then((data) => { if (!cancelled && Array.isArray(data.templates)) setProjectStarters(data.templates); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authToken, projectStarters.length, workspaceMode, workspaceRevision]);

  useEffect(() => {
    if (!authToken) {
      registerPluginNodeDefinitions([]);
      installedPluginsRef.current = [];
      setInstalledPlugins([]);
      setPluginDefinitionsRevision((revision) => revision + 1);
      return undefined;
    }
    let cancelled = false;
    fetch(apiUrl('/api/plugins/installed'), { headers: { 'x-arc-token': authToken }, cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`Workspace returned HTTP ${response.status}.`);
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data.plugins)) throw new Error('Workspace returned an invalid installed plugin list.');
        const plugins = data.plugins;
        installedPluginsRef.current = plugins;
        setInstalledPlugins(plugins);
        registerPluginNodeDefinitions(plugins);
        setPluginDefinitionsRevision((revision) => revision + 1);
      })
      .catch((error) => {
        if (!cancelled) arcEvents.emit('toast:notify', { title: 'Plugin nodes could not be loaded', message: error.message || 'Could not load installed plugin definitions from this workspace.', type: 'warning' });
      });
    return () => { cancelled = true; };
  }, [authToken, workspaceRevision, workspaceMode]);

  useEffect(() => {
    if (!authToken) { setEmbedAssets([]); return undefined; }
    let current = true;
    const loadEmbeds = async () => {
      try {
        const response = await fetch(apiUrl('/api/embeds'), { headers: { 'x-arc-token': authToken } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load shared embeds.');
        let embeds = Array.isArray(data.embeds) ? data.embeds : [];
        if (!embeds.length && desktopMode && workspaceMode === 'local') {
          try {
            const legacy = readAppStorage('arc_embed_assets');
            const parsed = legacy ? JSON.parse(legacy) : [];
            if (Array.isArray(parsed) && parsed.length > 0 && parsed.length <= 1000) {
              let migrated = true;
              for (const embed of parsed) {
                const saved = await fetch(apiUrl('/api/embeds'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify(embed) });
                if (!saved.ok) { migrated = false; break; }
                const savedData = await saved.json();
                embeds = savedData.embeds || embeds;
              }
              if (migrated) safeStorageRemove('arc_embed_assets');
            }
          } catch {}
        }
        if (current) setEmbedAssets(embeds);
      } catch (error) {
        if (current) arcEvents.emit('toast:notify', { title: 'Embed library', message: error.message, type: 'error' });
      }
    };
    loadEmbeds();
    return () => { current = false; };
  }, [authToken, workspaceRevision, workspaceMode, desktopMode]);

  const loadMediaAssets = async (token = authToken, projectId = activeProjectId) => {
    if (!token) { setMediaAssets([]); return []; }
    const response = await fetch(apiUrl('/api/media-assets'), { headers: { 'x-arc-token': token } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not load project media.');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    if (projectId === activeProjectIdRef.current) setMediaAssets(assets);
    return assets;
  };

  useEffect(() => {
    if (!authToken) { setMediaAssets([]); return undefined; }
    let current = true;
    loadMediaAssets().catch((error) => { if (current) arcEvents.emit('toast:notify', { title: 'Project media', message: error.message, type: 'error' }); });
    return () => { current = false; };
  }, [authToken, activeProjectId, workspaceRevision, workspaceMode]);

  const uploadProjectMedia = async (file, onProgress = () => {}) => {
    const limiter = mediaUploadLimiterRef.current;
    if (limiter.active >= 3) await new Promise((resolve) => limiter.queue.push(resolve));
    limiter.active += 1;
    try {
    const fileBytes = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 25)); };
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read this file.'));
      reader.onabort = () => reject(new Error('File reading was cancelled.'));
      reader.readAsArrayBuffer(file);
    });
    onProgress(25);
    let preview = '';
    if (isSafeImageMedia(file)) {
      try {
        const objectUrl = URL.createObjectURL(file);
        try {
          preview = await new Promise((resolve) => {
            const image = new Image();
            image.onload = () => {
              const scale = Math.min(1, 320 / image.naturalWidth, 200 / image.naturalHeight);
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
              canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
              canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/webp', 0.78));
            };
            image.onerror = () => resolve('');
            image.src = objectUrl;
          });
        } finally { URL.revokeObjectURL(objectUrl); }
      } catch {}
    } else if (file.type.startsWith('video/')) {
      try {
        const objectUrl = URL.createObjectURL(file);
        try {
          preview = await new Promise((resolve) => {
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.preload = 'metadata';
            let settled = false;
            let timeoutId;
            const finish = (value = '') => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timeoutId);
              video.pause();
              video.onloadedmetadata = null;
              video.onloadeddata = null;
              video.onseeked = null;
              video.onerror = null;
              video.removeAttribute('src');
              video.load();
              resolve(value);
            };
            const captureFrame = () => {
              if (video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
              try {
                const canvas = document.createElement('canvas');
                canvas.width = 320;
                canvas.height = 200;
                const context = canvas.getContext('2d');
                if (!context || !video.videoWidth || !video.videoHeight) return finish();
                const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
                const width = video.videoWidth * scale;
                const height = video.videoHeight * scale;
                context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
                finish(canvas.toDataURL('image/webp', 0.78));
              } catch { finish(); }
            };
            video.onloadedmetadata = () => {
              if (Number.isFinite(video.duration) && video.duration > 0) {
                try { video.currentTime = Math.min(0.25, video.duration / 10); } catch {}
              }
            };
            video.onloadeddata = captureFrame;
            video.onseeked = captureFrame;
            video.onerror = () => finish();
            timeoutId = window.setTimeout(() => finish(), 5000);
            video.src = objectUrl;
            video.load();
          });
        } finally { URL.revokeObjectURL(objectUrl); }
      } catch {}
    }
    const data = await new Promise((resolve, reject) => {
      const previewMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]*={0,2})$/i.exec(preview);
      const previewBytes = previewMatch ? Uint8Array.from(atob(previewMatch[2]), (character) => character.charCodeAt(0)) : new Uint8Array();
      const sourceBytes = new Uint8Array(fileBytes);
      const prefixLength = previewBytes.length ? 4 : 0;
      const payload = new Uint8Array(prefixLength + previewBytes.length + sourceBytes.length);
      if (previewBytes.length) {
        new DataView(payload.buffer).setUint32(0, previewBytes.length);
        payload.set(previewBytes, 4);
      }
      payload.set(sourceBytes, prefixLength + previewBytes.length);
      const request = new XMLHttpRequest();
      request.open('POST', apiUrl('/api/media-assets'));
      request.setRequestHeader('Content-Type', 'application/octet-stream');
      request.setRequestHeader('x-arc-token', authToken || '');
      request.setRequestHeader('x-arc-filename', encodeURIComponent(file.name));
      request.setRequestHeader('x-arc-content-type', encodeURIComponent(file.type || 'application/octet-stream'));
      request.setRequestHeader('x-arc-preview-length', String(previewBytes.length));
      if (previewBytes.length) request.setRequestHeader('x-arc-preview-type', previewMatch[1]);
      request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(25 + Math.round(event.loaded / event.total * 74)); };
      request.onerror = () => reject(new Error('The upload could not reach the workspace.'));
      request.onload = () => {
        let result = {};
        try { result = JSON.parse(request.responseText || '{}'); } catch {}
        if (request.status < 200 || request.status >= 300) reject(new Error(result.error || 'The upload failed.'));
        else resolve(result);
      };
      request.send(payload);
    });
    onProgress(100);
    if (data.asset) setMediaAssets((current) => [data.asset, ...current.filter((item) => item.id !== data.asset.id)]);
    return data.asset;
    } finally {
      limiter.active -= 1;
      limiter.queue.shift()?.();
    }
  };

  useEffect(() => {
    window.__arcUploadProjectMedia = uploadProjectMedia;
    return () => {
      if (window.__arcUploadProjectMedia === uploadProjectMedia) {
        delete window.__arcUploadProjectMedia;
      }
    };
  }, [uploadProjectMedia]);

  const downloadProjectMedia = async (asset) => {
    const response = await fetch(apiUrl(`/api/media-assets/${encodeURIComponent(asset.id)}/download`), { headers: { 'x-arc-token': authToken } });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Could not download this file.');
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = asset.filename || 'download';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const loadProjectMediaContent = async (asset) => {
    const response = await fetch(apiUrl(`/api/media-assets/${encodeURIComponent(asset.id)}/content`), { headers: { 'x-arc-token': authToken } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not load this media file.');
    return data;
  };

  const openProjectMediaText = (asset) => {
    if (!asset?.id || !activeProjectId) return;
    const graphId = activeTabId || null;
    const collabId = `media-text:${activeProjectId}:${asset.id}:${Date.now()}`;
    const studio = {
      projectId: activeProjectId,
      graphId,
      collabId,
      route: { kind: 'media-text', mediaAssetId: asset.id, label: asset.filename, readOnly: true, standaloneTab: true },
      standaloneTab: true,
      readOnly: true,
      plainText: true,
      label: asset.filename || 'Text file',
      contentType: asset.contentType || '',
      value: '',
      localDraft: '',
      loading: true,
      loadError: '',
      maxLength: undefined,
      templateValuePaths: [],
      templateSuggestions: [],
      applyValue: undefined
    };
    openStudioInWorkspaceTab('text', { id: collabId, kind: 'text', label: asset.filename || 'Text file', route: studio.route }, () => {
      mediaTextLoadRef.current?.controller.abort();
      const controller = new AbortController();
      mediaTextLoadRef.current = { controller, collabId };
      setDiscordTextStudio(studio);
      fetch(apiUrl(`/api/media-assets/${encodeURIComponent(asset.id)}/text`), { headers: { 'x-arc-token': authToken }, signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || 'Could not open this text file.');
          }
          return response.text();
        })
        .then((value) => {
          if (mediaTextLoadRef.current?.collabId !== collabId) return;
          setDiscordTextStudio((current) => current?.collabId === collabId
            ? { ...current, value, localDraft: value, loading: false }
            : current);
        })
        .catch((error) => {
          if (controller.signal.aborted || mediaTextLoadRef.current?.collabId !== collabId) return;
          setDiscordTextStudio((current) => current?.collabId === collabId
            ? { ...current, loading: false, loadError: error.message || 'Could not open this text file.' }
            : current);
        })
        .finally(() => {
          if (mediaTextLoadRef.current?.collabId === collabId) mediaTextLoadRef.current = null;
        });
    });
  };

  useEffect(() => {
    const pending = mediaTextLoadRef.current;
    if (pending && pending.collabId !== discordTextStudio?.collabId) {
      pending.controller.abort();
      mediaTextLoadRef.current = null;
    }
  }, [discordTextStudio?.collabId]);
  useEffect(() => () => mediaTextLoadRef.current?.controller.abort(), []);

  const deleteProjectMedia = async (asset) => {
    const response = await fetch(apiUrl(`/api/media-assets/${encodeURIComponent(asset.id)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not delete this file.');
    setMediaAssets((current) => current.filter((item) => item.id !== asset.id));
  };

  useEffect(() => {
    if (!isReady || !authToken) { setAppEmojis([]); setAppEmojisLoading(false); setAppEmojisCachedAt(0); return undefined; }
    let cachedEmojis = [];
    let cachedAt = 0;
    try {
      const cached = JSON.parse(readAppStorage(emojiCacheStorageKey) || 'null');
      const age = Date.now() - Number(cached?.cachedAt || 0);
      if (Array.isArray(cached?.emojis) && age >= 0 && age <= APP_EMOJI_CACHE_TTL) { cachedEmojis = cached.emojis; cachedAt = Number(cached.cachedAt); }
      else if (cached) removeAppStorage(emojiCacheStorageKey);
    } catch { removeAppStorage(emojiCacheStorageKey); }
    setAppEmojis(cachedEmojis);
    setAppEmojisCachedAt(cachedAt);
    if (!projectHasBotToken || !networkOnline || (Number(botMetrics?.rateLimitedUntil) || 0) > Date.now()) { setAppEmojisLoading(false); return undefined; }
    let current = true;
    setAppEmojisLoading(true);
    fetch(apiUrl('/api/bot/emojis'), { headers: { 'x-arc-token': authToken } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load app emojis.');
        return Array.isArray(data.emojis) ? data.emojis : [];
      })
      .then((items) => {
        if (!current) return;
        const fetchedAt = Date.now();
        setAppEmojis(items);
        setAppEmojisCachedAt(fetchedAt);
        writeAppStorage(emojiCacheStorageKey, JSON.stringify({ cachedAt: fetchedAt, emojis: items }));
      })
      .catch(() => { if (current) setAppEmojis(cachedEmojis); })
      .finally(() => { if (current) setAppEmojisLoading(false); });
    return () => { current = false; };
  }, [authToken, activeProjectId, workspaceMode, workspaceRevision, networkOnline, emojiCacheStorageKey, botMetrics?.rateLimitedUntil, projectHasBotToken, isReady]);

  useEffect(() => {
    setHasEstablishedCollaboration(false);
    setCollaborationLatencyMs(null);
    if (!authToken) {
      setCollaborationSocketStatus('disconnected');
      setCollaborators([]);
      reconnectGraphBaseRef.current.clear();
      return undefined;
    }
    const wsUrl = studioWebSocketUrl();
    let active = true;
    let reconnectTimer;
    let initialConnectTimer;
    let heartbeatTimer;
    let socket;
    let reconnectAttempts = 0;
    let reconnectionTimeoutTimer = null;
    let registryRefreshPromise = null;
    let registryRefreshRequestVersion = 0;
    const RECONNECTION_TIMEOUT_MS = 150_000;

    const triggerDisconnectKickout = () => {
      if (!active) return;
      active = false;
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(initialConnectTimer);
      window.clearInterval(heartbeatTimer);
      if (reconnectionTimeoutTimer) {
        window.clearTimeout(reconnectionTimeoutTimer);
        reconnectionTimeoutTimer = null;
      }
      if (socket) {
        try { socket.close(4000, 'Reconnection timed out'); } catch {}
        socket = null;
      }
      setWorkspaceError("You've been disconnected from the workspace.");
      arcEvents.emit('toast:notify', {
        id: 'arc-disconnect-timeout',
        title: 'Disconnected',
        message: "You've been disconnected from the workspace.",
        type: 'error',
        duration: 8000
      });
      forceSignOutRef.current?.();
    };

    const startReconnectionTimeout = () => {
      if (!active || reconnectionTimeoutTimer) return;
      reconnectionTimeoutTimer = window.setTimeout(triggerDisconnectKickout, RECONNECTION_TIMEOUT_MS);
    };

    const clearReconnectionTimeout = () => {
      if (reconnectionTimeoutTimer) {
        window.clearTimeout(reconnectionTimeoutTimer);
        reconnectionTimeoutTimer = null;
      }
    };

    const refreshNodeRegistry = (expectedRevision = '') => {
      if (expectedRevision && expectedRevision === nodeRegistryRevisionRef.current && !registryRefreshPromise) return Promise.resolve();
      registryRefreshRequestVersion += 1;
      if (registryRefreshPromise) return registryRefreshPromise;
      registryRefreshPromise = (async () => {
        let completedRequestVersion = 0;
        do {
          completedRequestVersion = registryRefreshRequestVersion;
          const [pluginsResponse, registryResponse] = await Promise.all([
            fetch(apiUrl('/api/plugins/installed'), { headers: { 'x-arc-token': authToken }, cache: 'no-store' }),
            fetch(apiUrl('/api/nodes/registry'), { headers: { 'x-arc-token': authToken }, cache: 'no-store' })
          ]);
          if (!pluginsResponse.ok || !registryResponse.ok) throw new Error('Could not refresh the workspace node catalog.');
          const [pluginsData, registry] = await Promise.all([pluginsResponse.json(), registryResponse.json()]);
          const definitions = getNodeRegistryDefinitions(registry);
          if (!definitions || typeof registry.registryRevision !== 'string') throw new Error('The workspace returned an invalid node catalog.');
          const installed = Array.isArray(pluginsData.plugins) ? pluginsData.plugins : [];
          setWorkspaceNodeDefinitions(definitions, registry.categories);
          setFailedWorkspaceNodeTypes(new Set(Array.isArray(registry.failedNodeTypes) ? registry.failedNodeTypes : []));
          installedPluginsRef.current = installed;
          setInstalledPlugins(installed);
          registerPluginNodeDefinitions(installed);
          setSupportedWorkspaceNodeTypes(new Set(definitions.map((definition) => definition.type)));
          nodeRegistryRevisionRef.current = registry.registryRevision;
          setPluginDefinitionsRevision((revision) => revision + 1);
        } while (completedRequestVersion !== registryRefreshRequestVersion);
      })().finally(() => { registryRefreshPromise = null; });
      return registryRefreshPromise;
    };

    const handleRegistryRefreshFailure = (error, currentSocket) => {
      if (!active) return;
      setWorkspaceNodeDefinitions(null);
      setSupportedWorkspaceNodeTypes(new Set());
      setFailedWorkspaceNodeTypes(new Set());
      installedPluginsRef.current = [];
      setInstalledPlugins([]);
      registerPluginNodeDefinitions([]);
      setPluginDefinitionsRevision((revision) => revision + 1);
      setCollaborationSocketStatus('reconnecting');
      startReconnectionTimeout();
      arcEvents.emit('toast:notify', { title: 'Node catalog refresh failed', message: error?.message || 'Reconnect to load the latest node catalog.', type: 'error', duration: 9000 });
      if (currentSocket?.readyState === WebSocket.OPEN) currentSocket.close(4000, 'Node catalog refresh failed.');
    };

    const scheduleReconnect = () => {
      startReconnectionTimeout();
      if (!active || reconnectTimer) return;
      setCollaborationSocketStatus('reconnecting');
      if (navigator.onLine === false) return;
      const baseDelay = Math.min(30_000, 1000 * (2 ** Math.min(reconnectAttempts, 5)));
      reconnectAttempts += 1;
      const delay = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };
    const connect = () => {
      if (!active) return;
      if (socket && [WebSocket.CONNECTING, WebSocket.OPEN, WebSocket.CLOSING].includes(socket.readyState)) return;
      if (navigator.onLine === false) {
        setCollaborationSocketStatus('reconnecting');
        startReconnectionTimeout();
        return;
      }
      collaborationClientIdRef.current = globalThis.crypto?.randomUUID?.() || `arc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setCollaborationSocketStatus(reconnectAttempts ? 'reconnecting' : 'connecting');
      setCollaborationLatencyMs(null);
      setCollaborationConnectionFlaky(false);
      collaborationMotionSendIntervalRef.current = COLLABORATION_ACTION_BATCH_MS;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        startReconnectionTimeout();
        scheduleReconnect();
        return;
      }
      const currentSocket = socket;
      wsRef.current = currentSocket;
      let lastPongAt = Date.now();
      let pingSequence = 0;
      let pendingPing = null;
      let missedPongs = 0;
      let consecutiveBadSamples = 0;
      let consecutiveGoodSamples = 0;
      let previousRtt = null;
      const rttSamples = [];
      const recordConnectionSample = (rtt, missed = false) => {
        if (Number.isFinite(rtt)) {
          rttSamples.push(rtt);
          if (rttSamples.length > 5) rttSamples.shift();
          setCollaborationLatencyMs(Math.min(MAX_EXTERNAL_WORKSPACE_LATENCY_MS, Math.max(0, Math.round(rtt))));
        }
        const averageRtt = rttSamples.length ? rttSamples.reduce((total, value) => total + value, 0) / rttSamples.length : 0;
        const jitter = Number.isFinite(rtt) && Number.isFinite(previousRtt) ? Math.abs(rtt - previousRtt) : 0;
        if (Number.isFinite(rtt)) previousRtt = rtt;
        const congested = currentSocket.readyState === WebSocket.OPEN && currentSocket.bufferedAmount >= 32 * 1024;
        const isBad = missed || congested || averageRtt >= 350 || jitter >= 180;
        collaborationMotionSendIntervalRef.current = missed || congested || averageRtt >= 350 || jitter >= 180
          ? 50
          : averageRtt >= 180 || jitter >= 70 ? 50 : COLLABORATION_ACTION_BATCH_MS;
        if (isBad) {
          consecutiveBadSamples += 1;
          consecutiveGoodSamples = 0;
          if (consecutiveBadSamples >= 2 || missedPongs >= 2) setCollaborationConnectionFlaky(true);
        } else {
          consecutiveGoodSamples += 1;
          consecutiveBadSamples = 0;
          if (consecutiveGoodSamples >= 3) setCollaborationConnectionFlaky(false);
        }
      };
      currentSocket.onopen = () => {
        if (currentSocket.readyState === WebSocket.OPEN) {
          collaborationPresenceRef.current = { projectId: '', graphId: '' };
          currentSocket.send(JSON.stringify({
            type: 'AUTH', protocolVersion: CLIENT_PROTOCOL_VERSION, token: authToken, clientVersion: studioPackage.version,
            windowId: window.__ARC_STUDIO_CONFIG__?.windowId || '',
            projectId: activeProjectIdRef.current || window.__ARC_STUDIO_CONFIG__?.startupProjectId || '',
            nodeSchemaVersion: NODE_SCHEMA_VERSION,
            nodeRegistryProtocolVersion: NODE_REGISTRY_PROTOCOL_VERSION,
            nodeRegistryFeatures: SUPPORTED_NODE_REGISTRY_FEATURES,
            clientIdentity: {
              product: 'arc-studio', protocolVersion: CLIENT_PROTOCOL_VERSION, version: studioPackage.version,
              nodeSchemaVersion: NODE_SCHEMA_VERSION,
              nodeRegistryProtocolVersion: NODE_REGISTRY_PROTOCOL_VERSION,
              nodeRegistryFeatures: SUPPORTED_NODE_REGISTRY_FEATURES
            }
          }));
          heartbeatTimer = window.setInterval(() => {
            if (currentSocket.readyState !== WebSocket.OPEN) return;
            if (document.visibilityState !== 'visible') { pendingPing = null; return; }
            if (Date.now() - lastPongAt > 45000) { currentSocket.close(); return; }
            if (pendingPing && performance.now() - pendingPing.sentAt > 12_000) {
              pendingPing = null;
              missedPongs += 1;
              recordConnectionSample(null, true);
              if (missedPongs >= 2) { currentSocket.close(4000, 'Collaboration heartbeat missed'); return; }
            }
            if (!pendingPing && document.visibilityState === 'visible') {
              const id = ++pingSequence;
              pendingPing = { id, sentAt: performance.now() };
              currentSocket.send(JSON.stringify({ type: 'PING', pingId: id, clientSentAt: pendingPing.sentAt }));
            }
          }, 5000);
          let lastActivitySentAt = 0;
          const reportActivity = () => {
            const now = Date.now();
            if (now - lastActivitySentAt < 15000 || currentSocket.readyState !== WebSocket.OPEN) return;
            lastActivitySentAt = now;
            currentSocket.send(JSON.stringify({ type: 'USER_ACTIVITY' }));
          };
          const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
          activityEvents.forEach((name) => window.addEventListener(name, reportActivity, { passive: true, capture: true }));
          const reportVisibility = () => {
            if (document.visibilityState !== 'visible') return;
            pendingPing = null;
            lastPongAt = Date.now();
            reportActivity();
          };
          document.addEventListener('visibilitychange', reportVisibility);
          currentSocket.addEventListener('close', () => {
            activityEvents.forEach((name) => window.removeEventListener(name, reportActivity, true));
            document.removeEventListener('visibilitychange', reportVisibility);
          }, { once: true });
        }
      };
      currentSocket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'PROBLEM') {
            const problem = msg.payload || {};
            if (problem.code === 'CLIENT_VERSION_BLOCKED') {
              setMinimumRequiredClientVersion(String(problem.minimumVersion || 'a newer ARC Studio version'));
              setCollaborationSocketStatus('incompatible');
              arcEvents.emit('toast:notify', { title: problem.title || 'ARC Studio update required', message: problem.detail || `This workspace requires version ${problem.minimumVersion || 'newer'} or newer.`, type: 'error', duration: 15000 });
            } else if (problem.code === 'NODE_REGISTRY_INCOMPATIBLE') {
              setCollaborationSocketStatus('incompatible');
              arcEvents.emit('toast:notify', { title: problem.title || 'Node registry update required', message: problem.detail || 'Update ARC Studio to a compatible build.', type: 'error', duration: 15000 });
            } else if (problem.code === 'CLIENT_PROTOCOL_INCOMPATIBLE') {
              setCollaborationSocketStatus('incompatible');
              arcEvents.emit('toast:notify', { title: problem.title || 'Client protocol update required', message: problem.detail || 'Update ARC Studio to a compatible build.', type: 'error', duration: 15000 });
            } else if (problem.code === 'CLIENT_NOT_ALLOWED') {
              setCollaborationSocketStatus('blocked');
              arcEvents.emit('toast:notify', { title: problem.title || 'Client not allowed', message: problem.detail || 'The workspace owner has disabled unknown clients.', type: 'error', duration: 15000 });
            } else if (problem.code === 'COLLABORATOR_LIMIT_REACHED') {
              setCollaborationSocketStatus('blocked');
              arcEvents.emit('toast:notify', { title: problem.title || 'Workspace is full', message: problem.detail || 'The workspace has reached its real-time collaborator limit.', type: 'error', duration: 15000 });
            } else {
              arcEvents.emit('toast:notify', { title: problem.title || 'Workspace request failed', message: problem.detail || 'The workspace could not complete the request.', type: 'error', duration: 7000 });
              return;
            }
            active = false;
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
            currentSocket.close(1008, 'Workspace protocol problem.');
            return;
          }
          if (msg.type === 'NODE_REGISTRY_UPDATED') {
            void refreshNodeRegistry(String(msg.payload?.registryRevision || '')).catch((error) => handleRegistryRefreshFailure(error, currentSocket));
            return;
          }
          if (msg.type === 'CLIENT_VERSION_BLOCKED') {
            setMinimumRequiredClientVersion(String(msg.payload?.minimumVersion || 'a newer ARC Studio version'));
            setCollaborationSocketStatus('incompatible');
            arcEvents.emit('toast:notify', {
              title: 'ARC Studio update required',
              message: `This workspace requires version ${msg.payload?.minimumVersion || 'newer'} or newer.`,
              type: 'error',
              duration: 15000
            });
            active = false;
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
            currentSocket.close(1008, 'Client update required.');
          } else if (msg.type === 'NODE_SCHEMA_BLOCKED') {
            const requiredVersion = String(msg.payload?.minimumVersion || 'a newer ARC Studio version');
            setMinimumRequiredClientVersion(requiredVersion);
            setCollaborationSocketStatus('incompatible');
            arcEvents.emit('toast:notify', { title: 'ARC Studio update required', message: `This workspace requires node schema ${msg.payload?.requiredSchemaVersion || 'a newer version'}. Update ARC Studio to a compatible build.`, type: 'error', duration: 15000 });
            active = false;
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
            currentSocket.close(1008, 'Client schema update required.');
          } else if (msg.type === 'CLIENT_NOT_ALLOWED') {
            setCollaborationSocketStatus('blocked');
            arcEvents.emit('toast:notify', { title: 'Client not allowed', message: msg.payload?.message || 'The workspace owner has disabled unknown clients.', type: 'error', duration: 15000 });
            active = false;
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
            currentSocket.close(1008, 'Client not allowed.');
          } else if (msg.type === 'PONG') {
            lastPongAt = Date.now();
            if (document.visibilityState !== 'visible') { pendingPing = null; return; }
            const sample = pendingPing;
            if (sample && (msg.pingId === undefined || msg.pingId === sample.id)) {
              const rtt = Math.max(0, performance.now() - sample.sentAt);
              pendingPing = null;
              missedPongs = 0;
              recordConnectionSample(rtt);
            }
            return;
          }
          if (msg.type === 'SESSION_REPLACEMENT_PENDING') {
            arcEvents.emit('toast:notify', { id: 'arc-session-replacement', title: 'Session change', message: "You'll be logged out in 5 seconds.", type: 'info', loading: true, persistent: true });
            return;
          }
          if (msg.type === 'SESSION_REPLACED') {
            arcEvents.emit('toast:notify', { id: 'arc-session-replacement', title: 'Signed out', message: 'This account was signed in elsewhere.', type: 'warning', duration: 3200 });
            forceSignOutRef.current?.();
            return;
          }
          if (msg.type === 'SESSION_EXPIRED') {
            active = false;
            window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
            forceSignOutRef.current?.();
            return;
          }
          if (msg.type === 'USER_PERMISSIONS_UPDATED') {
            const updatedUser = msg.payload?.user;
            if (updatedUser?.id) setCurrentUser((current) => current?.id === updatedUser.id ? { ...current, ...updatedUser } : current);
            return;
          }
          if (msg.type === 'USER_PROFILE_UPDATED') {
            const updatedUser = msg.payload?.user;
            if (updatedUser?.id) setCurrentUser((current) => current?.id === updatedUser.id ? { ...current, ...updatedUser } : current);
            return;
          }
          if (msg.type === 'SESSION_REVOKED') {
            arcEvents.emit('toast:notify', { id: 'arc-session-revoked', title: 'Signed out', message: 'A workspace administrator ended this session.', type: 'warning', duration: 5000 });
            forceSignOutRef.current?.();
            return;
          }
          if (msg.type === 'SESSION_IDLE_EXPIRED') {
            arcEvents.emit('toast:notify', { id: 'arc-session-idle', title: 'Signed out', message: 'You were signed out after being idle.', type: 'info', duration: 5000 });
            forceSignOutRef.current?.();
            return;
          }
          if (msg.type === 'INIT_STATE') {
            clearReconnectionTimeout();
            if (typeof msg.payload.collaboratorColor === 'string') {
              setCurrentUser((current) => current ? { ...current, color: msg.payload.collaboratorColor } : current);
            }
            const announcedRegistryRevision = String(msg.payload.nodeRegistryRevision || '');
            const registryNeedsRefresh = Boolean(announcedRegistryRevision && announcedRegistryRevision !== nodeRegistryRevisionRef.current);
            if (!registryNeedsRefresh && announcedRegistryRevision) nodeRegistryRevisionRef.current = announcedRegistryRevision;
            setMinimumRequiredClientVersion('');
            if (!desktopMode && typeof msg.payload.version === 'string' && msg.payload.version.trim()) setStudioVersion(msg.payload.version.trim());
            if (registryNeedsRefresh) {
              setCollaborationSocketStatus('reconnecting');
              void refreshNodeRegistry(announcedRegistryRevision)
                .then(() => { if (active && currentSocket.readyState === WebSocket.OPEN) setCollaborationSocketStatus('connected'); })
                .catch((error) => handleRegistryRefreshFailure(error, currentSocket));
            } else setCollaborationSocketStatus('connected');
            reconnectAttempts = 0;
            setTransientCanvasMotionSupported(msg.payload.collaborationFeatures?.transientCanvasMotion === true);
            setProjectLastSeen(msg.payload.projectLastSeen && typeof msg.payload.projectLastSeen === 'object' ? msg.payload.projectLastSeen : {});
            window.clearTimeout(collaborationActionTimerRef.current);
            collaborationActionTimerRef.current = null;
            pendingCollaborationActionRef.current.clear();
            latestRemoteCollaborationRevisionRef.current.clear();
            localCanvasMotionRoomRef.current = '';
            setRemoteCollaborationActions([]);
            setNoteEditLockState({ roomKey: '', locks: {} });
            setNodeMoveLockState({ roomKey: '', locks: {} });
            liveGraphRevisionRef.current.clear();
            liveGraphReadyRef.current.clear();
            graphPatchSupportRef.current.clear();
            lastLiveGraphSentRef.current.clear();
            pendingLiveGraphRef.current.clear();
            for (const timer of liveGraphSendTimersRef.current.values()) window.clearTimeout(timer);
            liveGraphSendTimersRef.current.clear();
            setSocketReadyRevision((revision) => revision + 1);
            if (Array.isArray(msg.payload.projectVariables) && !projectVariablesSavePendingFor(msg.payload.projects?.activeProjectId || activeProjectIdRef.current)) setProjectVariables(msg.payload.projectVariables);
            if (msg.payload.projects) {
              const nextProjects = Array.isArray(msg.payload.projects.projects) ? msg.payload.projects.projects : [];
              setProjects(nextProjects);
              setMaxProjects(localDesktopWorkspace ? null : msg.payload.projects.maxProjects === undefined ? 10 : msg.payload.projects.maxProjects);
              setActiveProjectId(msg.payload.projects.activeProjectId || '');
              setNeedsProjectOnboarding(nextProjects.length === 0 || nextProjects.some((project) => project.id === msg.payload.projects.activeProjectId && project.pendingStarterChoice));
            }
            setBotStatus(msg.payload.botStatus || 'DISCONNECTED');
            setBotMetrics(msg.payload.botMetrics || { latencyMs: null, averageLatencyMs: null, jitterMs: null, rateLimitedUntil: 0, rateLimitScope: null });
            setBotProfile(msg.payload.botProfile || null);
            setDiscordAuthWarning(msg.payload.discordAuthWarning || null);
            setLogs(msg.payload.logs || []);
            if (msg.payload.graphLibrary) {
              setGraphTemplates(msg.payload.graphLibrary.templates || []);
              setGraphSnapshots(msg.payload.graphLibrary.snapshots || []);
              setDefaultGraphId(msg.payload.graphLibrary.defaultGraphId ?? '');
            }
            if (Array.isArray(msg.payload.graphs)) {
              const graphs = msg.payload.graphs.map(migrateFunctionGraphEntry);
              const bases = new Map(graphs.map((graph) => [graph.id, reconnectGraphBaseRef.current.get(graph.id) || snapshotGraph(graph)]));
              liveGraphBaseRef.current = bases;
              liveGraphRevisionRef.current.clear();
              setSavedGraphs(graphs);
              if (!graphsHydratedRef.current) {
                graphsHydratedRef.current = true;
                setWorkspaceHydrated(true);
                const projectId = msg.payload.projects?.activeProjectId || '';
                let opened = [];
                let preferredId = null;
                if (localDesktopWorkspace) {
                  let storedIds = null;
                  try {
                    const scopedKey = projectId ? `arc_project_${projectId}_arc_open_graph_ids` : 'arc_open_graph_ids';
                    let rawIds = readAppStorage(scopedKey);
                    if (rawIds === null && projectId) {
                      rawIds = readAppStorage('arc_open_graph_ids');
                      if (rawIds !== null) writeAppStorage(scopedKey, rawIds);
                    }
                    if (rawIds !== null) {
                      const parsed = JSON.parse(rawIds);
                      storedIds = Array.isArray(parsed) ? parsed : [];
                    }
                  } catch { storedIds = []; }
                  const savedById = new Map(graphs.map((graph) => [graph.id, graph]));
                  opened = (storedIds === null ? graphs : storedIds.map((id) => savedById.get(id)).filter(Boolean)).slice(0, MAX_OPEN_GRAPH_TABS);
                  preferredId = projectId
                    ? safeStorageGet(`arc_project_${projectId}_arc_active_graph_id`, '')
                    : safeStorageGet('arc_active_graph_id', '');
                  if (!opened.some((graph) => graph.id === preferredId)) preferredId = opened[0]?.id || null;
                } else {
                  projectTabStartupPendingRef.current = true;
                  projectTabSafeRestorePendingRef.current = true;
                  projectTabSafeRestoreProjectRef.current = projectId;
                  projectTabStartupBaselineRef.current = new Set();
                }
                setTabs(opened);
                setActiveTabId(preferredId);
              }
            }
          } else if (msg.type === 'GRAPH_LIBRARY_UPDATED' && msg.payload) {
            if (Array.isArray(msg.payload.templates)) setGraphTemplates(msg.payload.templates);
            if (Array.isArray(msg.payload.snapshots)) setGraphSnapshots(msg.payload.snapshots);
            if (typeof msg.payload.defaultGraphId === 'string') setDefaultGraphId(msg.payload.defaultGraphId);
          } else if (msg.type === 'PROJECTS_UPDATED') {
            const payload = msg.payload || {};
            const nextProjects = Array.isArray(payload.projects) ? payload.projects : [];
            setProjects(nextProjects);
            setMaxProjects(localDesktopWorkspace ? null : payload.maxProjects === undefined ? 10 : payload.maxProjects);
            setNeedsProjectOnboarding(nextProjects.length === 0 || nextProjects.some((project) => project.id === payload.activeProjectId && project.pendingStarterChoice));
          } else if (msg.type === 'PROJECT_CHANGED') {
            const payload = msg.payload || {};
            const nextProjects = Array.isArray(payload.projects) ? payload.projects : [];
            const nextProjectId = payload.activeProjectId || '';
            activeProjectIdRef.current = nextProjectId;
            setProjects(nextProjects);
            setMaxProjects(localDesktopWorkspace ? null : payload.maxProjects === undefined ? 10 : payload.maxProjects);
            setActiveProjectId(nextProjectId);
            setNeedsProjectOnboarding(nextProjects.length === 0 || nextProjects.some((project) => project.id === nextProjectId && project.pendingStarterChoice));
            if (!projectVariablesSavePendingFor(nextProjectId)) setProjectVariables(Array.isArray(payload.projectVariables) ? payload.projectVariables : []);
            const projectGraphs = (Array.isArray(payload.graphs) ? payload.graphs : []).map(migrateFunctionGraphEntry);
            reconnectGraphBaseRef.current.clear();
            liveGraphBaseRef.current = new Map(projectGraphs.map((graph) => [graph.id, snapshotGraph(graph)]));
            liveGraphRevisionRef.current.clear();
            graphPatchSupportRef.current.clear();
            lastLiveGraphSentRef.current.clear();
            pendingLiveGraphRef.current.clear();
            setSavedGraphs(projectGraphs);
            setGraphTemplates(payload.graphLibrary?.templates || []);
            setGraphSnapshots(payload.graphLibrary?.snapshots || []);
            setDefaultGraphId(payload.graphLibrary?.defaultGraphId ?? '');
            setBotProfile(payload.botProfile || null);
            setDiscordAuthWarning(payload.discordAuthWarning || null);
            setBotStatus('DISCONNECTED');
            setTabs([]);
            setActiveTabId(null);
            if (!localDesktopWorkspace) {
              projectTabStartupPendingRef.current = true;
              projectTabSafeRestorePendingRef.current = true;
              projectTabSafeRestoreProjectRef.current = nextProjectId;
              projectTabStartupBaselineRef.current = new Set();
            }
            historyRef.current.clear();
            graphsHydratedRef.current = true;
            setWorkspaceHydrated(true);
            if (localDesktopWorkspace) {
              const graphs = (Array.isArray(payload.graphs) ? payload.graphs : []).map(migrateFunctionGraphEntry);
              const byId = new Map(graphs.map((graph) => [graph.id, graph]));
              let ids = [];
              try { ids = JSON.parse(safeStorageGet(`arc_project_${nextProjectId}_arc_open_graph_ids`, '[]')); } catch {}
              const opened = (Array.isArray(ids) ? ids.map((id) => byId.get(id)).filter(Boolean) : []).slice(0, MAX_OPEN_GRAPH_TABS);
              setTabs(opened);
              const preferred = safeStorageGet(`arc_project_${nextProjectId}_arc_active_graph_id`, '');
              setActiveTabId(opened.some((graph) => graph.id === preferred) ? preferred : opened[0]?.id || null);
            } else {
              projectTabStartupPendingRef.current = true;
              projectTabSafeRestorePendingRef.current = true;
              projectTabSafeRestoreProjectRef.current = nextProjectId;
              projectTabStartupBaselineRef.current = new Set();
              setTabs([]);
              setActiveTabId(null);
            }
            setWorkspaceRevision((revision) => revision + 1);
          } else if (msg.type === 'PROJECT_VARIABLES_UPDATED') {
            if (!isProjectVariableUpdateForActiveProject(msg.payload, activeProjectIdRef.current)) return;
            if (projectVariablesSavePendingFor(msg.payload.projectId)) return;
            setProjectVariables(Array.isArray(msg.payload.variables) ? msg.payload.variables : []);
          } else if (msg.type === 'STUDIO_LOCKS_UPDATED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || payload.graphId !== activeTabIdRef.current) return;
            const prefix = studioLockRoomPrefix(payload.projectId, payload.graphId);
            setStudioLocks((current) => {
              const next = Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix)));
              for (const lock of Array.isArray(payload.locks) ? payload.locks : []) {
                if (lock?.locked === true && typeof lock.studioId === 'string') next[studioLockKey(payload.projectId, payload.graphId, lock.studioId)] = lock;
              }
              return next;
            });
          } else if (msg.type === 'STUDIO_LOCK_UPDATED') {
            const lock = msg.payload || {};
            if (lock.projectId !== activeProjectIdRef.current || lock.graphId !== activeTabIdRef.current || typeof lock.studioId !== 'string') return;
            const key = studioLockKey(lock.projectId, lock.graphId, lock.studioId);
            setStudioLocks((current) => {
              const next = { ...current };
              if (lock.locked === true) next[key] = lock;
              else delete next[key];
              return next;
            });
          } else if (msg.type === 'STUDIO_LOCK_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || payload.graphId !== activeTabIdRef.current || typeof payload.studioId !== 'string') return;
            const key = studioLockKey(payload.projectId, payload.graphId, payload.studioId);
            setStudioLocks((current) => {
              const next = { ...current };
              if (payload.lock?.locked === true) next[key] = payload.lock;
              else delete next[key];
              return next;
            });
            arcEvents.emit('toast:notify', { title: 'Shared lock not changed', message: payload.message || 'The workspace could not change this shared lock.', type: 'warning' });
          } else if (msg.type === 'STUDIO_DRAFT_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId === activeProjectIdRef.current && payload.graphId === activeTabIdRef.current) {
              arcEvents.emit('toast:notify', { title: 'Studio is locked', message: payload.message || 'Your changes were not shared because this studio is locked.', type: 'warning' });
            }
          } else if (msg.type === 'NOTE_EDIT_LOCKS_UPDATED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || payload.graphId !== activeTabIdRef.current) return;
            const locks = Object.fromEntries((Array.isArray(payload.locks) ? payload.locks : []).filter((lock) => lock && typeof lock.noteId === 'string').map((lock) => [lock.noteId, lock]));
            setNoteEditLockState({ roomKey: `${payload.projectId}:${payload.graphId}`, locks });
          } else if (msg.type === 'NODE_MOVE_LOCKS_UPDATED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || payload.graphId !== activeTabIdRef.current) return;
            const locks = Object.fromEntries((Array.isArray(payload.locks) ? payload.locks : []).filter((lock) => lock && typeof lock.nodeId === 'string').map((lock) => [lock.nodeId, lock]));
            setNodeMoveLockState({ roomKey: `${payload.projectId}:${payload.graphId}`, locks });
          } else if (msg.type === 'NODE_MOVE_LOCK_RESULT') {
            const payload = msg.payload || {};
            const pending = pendingNodeMoveLockRequestsRef.current.get(payload.requestId);
            if (!pending) return;
            window.clearTimeout(pending.timer);
            pendingNodeMoveLockRequestsRef.current.delete(payload.requestId);
            const granted = payload.granted === true
              && payload.projectId === pending.projectId
              && payload.graphId === pending.graphId;
            pending.resolve({ granted, message: typeof payload.message === 'string' ? payload.message : '' });
          } else if (msg.type === 'GRAPH_NODE_MOVE_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId === activeProjectIdRef.current && payload.graphId === activeTabIdRef.current) {
              arcEvents.emit('toast:notify', { title: 'Node movement was not shared', message: payload.message || 'Another collaborator is moving this node.', type: 'warning' });
            }
          } else if (msg.type === 'NOTE_EDIT_LOCK_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId === activeProjectIdRef.current && payload.graphId === activeTabIdRef.current) {
              arcEvents.emit('toast:notify', { title: 'Note edit unavailable', message: payload.message || 'This note is no longer available.', type: 'warning' });
            }
          } else if (msg.type === 'NOTE_EDIT_LOCK_LOST' || msg.type === 'NOTE_EDIT_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || typeof payload.noteId !== 'string') return;
            setTabs((previous) => previous.map((tab) => {
              if (tab.id !== payload.graphId) return tab;
              const notes = Array.isArray(tab.notes) ? tab.notes : [];
              const nextNotes = payload.note && payload.note.id === payload.noteId
                ? (notes.some((note) => note.id === payload.noteId) ? notes.map((note) => note.id === payload.noteId ? payload.note : note) : [...notes, payload.note])
                : notes.filter((note) => note.id !== payload.noteId);
              const next = { ...tab, notes: nextNotes };
              const saved = savedGraphsRef.current.find((graph) => graph.id === tab.id);
              return { ...next, isDirty: saved ? !sameGraphContent(next, saved) : true };
            }));
            if (msg.type === 'NOTE_EDIT_LOCK_LOST') {
              arcEvents.emit('toast:notify', { title: 'Note edit lock expired', message: 'The shared note was restored before editing continued.', type: 'warning' });
            } else {
              const key = `${payload.graphId}:${payload.noteId}`;
              if (!noteEditConflictToastRef.current.has(key)) {
                noteEditConflictToastRef.current.add(key);
                arcEvents.emit('toast:notify', { title: 'Note edit was not shared', message: 'This note is being edited by another collaborator. The shared note text has been restored.', type: 'warning' });
              }
            }
          } else if (msg.type === 'GRAPH_STATE_SYNC' && msg.payload?.graphId) {
            const payload = msg.payload;
            if (payload.projectId !== activeProjectIdRef.current) return;
            if (deletedGraphsRef.current.has(`${payload.projectId}:${payload.graphId}`)) return;
            graphPatchSupportRef.current.set(payload.graphId, payload.patchSupported === true);
            liveGraphReadyRef.current.add(`${payload.projectId}:${payload.graphId}`);
            setLiveSyncRevision((revision) => revision + 1);
            if (!payload.graph?.id) return;
            const incoming = scrubStoredSecretDrafts(payload.graph, payload.graph);
            if (payload.graphId !== incoming.id) return;
            if (Array.isArray(incoming.arrows)) {
              const lockedArrowIds = new Set(incoming.arrows.filter((arrow) => arrow?.locked).map((arrow) => arrow.id));
              if (lockedArrowIds.size) setTransientCanvasArrows((previous) => previous.filter((arrow) => !lockedArrowIds.has(arrow.id)));
            }
            const previousRevision = liveGraphRevisionRef.current.get(incoming.id) || 0;
            const reconnectBase = reconnectGraphBaseRef.current.get(incoming.id);
            const pending = pendingLiveGraphRef.current.get(incoming.id);
            const isOwnUpdate = payload.clientId === collaborationClientIdRef.current && pending?.syncId === payload.syncId;
            const incomingRevision = Number(payload.revision);
            if (incomingRevision <= previousRevision && liveGraphBaseRef.current.has(incoming.id) && !isOwnUpdate && !payload.resync && !reconnectBase) return;
            liveGraphRevisionRef.current.set(incoming.id, Number.isInteger(incomingRevision) && incomingRevision >= 0 ? incomingRevision : previousRevision + 1);
            if (Array.isArray(incoming.nodes) || Array.isArray(incoming.notes)) {
              const nodePositions = new Map((incoming.nodes || []).map((node) => [node.id, node]));
              const notePositions = new Map((incoming.notes || []).map((note) => [note.id, note]));
              const graphUpdatedAt = Number(payload.updatedAt) || 0;
              setRemoteCollaborationActions((previous) => previous.map((peer) => {
                if (peer.projectId !== payload.projectId || peer.graphId !== payload.graphId || !peer.action
                  || (payload.sourceUserId || payload.user?.id) !== peer.userId) return peer;
                const stateSupersedesPreview = graphUpdatedAt > 0 && graphUpdatedAt >= (Number(peer.updatedAt) || 0);
                let action = peer.action;
                if (Array.isArray(action.nodePositions)) {
                  const remaining = action.nodePositions.filter((position) => {
                    const synced = nodePositions.get(position.id);
                    return !synced || (!stateSupersedesPreview && (synced.x !== position.x || synced.y !== position.y));
                  });
                  action = { ...action, nodePositions: remaining };
                }
                if (Array.isArray(action.notePositions)) {
                  const remaining = action.notePositions.filter((position) => {
                    const synced = notePositions.get(position.id);
                    return !synced || (!stateSupersedesPreview && (synced.x !== position.x || synced.y !== position.y));
                  });
                  action = { ...action, notePositions: remaining };
                }
                return action === peer.action ? peer : { ...peer, action };
              }));
            }
            const base = scrubStoredSecretDrafts(reconnectBase || liveGraphBaseRef.current.get(incoming.id) || savedGraphsRef.current.find((item) => item.id === incoming.id) || incoming, incoming);
            const local = scrubStoredSecretDrafts(tabsRef.current.find((item) => item.id === incoming.id), incoming);
            const mergeBase = scrubStoredSecretDrafts(isOwnUpdate ? pending.graph : base, incoming);
            if (!localDesktopWorkspace && reconnectBase && local?.isDirty && !sameGraphContent(local, reconnectBase)
              && !sameGraphContent(incoming, reconnectBase) && !sameGraphContent(local, incoming)) {
              const recoveryGraph = { ...snapshotGraph(local), id: createEditorId('recovery'), name: `${local.name || 'Untitled graph'} recovery` };
              let storedRecoveryDrafts = [];
              try {
                const stored = JSON.parse(safeStorageGet(recoveryStorageKeyRef.current, '[]'));
                if (Array.isArray(stored)) storedRecoveryDrafts = stored;
              } catch {}
              recoveryDraftsRef.current = [...storedRecoveryDrafts.filter((entry) => entry?.graph?.id !== recoveryGraph.id), { graph: recoveryGraph, savedAt: Date.now(), localOnly: true }].slice(-MAX_OPEN_GRAPH_TABS);
              try { safeStorageSet(recoveryStorageKeyRef.current, JSON.stringify(recoveryDraftsRef.current)); } catch {}
              arcEvents.emit('toast:notify', { title: 'Disconnected draft preserved', message: 'A local recovery graph was kept while the latest shared graph loaded.', type: 'warning' });
            }
            if (isOwnUpdate || payload.resync) pendingLiveGraphRef.current.delete(incoming.id);
            setSlashCommandStudio((current) => {
              if (!current || current.graphId !== incoming.id) return current;
              const incomingNode = incoming.nodes?.find((node) => node.id === current.nodeId && node.type === 'event_slash_command');
              if (!incomingNode || !Array.isArray(incomingNode.data?.options)) return current;
              const remoteOptions = addSlashOptionEditorIds(incomingNode.data.options, current.nodeId);
              const baseOptions = slashCommandBaseRef.current.get(current.collabId) || current.options;
              const mergedOptions = mergeCollaborativeValue(baseOptions, current.options, remoteOptions);
              slashCommandBaseRef.current.set(current.collabId, remoteOptions);
              return { ...current, options: mergedOptions, sharedDraft: mergedOptions };
            });
            liveGraphBaseRef.current.set(incoming.id, snapshotGraph(incoming));
            reconnectGraphBaseRef.current.delete(incoming.id);
            lastLiveGraphSentRef.current.set(incoming.id, JSON.stringify(snapshotGraph(incoming)));
            if (incoming.id === activeTabIdRef.current && isOwnUpdate) {
              if (autoSavingDismissTimerRef.current) window.clearTimeout(autoSavingDismissTimerRef.current);
              autoSavingDismissTimerRef.current = window.setTimeout(() => setIsAutoSavingActiveGraph(false), 500);
            }
            setTabs((current) => current.map((tab) => {
              if (tab.id !== incoming.id) return tab;
              const latestLocal = scrubStoredSecretDrafts(tab, incoming);
              const merged = mergeGraphState(mergeBase, latestLocal || mergeBase, incoming);
              const saved = savedGraphsRef.current.find((item) => item.id === incoming.id);
              return { ...merged, isDirty: saved ? !sameGraphContent(merged, saved) : true };
            }));
          } else if (msg.type === 'GRAPH_NODE_MOVED' && msg.payload?.graphId) {
            const payload = msg.payload;
            if (payload.projectId !== activeProjectIdRef.current) return;
            const graphId = payload.graphId;
            const moved = new Map((Array.isArray(payload.positions) ? payload.positions : [])
              .filter((position) => position && typeof position.id === 'string' && Number.isFinite(position.x) && Number.isFinite(position.y))
              .map((position) => [position.id, position]));
            if (!moved.size) return;
            const revision = Number(payload.revision);
            if (Number.isInteger(revision) && revision > 0) {
              liveGraphRevisionRef.current.set(graphId, Math.max(revision, liveGraphRevisionRef.current.get(graphId) || 0));
            }
            const moveNodes = (graph) => graph && graph.id === graphId && Array.isArray(graph.nodes)
              ? { ...graph, nodes: graph.nodes.map((node) => moved.has(node.id) ? { ...node, x: moved.get(node.id).x, y: moved.get(node.id).y } : node) }
              : graph;
            const base = liveGraphBaseRef.current.get(graphId);
            if (base) liveGraphBaseRef.current.set(graphId, moveNodes(base));
            setTabs((current) => current.map((tab) => {
              if (tab.id !== graphId || tab.localRecoveryOnly || !Array.isArray(tab.nodes)) return tab;
              let changed = false;
              const nodes = tab.nodes.map((node) => {
                const position = moved.get(node.id);
                if (!position || node.x === position.x && node.y === position.y) return node;
                changed = true;
                return { ...node, x: position.x, y: position.y };
              });
              return changed ? { ...tab, nodes, isDirty: true } : tab;
            }));
          } else if (msg.type === 'GRAPH_AUTOSAVE_FAILED' && msg.payload?.graphId) {
            const payload = msg.payload;
            if (payload.projectId !== activeProjectIdRef.current) return;
            arcEvents.emit('toast:notify', { title: 'Workspace save delayed', message: payload.message || 'The workspace will retry saving this graph.', type: 'warning', id: `graph-autosave-${payload.graphId}` });
          } else if (msg.type === 'GRAPH_AUTOSAVED' && msg.payload?.graphId) {
            const payload = msg.payload;
            if (payload.projectId !== activeProjectIdRef.current) return;
            const graphId = payload.graphId;
            if (Number(payload.revision) !== liveGraphRevisionRef.current.get(graphId)) return;
            const persistedGraph = liveGraphBaseRef.current.get(graphId);
            if (!persistedGraph) return;
            const savedGraph = snapshotGraph(persistedGraph);
            setSavedGraphs((current) => [savedGraph, ...current.filter((graph) => graph.id !== graphId)]);
            setTabs((current) => current.map((tab) => {
              if (tab.id !== graphId || !sameGraphContent(tab, savedGraph)) return tab;
              remoteGraphConflictsRef.current.delete(graphId);
              return { ...savedGraph, isDirty: false };
            }));
            setSaveFeedback({ graphId, savedAt: Number(payload.savedAt) || Date.now() });
            if (graphId === activeTabIdRef.current) {
              if (autoSavingDismissTimerRef.current) window.clearTimeout(autoSavingDismissTimerRef.current);
              autoSavingDismissTimerRef.current = window.setTimeout(() => setIsAutoSavingActiveGraph(false), 500);
            }
          } else if (msg.type === 'GRAPH_STATE_ACK' && msg.payload?.graphId) {
            const pending = pendingLiveGraphRef.current.get(msg.payload.graphId);
            if (pending?.syncId === msg.payload.syncId && pending?.clientId === collaborationClientIdRef.current) {
              lastLiveGraphSentRef.current.set(msg.payload.graphId, pending.serialized);
              pendingLiveGraphRef.current.delete(msg.payload.graphId);
              liveGraphRevisionRef.current.set(msg.payload.graphId, Number(msg.payload.revision) || liveGraphRevisionRef.current.get(msg.payload.graphId) || 0);
              setLiveSyncRevision((revision) => revision + 1);
              rejectedLiveGraphToastRef.current.delete(msg.payload.graphId);
              if (msg.payload.graphId === activeTabIdRef.current) {
                if (autoSavingDismissTimerRef.current) window.clearTimeout(autoSavingDismissTimerRef.current);
                autoSavingDismissTimerRef.current = window.setTimeout(() => setIsAutoSavingActiveGraph(false), 500);
              }
            }
          } else if (msg.type === 'GRAPH_STATE_REJECTED') {
            const graphId = msg.payload?.graphId;
            const pending = graphId ? pendingLiveGraphRef.current.get(graphId) : null;
            if (graphId) {
              pendingLiveGraphRef.current.delete(graphId);
              if (pending) lastLiveGraphSentRef.current.set(graphId, pending.serialized);
              setTabs((current) => current.map((tab) => tab.id === graphId
                ? scrubRejectedSecretDrafts(tab)
                : tab));
              setLiveSyncRevision((revision) => revision + 1);
            }
            if (!graphId || !rejectedLiveGraphToastRef.current.has(graphId)) {
              if (graphId) rejectedLiveGraphToastRef.current.add(graphId);
              arcEvents.emit('toast:notify', { title: 'Live edit not shared', message: msg.payload?.message || 'This workspace did not accept the graph update. Check your graph edit permissions and connection.', type: 'warning' });
            }
          } else if (msg.type === 'GRAPH_DELETED') {
            const payload = msg.payload || {};
            const graphId = payload.graphId;
            if (payload.projectId !== activeProjectIdRef.current || typeof graphId !== 'string') return;
            const graphKey = `${payload.projectId}:${graphId}`;
            if (deletedGraphsRef.current.has(graphKey)) return;
            deletedGraphsRef.current.add(graphKey);
            remoteProjectTabGraphsRef.current.delete(graphKey);
            liveGraphBaseRef.current.delete(graphId);
            reconnectGraphBaseRef.current.delete(graphId);
            liveGraphRevisionRef.current.delete(graphId);
            graphPatchSupportRef.current.delete(graphId);
            lastLiveGraphSentRef.current.delete(graphId);
            pendingLiveGraphRef.current.delete(graphId);
            remoteGraphConflictsRef.current.delete(graphId);
            rejectedLiveGraphToastRef.current.delete(graphId);
            unsharedProjectTabIdsRef.current.delete(graphKey);
            historyRef.current.delete(graphId);
            recoveryDraftsRef.current = recoveryDraftsRef.current.filter((entry) => entry.graph?.id !== graphId);
            const sendTimer = liveGraphSendTimersRef.current.get(graphKey);
            if (sendTimer) window.clearTimeout(sendTimer);
            liveGraphSendTimersRef.current.delete(graphKey);
            if (projectTabSyncRef.current.projectId === payload.projectId) {
              projectTabSyncRef.current.graphIds = projectTabSyncRef.current.graphIds.filter((id) => id !== graphId);
            }
            setSavedGraphs((current) => current.filter((graph) => graph.id !== graphId));
            const remainingTabs = tabsRef.current.filter((tab) => tab.id !== graphId);
            setTabs(remainingTabs);
            if (activeTabIdRef.current === graphId) setActiveTabId(remainingTabs[0]?.id || null);
            setRemoteCollaborationActions((current) => current.filter((item) => item.projectId !== payload.projectId || item.graphId !== graphId));
            setGraphChatBubbles((current) => current.filter((bubble) => bubble.projectId !== payload.projectId || bubble.graphId !== graphId));
            setNoteEditLockState((current) => current.roomKey === graphKey ? { roomKey: '', locks: {} } : current);
            if (activeTabIdRef.current === graphId) {
              setActiveNodes([]);
              setActiveConnections([]);
            }
            arcEvents.emit('toast:notify', { title: 'Graph deleted', message: 'This graph was removed from the workspace.', type: 'info' });
          } else if (msg.type === 'GRAPH_UPDATED' && msg.payload?.graph?.id) {
            const incoming = msg.payload.graph;
            if (deletedGraphsRef.current.has(`${activeProjectIdRef.current}:${incoming.id}`)) return;
            const isOwnSave = msg.payload.saveClientId === graphSaveClientIdRef.current;
            const localTabBeforeSave = tabsRef.current.find((tab) => tab.id === incoming.id);
            const previousServerGraph = liveGraphBaseRef.current.get(incoming.id);
            const serverContentUnchanged = sameGraphContentExceptEnabled(previousServerGraph, incoming);
            if (!isOwnSave && !localTabBeforeSave?.isDirty) {
              historyRef.current.delete(incoming.id);
              setHistoryRevision((revision) => revision + 1);
            }
            liveGraphBaseRef.current.set(incoming.id, snapshotGraph(incoming));
            liveGraphRevisionRef.current.delete(incoming.id);
            setSavedGraphs((current) => [incoming, ...current.filter((graph) => graph.id !== incoming.id)]);
            setTabs((current) => current.map((tab) => {
              if (tab.id !== incoming.id) return tab;
              if (tab.isDirty && !sameGraphContent(tab, incoming)) {
                if (!serverContentUnchanged && !isOwnSave && !remoteGraphConflictsRef.current.has(tab.id)) {
                  remoteGraphConflictsRef.current.add(tab.id);
                  arcEvents.emit('toast:notify', { title: 'Shared graph updated', message: `A collaborator saved “${incoming.name || incoming.id}” while you had local edits. Your draft is preserved; review it before saving.`, type: 'warning' });
                }
                if (serverContentUnchanged) remoteGraphConflictsRef.current.delete(tab.id);
                return mergeGraphEnabled(tab, incoming);
              }
              remoteGraphConflictsRef.current.delete(tab.id);
              return { ...incoming, isDirty: false };
            }));
          } else if (msg.type === 'LOG_ENTRY') {
            setLogs((previous) => [...previous.slice(-499), msg.payload]);
          } else if (msg.type === 'COLLABORATORS_UPDATED') {
            setCollaborators(Array.isArray(msg.payload) ? msg.payload : []);
          } else if (msg.type === 'PROJECT_USERS_UPDATED') {
            setProjectUsers(msg.payload && typeof msg.payload === 'object' ? msg.payload : {});
          } else if (msg.type === 'PROJECT_TAB_GRAPH_UPDATED') {
            const payload = msg.payload || {};
            const graph = payload.graph;
            if (payload.projectId !== activeProjectIdRef.current || !graph?.id || !Array.isArray(graph.nodes) || !Array.isArray(graph.connections)) return;
            if (deletedGraphsRef.current.has(`${payload.projectId}:${graph.id}`)) return;
            remoteProjectTabGraphsRef.current.set(`${payload.projectId}:${graph.id}`, graph);
            unsharedProjectTabIdsRef.current.delete(`${payload.projectId}:${graph.id}`);
            if (!projectTabStartupPendingRef.current && !savedGraphsRef.current.some((item) => item.id === graph.id)) {
              setTabs((previous) => previous.some((item) => item.id === graph.id) || previous.length >= MAX_OPEN_GRAPH_TABS
                ? previous
                : [...previous, { ...graph, isDirty: false }]);
            }
          } else if (msg.type === 'PROJECT_TAB_REJECTED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current || typeof payload.graphId !== 'string') return;
            const localTab = tabsRef.current.find((tab) => tab.id === payload.graphId);
            const saved = savedGraphsRef.current.some((graph) => graph.id === payload.graphId);
            if (payload.reason === 'limit' && localTab && saved && !localTab.isDirty) {
              const remaining = tabsRef.current.filter((tab) => tab.id !== payload.graphId);
              setTabs(remaining);
              if (activeTabIdRef.current === payload.graphId) setActiveTabId(remaining[0]?.id || null);
              if (projectTabSyncRef.current.projectId === payload.projectId) {
                projectTabSyncRef.current.graphIds = projectTabSyncRef.current.graphIds.filter((id) => id !== payload.graphId);
              }
              arcEvents.emit('toast:notify', { title: 'Shared tab limit reached', message: payload.message || 'Close a shared graph tab before opening another.', type: 'warning' });
              return;
            }
            unsharedProjectTabIdsRef.current.add(`${payload.projectId}:${payload.graphId}`);
            if (projectTabSyncRef.current.projectId === payload.projectId) {
              projectTabSyncRef.current.graphIds = projectTabSyncRef.current.graphIds.filter((id) => id !== payload.graphId);
            }
            arcEvents.emit('toast:notify', { title: 'Graph tab not shared', message: payload.message || 'Save this graph, then reopen it to share the tab.', type: 'warning' });
          } else if (msg.type === 'PROJECT_COLLABORATION_UPDATED') {
            const payload = msg.payload || {};
            if (payload.projectId !== activeProjectIdRef.current) return;
            const graphIds = [...new Set((Array.isArray(payload.graphIds) ? payload.graphIds : []).filter((id) => typeof id === 'string'
              && !deletedGraphsRef.current.has(`${payload.projectId}:${id}`)))].slice(0, MAX_OPEN_GRAPH_TABS);
            setProjectCollaboration({ ...payload, graphIds, users: Array.isArray(payload.users) ? payload.users : [] });
            if (payload.projectLastSeen && typeof payload.projectLastSeen === 'object') setProjectLastSeen(payload.projectLastSeen);
            if (!payload.tabsInitialized) return;
            if (localDesktopWorkspace) {
              projectTabSyncRef.current = {
                projectId: payload.projectId,
                socketRevision: socketReadyRevisionRef.current,
                graphIds: tabsRef.current.map((tab) => tab.id)
              };
              return;
            }
            if (projectTabStartupPendingRef.current) {
              projectTabStartupBaselineRef.current = new Set(graphIds);
              projectTabStartupPendingRef.current = false;
              projectTabSyncRef.current = {
                projectId: payload.projectId,
                socketRevision: socketReadyRevisionRef.current,
                graphIds: tabsRef.current.map((tab) => tab.id)
              };
              return;
            }
            const knownGraphs = new Map([...remoteProjectTabGraphsRef.current.values(), ...savedGraphsRef.current, ...tabsRef.current].map((graph) => [graph.id, graph]));
            const previousSharedIds = projectTabStartupBaselineRef.current;
            const newlySharedIds = graphIds.filter((id) => !previousSharedIds.has(id));
            const closedSharedIds = new Set([...previousSharedIds].filter((id) => !graphIds.includes(id)));
            const stillOpenLocalIds = tabsRef.current.filter((tab) => !closedSharedIds.has(tab.id)).map((tab) => tab.id);
            const effectiveGraphIds = [...new Set([...stillOpenLocalIds, ...newlySharedIds])];
            projectTabStartupBaselineRef.current = new Set(graphIds);
            projectTabSyncRef.current = { projectId: payload.projectId, socketRevision: socketReadyRevisionRef.current, graphIds: effectiveGraphIds };
            const nextTabs = effectiveGraphIds.map((id) => knownGraphs.get(id)).filter(Boolean);
            const retainedGraphIds = new Set(effectiveGraphIds);
            const remoteGraphPrefix = `${payload.projectId}:`;
            for (const key of remoteProjectTabGraphsRef.current.keys()) {
              if (key.startsWith(remoteGraphPrefix) && !retainedGraphIds.has(key.slice(remoteGraphPrefix.length))) remoteProjectTabGraphsRef.current.delete(key);
            }
            setTabs((current) => {
              const currentById = new Map(current.map((tab) => [tab.id, tab]));
              const retainedDirtyTabs = current.filter((tab) => tab.isDirty && !effectiveGraphIds.includes(tab.id)
                && !deletedGraphsRef.current.has(`${payload.projectId}:${tab.id}`));
              const ids = [...new Set([...effectiveGraphIds, ...retainedDirtyTabs.map((tab) => tab.id)])];
              return ids.map((id) => currentById.get(id) || knownGraphs.get(id)).filter(Boolean);
            });
            if (!effectiveGraphIds.includes(activeTabIdRef.current)) setActiveTabId(nextTabs[0]?.id || null);
          } else if (msg.type === 'PROJECT_LAST_SEEN_UPDATED') {
            if (msg.payload && typeof msg.payload === 'object') setProjectLastSeen(msg.payload);
          } else if (msg.type === 'BOT_EXPORT_PROGRESS') {
            const progress = msg.payload;
            if (!progress || progress.projectId !== activeProjectIdRef.current || !progress.exportId) return;
            const toastId = `bot-export:${progress.projectId}:${progress.exportId}`;
            const running = progress.status === 'running';
            setExportInProgress(running);
            arcEvents.emit('toast:notify', {
              id: toastId,
              title: running ? 'Exporting bot' : progress.status === 'complete' ? 'Bot export ready' : 'Bot export failed',
              message: progress.message || (running ? 'Preparing bot export' : 'Could not create bot export.'),
              type: running ? 'info' : progress.status === 'complete' ? 'success' : 'error',
              progress: Number.isFinite(progress.progress) ? progress.progress : null,
              persistent: running,
              dismissible: !running,
              duration: running ? undefined : 5000
            });
          } else if (msg.type === 'GRAPH_CHAT_BUBBLE') {
            const bubble = msg.payload;
            if (!bubble?.id || bubble.projectId !== activeProjectIdRef.current || typeof bubble.graphId !== 'string'
              || typeof bubble.content !== 'string' || !Number.isFinite(bubble.x) || !Number.isFinite(bubble.y)
              || !Number.isFinite(bubble.expiresAt) || bubble.expiresAt <= Date.now()) return;
            setGraphChatBubbles((previous) => [...previous.filter((item) => item.id !== bubble.id
              && (!bubble.clientActionId || item.clientActionId !== bubble.clientActionId) && item.expiresAt > Date.now()), bubble]);
            if (bubble.userId !== currentUser?.id && settings.desktopNotifications) {
              const key = bubble.projectId;
              const now = Date.now();
              const lastNotified = graphChatNotificationTimesRef.current.get(key) || 0;
              if (now - lastNotified >= 30_000) {
                graphChatNotificationTimesRef.current.set(key, now);
                void notifyDesktopInBackground({ enabled: true, title: `${bubble.username} · ${bubble.graphName || 'Graph chat'}`, body: bubble.content.slice(0, 180) }).then((sent) => {
                  if (!sent && graphChatNotificationTimesRef.current.get(key) === now) graphChatNotificationTimesRef.current.set(key, lastNotified);
                });
              }
            }
          } else if (msg.type === 'GRAPH_CHAT_EXPIRED') {
            const expired = msg.payload;
            if (expired?.projectId === activeProjectIdRef.current && expired?.id) {
              setGraphChatBubbles((previous) => previous.filter((item) => item.id !== expired.id));
            }
          } else if (msg.type === 'GRAPH_CHAT_REJECTED') {
            if (msg.payload?.clientActionId) {
              const failedAt = Date.now();
              const markFailed = (bubble) => bubble.clientActionId === msg.payload.clientActionId
                ? { ...bubble, failed: true, createdAt: failedAt, stayMs: 0, fadeMs: 5000, dimAt: failedAt, fadeAt: failedAt + 5000, removeAt: failedAt + 6000, expiresAt: failedAt + 6000 }
                : bubble;
              setGraphChatBubbles((previous) => previous.map(markFailed));
              setGraphChatHistory((previous) => previous.map(markFailed));
            }
            arcEvents.emit('toast:notify', { title: 'Canvas message not sent', message: msg.payload?.message || 'Please try again in a moment.', type: 'warning' });
          } else if (msg.type === 'CANVAS_ARROWS_SYNC') {
            const arrows = Array.isArray(msg.payload?.arrows) ? msg.payload.arrows.filter((arrow) => arrow?.projectId === activeProjectIdRef.current
              && arrow?.graphId === activeTabIdRef.current && Number.isFinite(arrow.expiresAt) && arrow.expiresAt > Date.now()) : [];
            setTransientCanvasArrows((previous) => {
              const pending = new Map(previous.filter((arrow) => pendingCanvasArrowActionsRef.current.has(arrow.id)).map((arrow) => [arrow.id, arrow]));
              return arrows.map((arrow) => pending.get(arrow.id) || arrow).concat([...pending.values()].filter((arrow) => !arrows.some((item) => item.id === arrow.id)));
            });
          } else if (msg.type === 'CANVAS_ARROW_UPDATED') {
            const arrow = msg.payload;
            if (!arrow?.id || arrow.projectId !== activeProjectIdRef.current || arrow.graphId !== activeTabIdRef.current
              || !Number.isFinite(arrow.expiresAt) || arrow.expiresAt <= Date.now()) return;
            const pendingActionId = pendingCanvasArrowActionsRef.current.get(arrow.id);
            if (pendingActionId && arrow.clientActionId !== pendingActionId) return;
            if (pendingActionId) pendingCanvasArrowActionsRef.current.delete(arrow.id);
            setTransientCanvasArrows((previous) => [...previous.filter((item) => item.id !== arrow.id && item.expiresAt > Date.now()), arrow]);
          } else if (msg.type === 'CANVAS_ARROW_EXPIRED' || msg.type === 'CANVAS_ARROW_DELETED') {
            const payload = msg.payload || {};
            if (payload.projectId === activeProjectIdRef.current && payload.graphId === activeTabIdRef.current && payload.id) {
              pendingCanvasArrowActionsRef.current.delete(payload.id);
              setTransientCanvasArrows((previous) => previous.filter((arrow) => arrow.id !== payload.id));
            }
          } else if (msg.type === 'CANVAS_ARROW_REJECTED') {
            if (msg.payload?.id) pendingCanvasArrowActionsRef.current.delete(msg.payload.id);
            if (msg.payload?.clientActionId) setTransientCanvasArrows((previous) => previous.filter((arrow) => arrow.clientActionId !== msg.payload.clientActionId));
            arcEvents.emit('toast:notify', { title: 'Arrow change not shared', message: msg.payload?.message || 'This arrow could not be changed.', type: 'warning' });
          } else if (msg.type === 'COLLAB_ACTION_UPDATED') {
            const action = msg.payload;
            if (action?.projectId !== activeProjectIdRef.current || action?.graphId !== activeTabIdRef.current || action.userId === currentUser?.id) return;
            const actionRevision = Number(action.revision);
            const revisionKey = `${action.projectId}:${action.graphId}:${action.userId}`;
            const lastRevision = latestRemoteCollaborationRevisionRef.current.get(revisionKey) || 0;
            if (Number.isFinite(actionRevision) && actionRevision > 0 && actionRevision <= lastRevision) return;
            if (Number.isFinite(actionRevision) && actionRevision > 0) latestRemoteCollaborationRevisionRef.current.set(revisionKey, actionRevision);
            queueRemoteCollaborationAction(action);
            if (action.action?.kind === 'studio-draft') {
              if (action.action.studioType === 'embed') {
                setEmbedStudio((current) => {
                  const collabId = action.action.studioId;
                  const cached = studioDraftsRef.current.get(collabId)?.embedStudio;
                  if (current?.collabId !== collabId && !cached) return current;
                  const source = current?.collabId === collabId ? current : cached;
                  const localDraft = { name: source.name, content: source.content || '', blocks: source.blocks || [], components: source.components || [], componentsV2Layout: source.componentsV2Layout || [], componentsV2Enabled: Boolean(source.componentsV2Enabled), attachments: collaborativeAttachments(source.attachments || []) };
                  const baseDraft = collaborativeEmbedBaseRef.current.get(collabId) || localDraft;
                  const merged = mergeCollaborativeValue(baseDraft, localDraft, action.action.draft);
                  collaborativeEmbedBaseRef.current.set(collabId, action.action.draft);
                  const next = { ...source, ...merged, attachments: mergeCollaborativeAttachments(source.attachments || [], action.action.draft.attachments || []), isDirty: true };
                  if (current?.collabId !== collabId) {
                    studioDraftsRef.current.set(collabId, { ...(studioDraftsRef.current.get(collabId) || {}), embedStudio: next });
                    return current;
                  }
                  return next;
                });
              } else if (action.action.studioType === 'popup-modal') {
                const collabId = action.action.studioId;
                const remoteDraft = action.action.draft;
                setModalStudio((current) => {
                  const cached = studioDraftsRef.current.get(collabId)?.modalStudio;
                  if (current?.collabId !== collabId && !cached) return current;
                  const source = current?.collabId === collabId ? current : cached;
                  const localDraft = { name: source.name || '', modal: source.modal || {} };
                  const baseDraft = modalStudioBaseRef.current.get(collabId) || localDraft;
                  const merged = mergeCollaborativeValue(baseDraft, localDraft, remoteDraft);
                  modalStudioBaseRef.current.set(collabId, remoteDraft);
                  const next = { ...source, ...merged };
                  if (current?.collabId !== collabId) {
                    studioDraftsRef.current.set(collabId, { ...(studioDraftsRef.current.get(collabId) || {}), modalStudio: next });
                    return current;
                  }
                  return next;
                });
              } else if (action.action.studioType === 'arguments') {
                const collabId = action.action.studioId;
                const remoteOptions = Array.isArray(action.action.draft?.options) ? action.action.draft.options : null;
                if (!remoteOptions) return;
                setSlashCommandStudio((current) => {
                  if (current?.collabId !== collabId) return current;
                  const localOptions = current.options || [];
                  const baseOptions = slashCommandBaseRef.current.get(collabId) || localOptions;
                  const mergedOptions = mergeCollaborativeValue(baseOptions, localOptions, remoteOptions);
                  slashCommandBaseRef.current.set(collabId, remoteOptions);
                  return { ...current, options: mergedOptions, sharedDraft: mergedOptions };
                });
              } else {
                const collabId = action.action.studioId;
                const remoteText = String(action.action.draft?.text || '');
                const previous = textCollaborationRef.current.get(collabId) || { baseText: remoteText, localText: remoteText, caret: 0 };
                const mergedText = mergeCollaborativeText(previous.baseText, previous.localText, remoteText, currentUser?.id, action.userId);
                textCollaborationRef.current.set(collabId, { ...previous, baseText: remoteText, localText: mergedText });
                if (mergedText !== remoteText) {
                  sendCollaborationAction({ kind: 'studio-draft', studioId: collabId, studioType: 'text', draft: { text: mergedText, caret: previous.caret } });
                }
                const cachedText = studioDraftsRef.current.get(collabId)?.discordTextStudio;
                if (cachedText) studioDraftsRef.current.set(collabId, { ...(studioDraftsRef.current.get(collabId) || {}), discordTextStudio: { ...cachedText, sharedDraft: mergedText, localDraft: mergedText } });
                setDiscordTextStudio((current) => current?.collabId === collabId ? { ...current, sharedDraft: mergedText, localDraft: mergedText } : current);
              }
            }
          } else if (msg.type === 'COLLAB_ACTION_CLEARED') {
            const userId = msg.payload?.userId;
            const projectId = msg.payload?.projectId;
            const graphId = msg.payload?.graphId;
            const hasRoomIdentity = typeof projectId === 'string' && typeof graphId === 'string';
            const clearRevision = Number(msg.payload?.revision);
            const revisionKey = `${projectId}:${graphId}:${userId}`;
            const lastRevision = latestRemoteCollaborationRevisionRef.current.get(revisionKey) || 0;
            if (Number.isFinite(clearRevision) && clearRevision > 0 && clearRevision <= lastRevision) return;
            if (Number.isFinite(clearRevision) && clearRevision > 0) latestRemoteCollaborationRevisionRef.current.set(revisionKey, clearRevision);
            for (const [key, action] of pendingRemoteCollaborationActionsRef.current) {
              if (action.userId === userId && (!hasRoomIdentity || (action.projectId === projectId && action.graphId === graphId))) {
                pendingRemoteCollaborationActionsRef.current.delete(key);
              }
            }
            if (!pendingRemoteCollaborationActionsRef.current.size) {
              window.cancelAnimationFrame(remoteCollaborationActionTimerRef.current);
              remoteCollaborationActionTimerRef.current = null;
            }
            setRemoteCollaborationActions((previous) => previous.filter((item) => item.userId !== userId
              || hasRoomIdentity && (item.projectId !== projectId || item.graphId !== graphId)));
          } else if (msg.type === 'LOGS_CLEARED') {
            setLogs([]);
          } else if (msg.type === 'EMBEDS_UPDATED' && Array.isArray(msg.payload?.embeds)) {
            setEmbedAssets(msg.payload.embeds);
          } else if (msg.type === 'MEDIA_ASSETS_UPDATED' && (!msg.payload?.projectId || msg.payload.projectId === activeProjectIdRef.current)) {
            void loadMediaAssets().catch((error) => arcEvents.emit('toast:notify', { title: 'Project media', message: error.message, type: 'error' }));
          } else if (msg.type === 'BOT_STATUS') {
            setBotStatus(msg.payload.status);
            if (msg.payload.user) setBotProfile((profile) => ({ ...profile, ...msg.payload.user }));
            if (Object.prototype.hasOwnProperty.call(msg.payload, 'discordAuthWarning')) setDiscordAuthWarning(msg.payload.discordAuthWarning || null);
          } else if (msg.type === 'BOT_METRICS') {
            const rateLimitedUntil = Number(msg.payload?.rateLimitedUntil) || 0;
            if (rateLimitedUntil > Date.now() && rateLimitedUntil > rateLimitAnnouncedUntilRef.current) {
              rateLimitAnnouncedUntilRef.current = rateLimitedUntil;
              const seconds = Math.ceil((rateLimitedUntil - Date.now()) / 1000);
              arcEvents.emit('toast:notify', { title: 'Discord API rate limit', message: `Live API requests are paused for about ${seconds}s. Use Simulation while the cooldown clears.`, type: 'warning' });
            }
            setBotMetrics((metrics) => ({ ...metrics, ...msg.payload }));
          } else if (msg.type === 'GRAPH_EXECUTION_PULSE') {
            const { tabId, nodeIds = [] } = msg.payload || {};
            setActivePulseGraphId(tabId || null);
            setActivePulseNodeIds(nodeIds);
            window.setTimeout(() => setActivePulseNodeIds((current) => current.filter((nodeId) => errorPulseUntilRef.current.get(`${tabId}:${nodeId}`) > Date.now())), 1200);
          } else if (msg.type === 'GRAPH_NODE_ERROR') {
            const failure = msg.payload || {};
            const { graphId, graphName, nodeId, nodeLabel, error } = failure;
            if (graphId && nodeId) {
              const expiresAt = Date.now() + 15000;
              errorPulseUntilRef.current.set(`${graphId}:${nodeId}`, expiresAt);
              let graph = tabsRef.current.find((item) => item.id === graphId);
              if (!graph) {
                graph = savedGraphsRef.current.find((item) => item.id === graphId);
                if (graph && tabsRef.current.length < MAX_OPEN_GRAPH_TABS) {
                  setTabs((current) => current.some((item) => item.id === graphId) ? current : [...current, { ...graph, isDirty: false }]);
                } else graph = null;
              }
              if (graph) setActiveTabId(graphId);
              setActivePulseGraphId(graphId);
              setActivePulseNodeIds([nodeId]);
              window.setTimeout(() => {
                if (errorPulseUntilRef.current.get(`${graphId}:${nodeId}`) === expiresAt) {
                  errorPulseUntilRef.current.delete(`${graphId}:${nodeId}`);
                  setActivePulseNodeIds((current) => current.filter((id) => id !== nodeId));
                }
              }, 15000);
            }
            const shortError = String(error || 'An unexpected error occurred.').replace(/\s+/g, ' ').slice(0, 120);
            arcEvents.emit('toast:notify', {
              title: 'Graph node failed',
              message: `${graphName || 'Graph'} · ${nodeLabel || 'Node'}: ${shortError}`,
              type: 'error',
              duration: 15000
            });
          } else if (msg.type === 'MOCK_DEBUG_STEP') {
            const payload = msg.payload || {};
            const step = payload.step || null;
            setActivePulseNodeIds(step?.nodeId ? [step.nodeId] : []);
            setActivePulseGraphId(payload.tabId || null);
            setActiveDebugStep(step);
            if (payload.tabId && step?.nodeId) {
              setActiveTabId(payload.tabId);
              setNodeFocusRequest({ graphId: payload.tabId, nodeId: step.nodeId, requestId: ++traceRequestIdRef.current });
            }
            setActiveSimulationOverlay((current) => appendSimulationStep(current, { ...payload, debug: true }));
            arcEvents.emit('simulation:debug-step', payload);
          } else if (msg.type === 'MOCK_DEBUG_FINISHED') {
            setActivePulseNodeIds([]);
            setActivePulseGraphId(null);
            setActiveDebugStep(null);
            setActiveSimulationOverlay((current) => finishSimulationOverlay(current, msg.payload));
            arcEvents.emit('simulation:debug-finished', msg.payload);
          } else if (msg.type === 'MOCK_SIMULATION_STARTED') {
            setActiveSimulationOverlay({ runId: msg.payload?.runId, tabId: msg.payload?.tabId, debug: Boolean(msg.payload?.debug), running: true, nodeTimings: [], wirePath: [], elapsedMs: 0 });
            setActivePulseGraphId(msg.payload?.tabId || null);
            setActivePulseNodeIds([]);
            setActiveDebugStep(null);
          } else if (msg.type === 'MOCK_SIMULATION_STEP') {
            setActivePulseNodeIds(msg.payload.step?.nodeId ? [msg.payload.step.nodeId] : []);
            setActivePulseGraphId(msg.payload.tabId || null);
            setActiveSimulationOverlay((current) => appendSimulationStep(current, msg.payload));
          } else if (msg.type === 'MOCK_SIMULATION_FINISHED') {
            setActivePulseNodeIds([]);
            setActivePulseGraphId(null);
            setActiveSimulationOverlay((current) => finishSimulationOverlay(current, msg.payload));
          }
        } catch { /* malformed/unrelated socket messages. */ }
      };
      currentSocket.onclose = (event) => {
        const closeReason = String(event?.reason || '');
        const authenticationClose = event?.code === 1008 && (
          !closeReason
          || closeReason.includes('authentication')
          || closeReason.includes('session')
          || closeReason.includes('permission')
          || closeReason.includes('password')
        );
        if (authenticationClose) {
          active = false;
          clearReconnectionTimeout();
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
          forceSignOutRef.current?.();
        }
        if (active) {
          startReconnectionTimeout();
          const nextReconnectBases = new Map(liveGraphBaseRef.current);
          for (const [graphId, base] of reconnectGraphBaseRef.current) {
            if (!liveGraphReadyRef.current.has(`${activeProjectIdRef.current}:${graphId}`)) nextReconnectBases.set(graphId, base);
          }
          reconnectGraphBaseRef.current = nextReconnectBases;
        }
        window.clearInterval(heartbeatTimer);
        window.clearTimeout(collaborationActionTimerRef.current);
        collaborationActionTimerRef.current = null;
        pendingCollaborationActionRef.current.clear();
        setRemoteCollaborationActions([]);
        latestRemoteCollaborationRevisionRef.current.clear();
        localCanvasMotionRoomRef.current = '';
        collaborationMotionSendIntervalRef.current = COLLABORATION_ACTION_BATCH_MS;
        clearRemoteCollaborationActionBatch();
        setCollaborationConnectionFlaky(false);
        setCollaborators([]);
        setProjectCollaboration({ projectId: '', graphIds: [], tabsInitialized: false, users: [] });
        setNoteEditLockState({ roomKey: '', locks: {} });
        setNodeMoveLockState({ roomKey: '', locks: {} });
        setFollowCollaboratorRequest(null);
        if (active) setCollaborationSocketStatus('reconnecting');
        if (socket === currentSocket) socket = null;
        if (wsRef.current === currentSocket) {
          wsRef.current = null;
          setCollaborationLatencyMs(null);
        }
        scheduleReconnect();
      };
      currentSocket.onerror = () => currentSocket.close();
    };
    const reconnectWhenOnline = () => {
      if (!active || socket) return;
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
      connect();
    };
    window.addEventListener('online', reconnectWhenOnline);
    //
    initialConnectTimer = window.setTimeout(connect, 0);
    return () => {
      active = false;
      clearReconnectionTimeout();
      window.removeEventListener('online', reconnectWhenOnline);
      window.clearTimeout(initialConnectTimer);
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      if (socket?.readyState === WebSocket.OPEN) {
        socket.close(1000, 'Studio view changed');
      } else if (socket?.readyState === WebSocket.CONNECTING) {
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.onopen = () => socket.close(1000, 'Studio view changed');
      }
      if (wsRef.current === socket) wsRef.current = null;
    };
  }, [authToken, remoteWorkspaceUrl, workspaceMode]);

  useEffect(() => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const nextPresence = { projectId: activeProjectId || '', graphId: activeProjectId && !activeGraphIsLocalRecovery ? activeTabId || '' : '' };
    const previousPresence = collaborationPresenceRef.current;
    const pending = [...pendingCollaborationActionRef.current.values()];
    window.clearTimeout(collaborationActionTimerRef.current);
    collaborationActionTimerRef.current = null;
    pendingCollaborationActionRef.current.clear();

    for (const entry of pending) {
      if (entry.projectId === previousPresence.projectId && entry.graphId === previousPresence.graphId && entry.projectId && entry.graphId) {
        socket.send(JSON.stringify({ type: 'COLLAB_ACTION', projectId: entry.projectId, graphId: entry.graphId, action: entry.action }));
      }
    }
    if (activeProjectId) liveGraphReadyRef.current.delete(`${activeProjectId}:${activeTabId}`);
    else setCollaborators([]);
    socket.send(JSON.stringify({ type: 'PRESENCE', ...nextPresence }));
    collaborationPresenceRef.current = nextPresence;
    for (const entry of pending) {
      if (entry.projectId === nextPresence.projectId && entry.graphId === nextPresence.graphId && entry.projectId && entry.graphId
        && (entry.projectId !== previousPresence.projectId || entry.graphId !== previousPresence.graphId)) {
        socket.send(JSON.stringify({ type: 'COLLAB_ACTION', projectId: entry.projectId, graphId: entry.graphId, action: entry.action }));
      }
    }
  }, [activeProjectId, activeGraphIsLocalRecovery, activeTabId, authToken, currentUser?.id, settings.desktopNotifications, socketReadyRevision]);

  useEffect(() => {
    if (!authToken || !activeProjectId || !graphsHydratedRef.current) return;
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const graphIds = tabs.filter((tab) => !tab.localRecoveryOnly).map((tab) => tab.id).filter((id) => typeof id === 'string' && !unsharedProjectTabIdsRef.current.has(`${activeProjectId}:${id}`)).slice(0, MAX_OPEN_GRAPH_TABS);
    const previous = projectTabSyncRef.current;
    if (previous.projectId !== activeProjectId || previous.socketRevision !== socketReadyRevision) {
      projectTabSyncRef.current = { projectId: activeProjectId, socketRevision: socketReadyRevision, graphIds };
      let snapshotBytes = 0;
      const snapshots = [];
      const deferredSnapshots = [];
      for (const graphId of graphIds) {
        const graph = tabs.find((tab) => tab.id === graphId);
        if (!graph || savedGraphsRef.current.some((item) => item.id === graphId)) continue;
        try {
          const snapshot = snapshotGraph(graph);
          const size = JSON.stringify(snapshot).length;
          if (size <= 30_000_000 && snapshotBytes + size <= 19_000_000) {
            snapshots.push(snapshot);
            snapshotBytes += size;
          } else if (size <= 30_000_000) deferredSnapshots.push(snapshot);
        } catch {}
      }
      socket.send(JSON.stringify({ type: 'PROJECT_TABS_SYNC', graphIds, ...(snapshots.length ? { graphs: snapshots } : {}) }));
      for (const graph of deferredSnapshots) socket.send(JSON.stringify({ type: 'PROJECT_TAB_OPEN', graphId: graph.id, graph }));
      return;
    }
    const previousIds = new Set(previous.graphIds);
    const nextIds = new Set(graphIds);
    projectTabSyncRef.current = { projectId: activeProjectId, socketRevision: socketReadyRevision, graphIds };
    for (const graphId of previousIds) if (!nextIds.has(graphId)) socket.send(JSON.stringify({ type: 'PROJECT_TAB_CLOSE', graphId }));
    for (const graphId of nextIds) if (!previousIds.has(graphId)) {
      const graph = tabs.find((tab) => tab.id === graphId);
      const isSaved = savedGraphsRef.current.some((item) => item.id === graphId);
      let snapshot;
      if (graph && !isSaved) {
        try {
          const candidate = snapshotGraph(graph);
          if (JSON.stringify(candidate).length <= 30_000_000) snapshot = candidate;
        } catch {}
      }
      socket.send(JSON.stringify({ type: 'PROJECT_TAB_OPEN', graphId, ...(snapshot ? { graph: snapshot } : {}) }));
    }
  }, [activeProjectId, authToken, socketReadyRevision, tabs, workspaceMode]);

  useEffect(() => {
    if (!activeProjectId || !activeTabId) return undefined;
    const graph = tabs.find((tab) => tab.id === activeTabId);
    const socket = wsRef.current;
    if (!graph?.isDirty || !socket || socket.readyState !== WebSocket.OPEN || !liveGraphReadyRef.current.has(`${activeProjectId}:${activeTabId}`)) return undefined;
    if (pendingLiveGraphRef.current.has(graph.id)) return undefined;
    if ([...pendingCollaborationActionRef.current.values()].some((entry) => entry.projectId === activeProjectId && entry.graphId === graph.id
      && (Array.isArray(entry.action.nodePositions) || Array.isArray(entry.action.notePositions)))) return undefined;
    const graphKey = `${activeProjectId}:${graph.id}`;
    if (localCanvasMotionRoomRef.current === graphKey) return undefined;
    if (liveGraphSendTimersRef.current.has(graphKey)) return undefined;
    const timer = window.setTimeout(() => {
      liveGraphSendTimersRef.current.delete(graphKey);
      if (activeProjectIdRef.current !== activeProjectId) return;
      const latestGraph = tabsRef.current.find((tab) => tab.id === graph.id);
      const latestSocket = wsRef.current;
      if (!latestGraph?.isDirty || !latestSocket || latestSocket !== socket || latestSocket.readyState !== WebSocket.OPEN
        || !liveGraphReadyRef.current.has(`${activeProjectId}:${graph.id}`)) return;
      if (localCanvasMotionRoomRef.current === graphKey) return;
      if ([...pendingCollaborationActionRef.current.values()].some((entry) => entry.projectId === activeProjectId && entry.graphId === graph.id
        && (Array.isArray(entry.action.nodePositions) || Array.isArray(entry.action.notePositions)))) return;
      if (pendingLiveGraphRef.current.has(graph.id)) return;
      const graphState = snapshotGraph(latestGraph, { includeSecretDrafts: true });
      const serialized = JSON.stringify(graphState);
      if (lastLiveGraphSentRef.current.get(graph.id) === serialized) return;
      let graphPatch = null;
      if (graphPatchSupportRef.current.get(graph.id) === true) {
        const baseGraph = liveGraphBaseRef.current.get(graph.id);
        if (baseGraph) {
          graphPatch = createCollaborationGraphPatch(baseGraph, graphState);
          if (graphPatch && graphPatch.fields.length === 0 && graphPatch.collections.length === 0) {
            lastLiveGraphSentRef.current.set(graph.id, serialized);
            return;
          }
          if (graphPatch && new TextEncoder().encode(JSON.stringify(graphPatch)).byteLength > 30_000_000) graphPatch = null;
        }
      }
      const syncId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      pendingLiveGraphRef.current.set(graph.id, { serialized, syncId, clientId: collaborationClientIdRef.current, graph: graphState });
      if (graph.id === activeTabIdRef.current) setIsAutoSavingActiveGraph(true);
      latestSocket.send(JSON.stringify({
        type: 'GRAPH_STATE',
        projectId: activeProjectId,
        graphId: graph.id,
        baseRevision: liveGraphRevisionRef.current.get(graph.id) || 0,
        clientId: collaborationClientIdRef.current,
        syncId,
        ...(graphPatch ? { graphPatch } : { graph: graphState })
      }));
    }, 40);
    liveGraphSendTimersRef.current.set(graphKey, timer);
    return undefined;
  }, [activeProjectId, activeTabId, liveSyncRevision, socketReadyRevision, tabs]);

  useEffect(() => {
    if (!graphsHydratedRef.current || !activeProjectId || !localDesktopWorkspace) return;
    safeStorageSet(`arc_project_${activeProjectId}_arc_open_graph_ids`, JSON.stringify(tabs.map((tab) => tab.id)));
    if (activeTabId) safeStorageSet(`arc_project_${activeProjectId}_arc_active_graph_id`, activeTabId);
    else safeStorageRemove(`arc_project_${activeProjectId}_arc_active_graph_id`);
  }, [tabs, activeTabId, activeProjectId, localDesktopWorkspace]);

  useEffect(() => {
    if (localDesktopWorkspace || !projectTabSafeRestorePendingRef.current || !activeProjectId || !currentUser?.id
      || !graphsHydratedRef.current || projectTabSafeRestoreProjectRef.current !== activeProjectId
      || !projectCollaboration.tabsInitialized || projectCollaboration.projectId !== activeProjectId) return;

    const route = initialBrowserRouteRef.current;
    if (route?.graphId || route?.emptyWorkspace || route?.studio?.kind) {
      projectTabSafeRestorePendingRef.current = false;
      return;
    }

    const restoreKey = `arc_project_${activeProjectId}_arc_user_${currentUser.id}_last_graph_id`;
    const lastGraphId = safeStorageGet(restoreKey, '');
    projectTabSafeRestorePendingRef.current = false;
    if (!lastGraphId) return;

    const anotherUserHasGraphOpen = projectCollaboration.users.some((user) => user.userId !== currentUser.id && user.graphIds?.includes(lastGraphId));
    if (anotherUserHasGraphOpen) return;

    const recentEditor = (projectCollaboration.graphActivity || []).find((entry) => entry.graphId === lastGraphId);
    if (recentEditor?.userId && recentEditor.userId !== currentUser.id
      && Date.now() - Number(recentEditor.updatedAt || 0) <= 30 * 60 * 1000) return;

    const graph = savedGraphs.find((item) => item.id === lastGraphId)
      || remoteProjectTabGraphsRef.current.get(`${activeProjectId}:${lastGraphId}`);
    const currentTabs = tabsRef.current;
    const alreadyOpen = currentTabs.some((tab) => tab.id === graph?.id);
    if (!graph || (!alreadyOpen && currentTabs.length >= MAX_OPEN_GRAPH_TABS)) return;
    if (!alreadyOpen) setTabs((current) => current.some((tab) => tab.id === graph.id) ? current : [...current, graph]);
    setActiveTabId(graph.id);
  }, [activeProjectId, currentUser?.id, localDesktopWorkspace, projectCollaboration, savedGraphs, socketReadyRevision]);

  useEffect(() => {
    if (!activeTabId) {
      setActiveNodes([]);
      setActiveConnections([]);
      activeNodesGraphIdRef.current = null;
      return;
    }
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (graph) {
      setActiveNodes(graph.nodes || []);
      setActiveConnections(graph.connections || []);
      activeNodesGraphIdRef.current = activeTabId;
    }
  }, [activeTabId, tabs]);

  const recordHistory = useCallback((graphId = activeTabId, { force = false, graph: fallbackGraph = null } = {}) => {
    if (!graphId || historyGroupRef.current) return;
    const graph = tabs.find((tab) => tab.id === graphId) || fallbackGraph;
    if (!graph) return;
    let history = historyRef.current.get(graphId);
    if (!history) {
      history = { past: [], future: [], lastAt: 0 };
      historyRef.current.set(graphId, history);
    }
    const now = Date.now();
    const hadRedo = history.future.length > 0;
    if (force || now - history.lastAt > 500) {
      history.past.push(snapshotGraph(graph));
      if (history.past.length > 100) history.past.shift();
    }
    history.future = [];
    if (force || now - history.lastAt > 500 || hadRedo) setHistoryRevision((revision) => revision + 1);
    history.lastAt = now;
  }, [activeTabId, tabs]);

  const handleHistoryGroupStart = useCallback(() => {
    if (historyGroupRef.current) return;
    historyGroupRef.current = true;
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (graph) {
      let history = historyRef.current.get(activeTabId);
      if (!history) { history = { past: [], future: [], lastAt: 0 }; historyRef.current.set(activeTabId, history); }
      history.past.push(snapshotGraph(graph));
      if (history.past.length > 100) history.past.shift();
      history.future = [];
      history.lastAt = Date.now();
      setHistoryRevision((revision) => revision + 1);
    }
  }, [activeTabId, tabs]);

  const handleHistoryGroupEnd = useCallback(() => { historyGroupRef.current = false; }, []);

  const handleNodesChange = useCallback((nextNodes) => {
    const previousNodes = activeGraph?.nodes || activeNodes;
    const previousIds = previousNodes.map((node) => node.id).join('|');
    const nextIds = nextNodes.map((node) => node.id).join('|');
    const structuralChange = previousIds !== nextIds;
    recordHistory(activeTabId, { force: structuralChange });
    setActiveNodes(nextNodes);
    setTabs((previous) => previous.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const nextTab = { ...tab, nodes: nextNodes };
      const saved = savedGraphsRef.current.find((item) => item.id === tab.id);
      const isDirty = saved ? !sameGraphContent(nextTab, saved) : true;
      return { ...nextTab, isDirty };
    }));
  }, [activeGraph, activeNodes, activeTabId, recordHistory]);

  const handleTagGroupsChange = useCallback((nextGroups) => {
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    recordHistory(activeTabId, { force: true, graph });
    setTabs((previous) => previous.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const nextTab = { ...tab, tagGroups: nextGroups };
      const saved = savedGraphsRef.current.find((item) => item.id === tab.id);
      const isDirty = saved ? !sameGraphContent(nextTab, saved) : true;
      return { ...nextTab, isDirty };
    }));
  }, [tabs, activeTabId, recordHistory]);
  const reportTagGroupCreation = (isOpen) => sendCollaborationAction(
    isOpen ? { kind: 'tag-group', operation: 'creating' } : { kind: 'idle' },
    true
  );
  const handleGraphArrowsChange = useCallback((nextArrows) => {
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    recordHistory(activeTabId, { graph });
    setTabs((previous) => previous.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const nextTab = { ...tab, arrows: nextArrows };
      const saved = savedGraphsRef.current.find((item) => item.id === tab.id);
      const isDirty = saved ? !sameGraphContent(nextTab, saved) : true;
      return { ...nextTab, isDirty };
    }));
  }, [tabs, activeTabId, recordHistory]);

  const handleGraphNotesChange = useCallback((nextNotes) => {
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    recordHistory(activeTabId, { graph });
    setTabs((previous) => previous.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const nextTab = { ...tab, notes: nextNotes };
      const saved = savedGraphsRef.current.find((item) => item.id === tab.id);
      const isDirty = saved ? !sameGraphContent(nextTab, saved) : true;
      return { ...nextTab, isDirty };
    }));
  }, [tabs, activeTabId, recordHistory]);

  const openNodeRename = async (node) => {
    if (!node) return;
    const definition = BuiltInNodeDefinitions.find((item) => item.type === node.type);
    if (desktopMode) {
      const label = await requestPrompt({ title: 'Rename node', subtitle: 'This name is saved with this graph.', label: 'Node name', defaultValue: node.label || definition?.label || node.type, maxLength: 64, confirmText: 'Rename' });
      if (label === null) return;
      const nextLabel = Array.from(label.trim()).slice(0, 64).join('') || definition?.label || node.type;
      handleNodesChange(activeNodes.map((item) => item.id === node.id ? { ...item, label: nextLabel } : item));
      return;
    }
    setNodeRenameValue(node.label || definition?.label || node.type);
    setNodeRenameDialog({ nodeId: node.id, fallback: definition?.label || node.type });
  };

  const saveNodeRename = (event) => {
    event?.preventDefault?.();
    if (!nodeRenameDialog) return;
    const label = Array.from(nodeRenameValue.trim()).slice(0, 64).join('') || nodeRenameDialog.fallback;
    handleNodesChange(activeNodes.map((node) => node.id === nodeRenameDialog.nodeId ? { ...node, label } : node));
    setNodeRenameDialog(null);
  };

  useEffect(() => {
    if (!nodeRenameDialog?.nodeId) return undefined;
    sendCollaborationAction({ kind: 'node-edit', nodeId: nodeRenameDialog.nodeId, mode: 'rename' }, true);
    return () => sendCollaborationAction({ kind: 'idle' }, true);
  }, [nodeRenameDialog?.nodeId, sendCollaborationAction]);

  const openTagGroupDialog = async (nodeId = null, existingGroup = null, noteIds = []) => {
    const nodeIds = existingGroup ? [...(existingGroup.nodeIds || [])] : Array.isArray(nodeId) ? [...nodeId] : nodeId ? [nodeId] : [];
    const selectedNoteIds = existingGroup ? [...(existingGroup.noteIds || [])] : [...noteIds];
    if (!existingGroup) reportTagGroupCreation(true);
    if (desktopMode) {
      try {
        const result = await showDesktopPrompt({
          kind: 'canvas-section',
          title: existingGroup ? 'Edit canvas section' : 'Create canvas section',
          subtitle: 'Group related nodes with a colored frame.',
          confirmText: existingGroup ? 'Save section' : 'Create section',
          name: existingGroup?.name || '',
          color: existingGroup?.color || TAG_GROUP_COLORS[0].value,
          colors: TAG_GROUP_COLORS,
          nodeIds,
          noteIds: selectedNoteIds,
          notes: (activeGraph?.notes || []).map((note, index) => ({ id: note.id, text: String(note.text || `Note ${index + 1}`).split('\n')[0].slice(0, 48), createdBy: note.createdBy || 'Unknown' }))
        });
        if (!result || typeof result !== 'object') {
          if (!existingGroup) reportTagGroupCreation(false);
          return;
        }
        const validNodeIds = [...new Set(nodeIds)].filter((id) => activeNodes.some((node) => node.id === id));
        const validNoteIds = [...new Set(result.noteIds || [])].filter((id) => (activeGraph?.notes || []).some((note) => note.id === id));
        if (!validNodeIds.length && !validNoteIds.length) {
          if (!existingGroup) reportTagGroupCreation(false);
          return;
        }
        const group = { id: existingGroup?.id || `tag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name: String(result.name || '').trim().slice(0, 48), color: result.color || TAG_GROUP_COLORS[0].value, nodeIds: validNodeIds, noteIds: validNoteIds };
        const currentGroups = activeGraph?.tagGroups || [];
        handleTagGroupsChange(existingGroup ? currentGroups.map((item) => item.id === group.id ? group : item) : [...currentGroups, group]);
        if (!existingGroup) reportTagGroupCreation(false);
        return;
      } catch (error) {
        console.warn('[ARC] Native canvas section window is unavailable. Using the in app form.', error);
      }
    }
    setTagGroupDialog(existingGroup ? { id: existingGroup.id } : { id: null });
    setTagGroupName(existingGroup?.name || '');
    setTagGroupColor(existingGroup?.color || TAG_GROUP_COLORS[0].value);
    setTagGroupNodeIds(nodeIds);
    setTagGroupNoteIds(selectedNoteIds);
    setTagGroupSearch('');
    setTagGroupError('');
  };

  const saveTagGroup = (event) => {
    event?.preventDefault?.();
    const name = tagGroupName.trim();
    const nodeIds = [...new Set(tagGroupNodeIds)].filter((id) => activeNodes.some((node) => node.id === id));
    const noteIds = [...new Set(tagGroupNoteIds)].filter((id) => (activeGraph?.notes || []).some((note) => note.id === id));
    if (!name) return setTagGroupError('Give this section a name.');
    if (!nodeIds.length && !noteIds.length) return setTagGroupError('Choose at least one node or note.');
    const group = { id: tagGroupDialog?.id || `tag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name: name.slice(0, 48), color: tagGroupColor, nodeIds, noteIds };
    const currentGroups = activeGraph?.tagGroups || [];
    handleTagGroupsChange(tagGroupDialog?.id ? currentGroups.map((item) => item.id === group.id ? group : item) : [...currentGroups, group]);
    if (!tagGroupDialog?.id) reportTagGroupCreation(false);
    setTagGroupDialog(null);
  };

  const handleConnectionsChange = useCallback((nextConnections) => {
    recordHistory(activeTabId, { force: true });
    setActiveConnections(nextConnections);
    setTabs((previous) => previous.map((tab) => {
      if (tab.id !== activeTabId) return tab;
      const nextTab = { ...tab, connections: nextConnections };
      const saved = savedGraphsRef.current.find((item) => item.id === tab.id);
      const isDirty = saved ? !sameGraphContent(nextTab, saved) : true;
      return { ...nextTab, isDirty };
    }));
  }, [activeTabId, recordHistory]);

  const handleVariablesChange = useCallback((nextVariables) => {
    const graph = tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    recordHistory(activeTabId, { force: true, graph });
    const previousVariables = Array.isArray(graph.variables) ? graph.variables : [];
    const persistableVariables = nextVariables.filter((item) => !item.nodeOwned);
    const changedTypeIds = new Set(previousVariables.filter((item) => persistableVariables.some((next) => next.id === item.id && next.type !== item.type)).map((item) => item.id));
    const affectedNodeIds = new Set((graph.nodes || []).filter((node) =>
      (['variable_get', 'variable_set'].includes(node.type) && changedTypeIds.has(node.data?.variableId))
      || (node.type === 'format_text' && previousVariables.some((variable) => changedTypeIds.has(variable.id) && new RegExp(`\\{\\{\\s*${escapeRegExp(variable.name)}\\s*\\}\\}`).test(node.data?.template || '')))
    ).map((node) => node.id));
    const nextNodes = graph.nodes || [];
    const nextConnections = (graph.connections || []).filter((connection) => !affectedNodeIds.has(connection.sourceNodeId) && !affectedNodeIds.has(connection.targetNodeId));
    if (affectedNodeIds.size && graph.id === activeTabId) {
      setActiveNodes(nextNodes);
      setActiveConnections(nextConnections);
    }
    setTabs((previous) => previous.map((tab) => tab.id === activeTabId ? {
      ...tab,
      variables: persistableVariables,
      isDirty: true,
      nodes: affectedNodeIds.size ? nextNodes : tab.nodes,
      connections: affectedNodeIds.size ? nextConnections : tab.connections
    } : tab));
  }, [tabs, activeTabId, recordHistory]);

  const handleProjectVariablesChange = useCallback((nextVariables) => {
    if (!authToken) return;
    const projectId = activeProjectId;
    setProjectVariables(nextVariables);
    const revision = ++projectVariablesSaveRef.current.revision;
    window.clearTimeout(projectVariablesSaveRef.current.timer);
    projectVariablesSaveRef.current.projectId = projectId;
    projectVariablesSaveRef.current.pending = true;
    setSavingProjectVariables(true);
    projectVariablesSaveRef.current.timer = window.setTimeout(async () => {
      try {
        const response = await fetch(apiUrl('/api/variables/project'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
          body: JSON.stringify({ projectId, variables: nextVariables })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not save project variables.');
        if (projectVariablesSaveRef.current.revision === revision && activeProjectIdRef.current === projectId) {
          setProjectVariables(Array.isArray(data.variables) ? data.variables : nextVariables);
          if (Array.isArray(data.disabledBuiltInVariables)) setDisabledBuiltInVariables(data.disabledBuiltInVariables);
        }
      } catch (error) {
        if (projectVariablesSaveRef.current.revision !== revision || activeProjectIdRef.current !== projectId) return;
        arcEvents.emit('toast:notify', { title: 'Project variables not saved', message: error.message, type: 'error' });
        try {
          const response = await fetch(apiUrl('/api/variables/project'), { headers: { 'x-arc-token': authToken } });
          const data = await response.json();
          if (response.ok && activeProjectIdRef.current === projectId && Array.isArray(data.variables)) {
            setProjectVariables(data.variables);
            if (Array.isArray(data.disabledBuiltInVariables)) setDisabledBuiltInVariables(data.disabledBuiltInVariables);
          }
        } catch {}
      } finally {
        if (projectVariablesSaveRef.current.revision === revision) {
          projectVariablesSaveRef.current.pending = false;
          setSavingProjectVariables(false);
        }
      }
    }, 220);
  }, [authToken, activeProjectId]);

  const handleRestoreSystemVariable = useCallback(async (name) => {
    if (!authToken || !activeProjectId) return false;
    try {
      const response = await fetch(apiUrl('/api/variables/project/restore-builtin'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ name })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not restore system variable.');
      if (Array.isArray(data.variables)) setProjectVariables(data.variables);
      if (Array.isArray(data.disabledBuiltInVariables)) setDisabledBuiltInVariables(data.disabledBuiltInVariables);
      arcEvents.emit('toast:notify', { title: 'System variable restored', message: `${name} is now restored and active.`, type: 'success' });
      return true;
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Could not restore system variable', message: error.message, type: 'error' });
      return false;
    }
  }, [authToken, activeProjectId]);

  useEffect(() => {
    if (!isVariablesOpen || !authToken || !activeProjectId) {
      setProjectHasBotToken(false);
      return undefined;
    }
    const controller = new AbortController();
    setProjectHasBotToken(false);
    fetch(apiUrl('/api/bot/state'), { headers: { 'x-arc-token': authToken }, signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((state) => {
        if (!controller.signal.aborted) setProjectHasBotToken(state?.hasToken === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProjectHasBotToken(false);
      });
    return () => controller.abort();
  }, [isVariablesOpen, authToken, activeProjectId]);

  useEffect(() => () => {
    projectVariablesSaveRef.current.pending = false;
    window.clearTimeout(projectVariablesSaveRef.current.timer);
  }, [authToken]);

  const notifyGraphCheckIssues = useCallback((graph, lookup = graphLookup) => {
    const report = validateGraph(graph, lookup, botProfile?.intentSummary, projectVariables);
    if (!report.errors.length) return;
    const now = Date.now();
    if (now - graphCheckToastAtRef.current < 5000) return;
    graphCheckToastAtRef.current = now;
    arcEvents.emit('toast:notify', {
      title: 'Graph needs attention',
      message: `${report.errors.length} issue${report.errors.length === 1 ? '' : 's'} found`,
      type: 'warning'
    });
  }, [graphLookup, botProfile?.intentSummary, projectVariables]);

  const persistGraph = useCallback(async (graph, name = graph?.name) => {
    if (!graph || !authToken) return false;
    setSavingGraphIds((current) => current.includes(graph.id) ? current : [...current, graph.id]);
    triggerLoadingBar();
    try {
      const graphToSave = { ...graph, name };
      delete graphToSave.isDirty;
      delete graphToSave.localRecoveryOnly;
      const body = JSON.stringify(graphToSave);
      const hasAttachments = (graphToSave.nodes || []).some((node) => (node.data?.attachments || []).some((file) => typeof file.data === 'string' && file.data.startsWith('data:')));
      if (hasAttachments) setGraphUploadProgress({ graphId: graph.id, graphName: graph.name || 'Graph', percent: 0 });
      const response = await xhrJson(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken, 'x-arc-save-client-id': graphSaveClientIdRef.current },
        body,
        onUploadProgress: hasAttachments ? (percent) => setGraphUploadProgress({ graphId: graph.id, graphName: graph.name || 'Graph', percent }) : undefined
      });
      const data = response.data;
      if (!response.ok) throw new Error(data.error || 'Could not save graph.');
      unsharedProjectTabIdsRef.current.delete(`${activeProjectId}:${graph.id}`);
      setTabs((previous) => previous.map((tab) => {
        if (tab.id !== graph.id) return tab;
        return sameGraphContent(tab, graphToSave)
          ? { ...data.graph, isDirty: false }
          : { ...mergeGraphEnabled({ ...tab, name: data.graph.name }, data.graph), isDirty: true };
      }));
      remoteGraphConflictsRef.current.delete(graph.id);
      setSavedGraphs((previous) => [data.graph, ...previous.filter((item) => item.id !== data.graph.id)]);
      setSaveFeedback({ graphId: graph.id, savedAt: Date.now() });
      const validationLookup = new Map(graphLookup);
      validationLookup.set(data.graph.id, data.graph);
      notifyGraphCheckIssues(data.graph, validationLookup);
      return data.graph;
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Save failed', message: error.message, type: 'error' });
      return false;
    } finally {
      setGraphUploadProgress((current) => current?.graphId === graph.id ? null : current);
      setSavingGraphIds((current) => current.filter((id) => id !== graph.id));
      if (graph.id === activeTabIdRef.current) {
        if (autoSavingDismissTimerRef.current) window.clearTimeout(autoSavingDismissTimerRef.current);
        autoSavingDismissTimerRef.current = window.setTimeout(() => setIsAutoSavingActiveGraph(false), 500);
      }
    }
  }, [activeProjectId, authToken, graphLookup, notifyGraphCheckIssues, triggerLoadingBar]);

  const saveGraphWithProgress = useCallback(async (graph) => {
    if (graph?.localRecoveryOnly) throw new Error('Save this local recovery graph to the workspace before using it here.');
    setSavingGraphIds((current) => current.includes(graph.id) ? current : [...current, graph.id]);
    if (graph.id === activeTabIdRef.current) setIsAutoSavingActiveGraph(true);
    const graphToSave = { ...graph };
    delete graphToSave.isDirty;
    delete graphToSave.localRecoveryOnly;
    const hasAttachments = (graphToSave.nodes || []).some((node) => (node.data?.attachments || []).some((file) => typeof file.data === 'string' && file.data.startsWith('data:')));
    if (hasAttachments) setGraphUploadProgress({ graphId: graph.id, graphName: graph.name || 'Graph', percent: 0 });
    try {
      const response = await xhrJson(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken, 'x-arc-save-client-id': graphSaveClientIdRef.current },
        body: JSON.stringify(graphToSave),
        onUploadProgress: hasAttachments ? (percent) => setGraphUploadProgress({ graphId: graph.id, graphName: graph.name || 'Graph', percent }) : undefined
      });
      if (!response.ok) throw new Error(response.data.error || `Could not save ${graph.name || 'graph'}.`);
      unsharedProjectTabIdsRef.current.delete(`${activeProjectId}:${graph.id}`);
      const validationLookup = new Map(graphLookup);
      validationLookup.set(response.data.graph.id, response.data.graph);
      notifyGraphCheckIssues(response.data.graph, validationLookup);
      return response.data.graph;
    } finally {
      setGraphUploadProgress((current) => current?.graphId === graph.id ? null : current);
      setSavingGraphIds((current) => current.filter((id) => id !== graph.id));
    }
  }, [activeProjectId, authToken, graphLookup, notifyGraphCheckIssues]);

  useEffect(() => {
    if (!authToken || !localDesktopWorkspace || settings.autoSave === false) return undefined;
    const intervalSeconds = Math.max(5, Math.min(300, Number(settings.autoSaveIntervalSeconds) || 30));
    const timer = window.setInterval(async () => {
      for (const graph of tabsRef.current) {
        if (!graph?.isDirty || graph.localRecoveryOnly || remoteGraphConflictsRef.current.has(graph.id) || autoSaveInFlightRef.current.has(graph.id)) continue;
        autoSaveInFlightRef.current.add(graph.id);
        const savedSnapshot = snapshotGraph(graph);
        try {
          const saved = await saveGraphWithProgress(graph);
          liveGraphBaseRef.current.set(graph.id, snapshotGraph(saved));
          setSavedGraphs((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
          setTabs((current) => current.map((tab) => tab.id !== graph.id ? tab
            : sameGraphContent(tab, savedSnapshot) ? { ...saved, isDirty: false } : mergeGraphEnabled(tab, saved)));
        } catch (error) {
          arcEvents.emit('toast:notify', { title: 'Auto-save failed', message: error.message || `Could not save ${graph.name || 'graph'}.`, type: 'error' });
        } finally {
          autoSaveInFlightRef.current.delete(graph.id);
        }
      }
    }, intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [authToken, localDesktopWorkspace, saveGraphWithProgress, settings.autoSave, settings.autoSaveIntervalSeconds]);

  const recoveryWorkspace = workspaceMode === 'remote' ? (() => { try { const url = new URL(remoteWorkspaceUrl); return `${url.origin}${url.pathname}`; } catch { return 'remote'; } })() : (desktopMode ? 'desktop-local' : window.location.origin);
  const recoveryStorageKey = `arc_graph_recovery:${workspaceMode}:${recoveryWorkspace}:${currentUser?.id || 'guest'}:${activeProjectId || 'default'}`;
  const recoveryStorageKeyRef = useRef(recoveryStorageKey);
  recoveryStorageKeyRef.current = recoveryStorageKey;
  useEffect(() => {
    if (!authToken || !activeProjectId || !graphsHydratedRef.current || recoveryLoadedKey === recoveryStorageKey) return;
    recoveryDraftsRef.current = [];
    if (localDesktopWorkspace) {
      safeStorageRemove(recoveryStorageKey);
      setRecoveryLoadedKey(recoveryStorageKey);
      setTabs((current) => current.filter((tab) => !tab.localRecoveryOnly && !tab.id?.startsWith('recovery') && !tab.name?.includes(' recovery')));
      return;
    }
    let stored = [];
    try { stored = JSON.parse(safeStorageGet(recoveryStorageKey, '[]')); } catch {}
    const savedById = new Map(savedGraphs.map((graph) => [graph.id, graph]));
    const recoverable = (Array.isArray(stored) ? stored : []).filter((entry) => entry?.graph?.id
      && entry.localOnly === true
      && (!savedById.has(entry.graph.id) || !sameGraphContent(entry.graph, savedById.get(entry.graph.id))))
      .slice(0, MAX_OPEN_GRAPH_TABS);
    recoveryDraftsRef.current = recoverable;
    if (recoverable.length) {
      const recovered = recoverable.map((entry) => ({ ...entry.graph, isDirty: true, ...(entry.localOnly ? { localRecoveryOnly: true } : {}) }));
      setTabs((current) => {
        const byId = new Map(recovered.map((graph) => [graph.id, graph]));
        for (const graph of current) if (!byId.has(graph.id)) byId.set(graph.id, graph);
        return [...byId.values()].slice(0, MAX_OPEN_GRAPH_TABS);
      });
      setActiveTabId(recovered.at(-1)?.id || activeTabId);
      arcEvents.emit('toast:notify', {
        title: `Restored ${recoverable.length} unsaved graph${recoverable.length === 1 ? '' : 's'}`,
        message: 'Your tabs are open as unsaved graphs.',
        type: 'success'
      });
    }
    setRecoveryLoadedKey(recoveryStorageKey);
  }, [authToken, activeProjectId, activeTabId, localDesktopWorkspace, recoveryLoadedKey, recoveryStorageKey, savedGraphs]);

  useEffect(() => {
    if (!authToken || !activeProjectId || recoveryLoadedKey !== recoveryStorageKey) return;
    if (localDesktopWorkspace) {
      safeStorageRemove(recoveryStorageKey);
      recoveryDraftsRef.current = [];
      return;
    }
    const entries = new Map(recoveryDraftsRef.current.map((entry) => [entry.graph.id, entry]));
    for (const graph of tabs) {
      if (!graph?.id) continue;
      const saved = savedGraphs.find((item) => item.id === graph.id);
      if (graph.localRecoveryOnly) {
        entries.set(graph.id, { graph: snapshotGraph(graph), savedAt: Date.now(), localOnly: true });
      }
      else if (sameGraphContent(graph, saved)) entries.delete(graph.id);
    }
    const next = [...entries.values()].filter((entry) => {
      if (entry.localOnly !== true) return false;
      const saved = savedGraphs.find((graph) => graph.id === entry.graph.id);
      return !saved || !sameGraphContent(saved, entry.graph);
    }).slice(0, MAX_OPEN_GRAPH_TABS);
    recoveryDraftsRef.current = next;
    try {
      if (next.length) safeStorageSet(recoveryStorageKey, JSON.stringify(next));
      else safeStorageRemove(recoveryStorageKey);
    } catch {}
  }, [authToken, activeProjectId, localDesktopWorkspace, recoveryLoadedKey, recoveryStorageKey, savedGraphs, tabs]);

  const handleSaveGraph = useCallback(async (targetGraph = null) => {
    if ((!activeTabId && !targetGraph) || !authToken) return;
    const graph = targetGraph
      ? tabs.find((tab) => tab.id === targetGraph.id) || targetGraph
      : tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    if (!savedGraphs.some((saved) => saved.id === graph.id)) {
      if (desktopMode) {
        try {
          await showDesktopPrompt({ kind: 'graph-name', title: 'Save graph', subtitle: 'Choose a name for this graph.', confirmText: 'Save graph', graphId: graph.id, mode: 'save', defaultValue: graph.name || '' });
        } catch (error) {
          console.warn('[ARC] Native graph name window is unavailable. Using the in app form.', error);
          setNameDialogError('');
          setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'save' });
        }
        return;
      }
      setNameDialogError('');
      setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'save' });
      return;
    }
    await persistGraph(graph);
  }, [activeTabId, authToken, desktopMode, persistGraph, savedGraphs, tabs]);

  const setGraphEnabled = useCallback(async (graph, enabled) => {
    if (!graph || !authToken) return false;
    const previousSaved = savedGraphsRef.current.find((item) => item.id === graph.id) || graph;
    const previousTab = tabsRef.current.find((item) => item.id === graph.id);
    const nextEnabled = enabled === true;
    const restoreEnabled = (item, previous) => {
      if (!item) return item;
      const restored = { ...item };
      if (previous?.enabled === false) restored.enabled = false;
      else delete restored.enabled;
      return restored;
    };
    setSavedGraphs((current) => current.map((item) => item.id === graph.id ? { ...item, enabled: nextEnabled } : item));
    setTabs((current) => current.map((item) => item.id === graph.id ? { ...item, enabled: nextEnabled } : item));
    try {
      const response = await fetch(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}/enabled`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ enabled: nextEnabled })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.graph) throw new Error(data.error || 'Could not update graph status.');
      setSavedGraphs((current) => current.map((item) => item.id === graph.id ? data.graph : item));
      setTabs((current) => current.map((item) => item.id === graph.id ? { ...item, enabled: data.graph.enabled === true } : item));
      return true;
    } catch (error) {
      setSavedGraphs((current) => current.map((item) => item.id === graph.id ? restoreEnabled(item, previousSaved) : item));
      setTabs((current) => current.map((item) => item.id === graph.id ? restoreEnabled(item, previousTab) : item));
      arcEvents.emit('toast:notify', { title: 'Graph status not saved', message: error.message || 'Could not update graph status.', type: 'error' });
      return false;
    }
  }, [authToken]);

  const handleRenameGraph = useCallback(async (graph) => {
    if (!graph) return;
    if (desktopMode) {
      try {
        await showDesktopPrompt({ kind: 'graph-name', title: 'Rename graph', subtitle: 'Update the graph name.', confirmText: 'Rename graph', graphId: graph.id, mode: 'rename', defaultValue: graph.name || '' });
      } catch (error) {
        console.warn('[ARC] Native graph name window is unavailable. Using the in app form.', error);
        setNameDialogError('');
        setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'rename' });
      }
      return;
    }
    setNameDialogError('');
    setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'rename' });
  }, [desktopMode]);

  const handleDuplicateGraph = useCallback(async (sourceGraph) => {
    if (!sourceGraph) return;
    if (tabs.length >= MAX_OPEN_GRAPH_TABS) {
      arcEvents.emit('toast:notify', { title: 'Graph tab limit reached', message: 'Close a tab before duplicating this graph.', type: 'warning' });
      return;
    }
    const isFunction = sourceGraph.graphType === 'function';
    const baseName = isFunction
      ? `${sourceGraph.name || 'Function'}_copy`
      : `${sourceGraph.name || 'Untitled graph'} copy`;
    const existingNames = new Set([...savedGraphs, ...tabs].map((graph) => String(graph.name || '').trim().toLowerCase()));
    let name = baseName;
    let suffix = 2;
    while (existingNames.has(name.toLowerCase())) {
      name = isFunction ? `${baseName}_${suffix++}` : `${baseName} ${suffix++}`;
    }
    const clone = structuredClone(sourceGraph);
    const id = `graph_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`;
    const nodeIds = new Map((clone.nodes || []).map((node) => [node.id, `node_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`]));
    clone.id = id;
    clone.name = name;
    clone.nodes = (clone.nodes || []).map((node) => ({ ...node, id: nodeIds.get(node.id) }));
    clone.connections = (clone.connections || []).map((connection) => ({
      ...connection,
      id: `connection_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`,
      sourceNodeId: nodeIds.get(connection.sourceNodeId) || connection.sourceNodeId,
      targetNodeId: nodeIds.get(connection.targetNodeId) || connection.targetNodeId
    }));
    clone.isDirty = true;
    setTabs((previous) => [...previous, clone]);
    setActiveTabId(id);
    setIsLibraryOpen(false);
    const saved = await persistGraph(clone, name);
    if (saved) setTabs((previous) => previous.map((tab) => tab.id === id ? { ...saved, isDirty: false } : tab));
  }, [persistGraph, savedGraphs, tabs]);

  const closeTabImmediately = useCallback((id) => {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const remaining = tabs.filter((tab) => tab.id !== id);
    setTabs(remaining);
    recoveryDraftsRef.current = recoveryDraftsRef.current.filter((entry) => entry.graph?.id !== id);
    historyRef.current.delete(id);
    historyGroupRef.current = false;
    if (activeTabId === id) setActiveTabId(remaining[Math.min(index, remaining.length - 1)]?.id || null);
  }, [activeTabId, tabs]);

  const handleNameDialogSubmit = useCallback(async (event, submittedDialog = null) => {
    event?.preventDefault?.();
    const dialog = submittedDialog || nameDialog;
    const fromNativePrompt = Boolean(submittedDialog);
    const rejectName = (message) => {
      if (!fromNativePrompt) setNameDialogError(message);
      return fromNativePrompt ? { ok: false, error: message } : undefined;
    };
    const name = String(submittedDialog?.name ?? dialog?.value ?? '').trim();
    if (!name) return rejectName('Enter a graph name.');
    if (isReservedTemplateRoot(name)) return rejectName('“chezcord” is reserved for the system template namespace.');
    const graph = tabs.find((tab) => tab.id === dialog?.graphId) || savedGraphs.find((item) => item.id === dialog?.graphId);
    if (!graph) { setNameDialog(null); setNameDialogError(''); return { ok: true }; }
    const isFunctionGraph = graph.graphType === 'function' || (graph.nodes || []).some((node) => isFunctionGraphNodeType(node.type));
    const previouslySavedGraph = savedGraphs.find((item) => item.id === graph.id);
    if (isFunctionGraph && (!previouslySavedGraph || previouslySavedGraph.name !== name)) {
      const nameError = validateTemplateFunctionName(name);
      if (nameError) return rejectName(nameError);
      const duplicate = [...savedGraphs, ...tabs].some((item) => item.id !== graph.id
        && (item.graphType === 'function' || (item.nodes || []).some((node) => isFunctionGraphNodeType(node.type)))
        && item.name?.toLowerCase() === name.toLowerCase());
      if (duplicate) return rejectName(`A function graph named “${name}” already exists.`);
    }
    const renamed = { ...graph, name, isDirty: true };
    const isSaveMode = dialog.mode === 'save' || dialog.mode === 'save-close';
    const wasAlreadySaved = savedGraphs.some((item) => item.id === graph.id);

    setNameDialog(null);
    setNameDialogError('');

    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? renamed : tab));
    setSavedGraphs((previous) => previous.map((item) => item.id === graph.id ? { ...item, name } : item));

    if (isSaveMode || wasAlreadySaved) {
      const saved = await persistGraph(renamed, name);
      if (saved && dialog.mode === 'save-close') {
        closeTabImmediately(graph.id);
      }
    } else {
      arcEvents.emit('toast:notify', { title: 'Name updated', message: `${name} · save to keep this change.`, type: 'success' });
    }
    return { ok: true };
  }, [nameDialog, persistGraph, savedGraphs, tabs, closeTabImmediately]);

  const handleAutoLayout = useCallback(() => {
    if (!localDesktopWorkspace || !activeNodes.length) return;
    const nodes = activeNodes.map((node, index) => ({
      ...node,
      x: 72 + index * 286,
      y: 104 + (index % 2 ? 46 : 0)
    }));
    handleNodesChange(nodes);
  }, [activeNodes, handleNodesChange, localDesktopWorkspace]);

  const handleExportGraph = useCallback(async (targetGraph = null) => {
    const requestedGraph = targetGraph && typeof targetGraph === 'object' && Array.isArray(targetGraph.nodes) ? targetGraph : null;
    const graph = requestedGraph
      ? tabs.find((tab) => tab.id === requestedGraph.id) || requestedGraph
      : tabs.find((tab) => tab.id === activeTabId);
    if (!graph) return;
    if (!Array.isArray(graph.nodes) || !graph.nodes.length) {
      arcEvents.emit('toast:notify', { title: 'Nothing to export', message: 'Add a node to this graph before exporting it.', type: 'warning' });
      return;
    }
    const mediaContentCache = new Map();
    const hydrateMediaReferences = async (value, depth = 0) => {
      if (depth > 40 || !value || typeof value !== 'object') return value;
      if (Array.isArray(value)) return Promise.all(value.map((item) => hydrateMediaReferences(item, depth + 1)));
      let result = Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await hydrateMediaReferences(item, depth + 1)])));
      if (typeof value.id === 'string' && value.id.startsWith('media_') && typeof value.filename === 'string' && typeof value.data !== 'string') {
        if (!mediaContentCache.has(value.id)) {
          mediaContentCache.set(value.id, fetch(apiUrl(`/api/media-assets/${encodeURIComponent(value.id)}/content`), { headers: { 'x-arc-token': authToken } }).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || `Could not load ${value.filename} for export.`);
            return data.data;
          }));
        }
        result.data = await mediaContentCache.get(value.id);
      }
      return result;
    };
    let blob;
    try {
      const exportData = await hydrateMediaReferences({ ...graph });
      delete exportData.isDirty;
      const requirementsResponse = await fetch(apiUrl('/api/graphs/plugin-requirements'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ graph: exportData })
      });
      let requirementsData = {};
      try { requirementsData = await requirementsResponse.json(); } catch {}
      if (!requirementsResponse.ok) throw new Error(requirementsData.error || 'Could not check graph plugin requirements.');
      const payload = { format: 'arc-graph', version: 1, graph: exportData, ...(requirementsData.plugins?.length ? { plugins: requirementsData.plugins } : {}) };
      payload.integrity = { algorithm: 'sha256', digest: await sha256Hex(stableJson(payload)) };
      blob = new Blob([await createArcArchive(payload)], { type: 'application/vnd.arc-studio.graph+zip' });
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Graph export failed', message: error.message || 'Could not calculate the file integrity check.', type: 'error' });
      return;
    }
    const filename = `${(graph.name || 'graph').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.arcgraph`;
    if (desktopMode) {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') {
        arcEvents.emit('toast:notify', { title: 'Graph export failed', message: 'ARC Studio could not save the graph file.', type: 'error' });
        return;
      }
      let exportId = null;
      const toastId = createEditorId('graph_export');
      try {
        exportId = await invoke('begin_graph_export', { filename });
        let writtenBytes = 0;
        let lastReportedProgress = -1;
        arcEvents.emit('toast:notify', { id: toastId, title: 'Saving graph', message: 'Writing the graph file to Downloads.', type: 'info', persistent: true, dismissible: true, loading: true, progress: 0 });
        const writeChunk = async (bytes) => {
          for (let offset = 0; offset < bytes.length; offset += 1024 * 1024) {
            const chunk = bytes.subarray(offset, Math.min(offset + 1024 * 1024, bytes.length));
            await invoke('write_graph_export_chunk', {
              exportId,
              contents: Array.from(chunk)
            });
            writtenBytes += chunk.length;
            const progress = Math.min(99, Math.floor((writtenBytes / blob.size) * 100));
            if (progress !== lastReportedProgress) {
              lastReportedProgress = progress;
              arcEvents.emit('toast:notify', { id: toastId, title: 'Saving graph', message: 'Writing the graph file to Downloads.', type: 'info', persistent: true, dismissible: true, loading: true, progress });
            }
          }
        };
        if (typeof blob.stream === 'function') {
          const reader = blob.stream().getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              await writeChunk(value);
            }
          } catch (error) {
            await reader.cancel().catch(() => {});
            throw error;
          } finally {
            reader.releaseLock();
          }
        } else {
          for (let offset = 0; offset < blob.size; offset += 1024 * 1024) {
            await writeChunk(new Uint8Array(await blob.slice(offset, offset + 1024 * 1024).arrayBuffer()));
          }
        }
        const receipt = await invoke('finish_graph_export', { exportId });
        exportId = null;
        const savedName = String(receipt?.path || filename).split(/[\\/]/).pop();
        arcEvents.emit('toast:notify', {
          id: toastId,
          title: 'Graph exported',
          message: `${receipt?.revealed ? `Saved ${savedName} to Downloads and opened its location.` : `Saved ${savedName} to Downloads.`}`,
          type: 'success',
          persistent: false,
          duration: 5000,
          loading: false,
          progress: 100
        });
        void notifyDesktopInBackground({
          enabled: settings.desktopNotifications,
          title: 'Graph export complete',
          body: `${savedName} is ready in Downloads.`
        });
        if (typeof receipt?.path === 'string') console.info(`ARC Studio graph export saved to ${receipt.path}`);
      } catch (error) {
        if (exportId) await invoke('cancel_graph_export', { exportId }).catch(() => {});
        arcEvents.emit('toast:notify', { id: toastId, title: 'Graph export failed', message: error.message || 'Could not save the graph file.', type: 'error', persistent: false, loading: false, progress: null });
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [activeTabId, authToken, desktopMode, settings.desktopNotifications, tabs]);

  const ensureWorkspaceGraphsSaved = useCallback(async () => {
    if (!authToken) throw new Error('Sign in again before saving graphs.');
    const unsavedTabs = tabs.filter((graph) => graph.isDirty || !savedGraphs.some((saved) => saved.id === graph.id));
    const savedNow = [];
    for (const graph of unsavedTabs) {
      savedNow.push(await saveGraphWithProgress(graph));
    }
    if (savedNow.length) {
      const byId = new Map(savedNow.map((graph) => [graph.id, graph]));
      setSavedGraphs((previous) => [...byId.values(), ...previous.filter((graph) => !byId.has(graph.id))]);
      setTabs((previous) => previous.map((graph) => {
        const saved = byId.get(graph.id);
        return saved ? (sameGraphContent(graph, saved) ? { ...saved, isDirty: false } : mergeGraphEnabled(graph, saved)) : graph;
      }));
    }
  }, [authToken, savedGraphs, saveGraphWithProgress, tabs]);

  const rememberUserGraph = useCallback((graphId, projectId = activeProjectId) => {
    if (!localDesktopWorkspace && currentUser?.id && projectId && typeof graphId === 'string' && graphId) {
      if (projectTabSafeRestorePendingRef.current && projectTabSafeRestoreProjectRef.current === projectId) {
        projectTabSafeRestorePendingRef.current = false;
      }
      safeStorageSet(`arc_project_${projectId}_arc_user_${currentUser.id}_last_graph_id`, graphId);
    }
  }, [activeProjectId, currentUser?.id, localDesktopWorkspace]);

  const handleAddTab = useCallback((sourceGraph = null, { blank = false } = {}) => {
    if (authToken && !workspaceHydrated && !needsSetup) return null;
    if (tabs.length >= MAX_OPEN_GRAPH_TABS) {
      arcEvents.emit('toast:notify', { title: 'Graph tab limit reached', message: 'Close a tab to open another graph. Saved graphs remain available in the Library.', type: 'warning' });
      return null;
    }
    const id = createEditorId('graph');
    const selectedSource = blank ? null : sourceGraph || savedGraphs.find((graph) => graph.id === defaultGraphId) || graphTemplates.find((graph) => graph.id === defaultGraphId);
    const sourceNodes = selectedSource?.nodes || (blank ? [] : [{ id: `node_${Date.now()}`, type: 'event_slash_command', label: 'On Slash Command', x: 72, y: 104, data: { commandName: 'help', description: 'Show help and bot information.' } }]);
    const clonedNodes = structuredClone(sourceNodes);
    const nodeIds = new Map(clonedNodes.map((node) => [node.id, createEditorId('node')]));
    const graph = {
      id,
      ...(activeStudioTabId ? { studioTabsBeforeId: activeStudioTabId } : {}),
      ...(selectedSource?.graphType ? { graphType: selectedSource.graphType } : {}),
      name: sourceGraph ? `${sourceGraph.name || 'Template'} copy` : getNextProjectGraphName([...savedGraphs, ...tabs]),
      variables: structuredClone(selectedSource?.variables || []),
      nodes: clonedNodes.map((node) => ({ ...node, id: nodeIds.get(node.id) })),
      connections: structuredClone(selectedSource?.connections || []).map((connection) => ({ ...connection, id: createEditorId('connection'), sourceNodeId: nodeIds.get(connection.sourceNodeId) || connection.sourceNodeId, targetNodeId: nodeIds.get(connection.targetNodeId) || connection.targetNodeId })),
      isDirty: false
    };
    studioCanvasReturnRef.current = null;
    studioFocusReturnRef.current = null;
    if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
    setActiveStudioTabId(null);
    setTabs((previous) => [...previous, graph]);
    setActiveTabId(id);
    rememberUserGraph(id);
    return graph;
  }, [activeStudioTabId, authToken, defaultGraphId, graphTemplates, needsSetup, rememberUserGraph, savedGraphs, tabs, workspaceHydrated]);

  const handleAddBlankGraph = useCallback(() => handleAddTab(null, { blank: true }), [handleAddTab]);

  const handleAddFunctionGraph = useCallback(() => {
    if (authToken && !workspaceHydrated && !needsSetup) return;
    if (tabs.length >= MAX_OPEN_GRAPH_TABS) {
      arcEvents.emit('toast:notify', { title: 'Graph tab limit reached', message: 'Close a tab to open another graph.', type: 'warning' });
      return;
    }
    const graphId = createEditorId('function');
    const functionName = getNextFunctionGraphName([...savedGraphs, ...tabs]);
    const graph = {
      id: graphId,
      graphType: 'function',
      name: functionName,
      variables: [],
      nodes: [
        { id: `${graphId}_input`, type: 'function_input', label: 'Function Input', x: 72, y: 145, data: { arguments: [
          { paramId: 'param_a', name: 'A', valueType: 'number', optional: false, defaultValue: 0 },
          { paramId: 'param_b', name: 'B', valueType: 'number', optional: false, defaultValue: 0 }
        ] } },
        { id: `${graphId}_add`, type: 'math_add', label: 'Add', x: 390, y: 145, data: {} },
        { id: `${graphId}_scale`, type: 'math_multiply', label: 'Multiply', x: 690, y: 145, data: {} },
        { id: `${graphId}_factor`, type: 'value_number', label: 'Number', x: 390, y: 330, data: { value: 2 } },
        { id: `${graphId}_return`, type: 'function_return', label: 'Return Value', x: 1000, y: 145, data: createDefaultNodeData('function_return') }
      ],
      connections: [
        { id: `${graphId}_wire_a`, sourceNodeId: `${graphId}_input`, sourcePinId: 'arg_param_a', targetNodeId: `${graphId}_add`, targetPinId: 'a' },
        { id: `${graphId}_wire_b`, sourceNodeId: `${graphId}_input`, sourcePinId: 'arg_param_b', targetNodeId: `${graphId}_add`, targetPinId: 'b' },
        { id: `${graphId}_wire_sum`, sourceNodeId: `${graphId}_add`, sourcePinId: 'result', targetNodeId: `${graphId}_scale`, targetPinId: 'a' },
        { id: `${graphId}_wire_factor`, sourceNodeId: `${graphId}_factor`, sourcePinId: 'value', targetNodeId: `${graphId}_scale`, targetPinId: 'b' },
        { id: `${graphId}_wire_result`, sourceNodeId: `${graphId}_scale`, sourcePinId: 'result', targetNodeId: `${graphId}_return`, targetPinId: 'value' }
      ],
      isDirty: false
    };
    studioCanvasReturnRef.current = null;
    studioFocusReturnRef.current = null;
    if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
    setActiveStudioTabId(null);
    setTabs((previous) => [...previous, graph]);
    setActiveTabId(graphId);
    rememberUserGraph(graphId);
    setIsLibraryOpen(false);
  }, [authToken, needsSetup, rememberUserGraph, savedGraphs, tabs, workspaceHydrated]);

  const handleSaveGraphTemplate = useCallback(async (graph) => {
    if (!authToken || !graph) return;
    try {
      const { isDirty, ...snapshot } = graph;
      const res = await fetch(apiUrl('/api/graphs/templates'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify({ graph: snapshot }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save template.');
      setGraphTemplates(data.templates || []);
      arcEvents.emit('toast:notify', { title: 'Template saved', message: data.template.name, type: 'success' });
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Template save failed', message: error.message, type: 'error' });
    }
  }, [authToken]);

  const handleDeleteGraphTemplate = useCallback(async (template) => {
    if (!authToken) return;
    try {
      const res = await fetch(apiUrl(`/api/graphs/templates/${encodeURIComponent(template.id)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete template.');
      setGraphTemplates(data.templates || []);
      setDefaultGraphId(data.defaultGraphId || 'tab_slash_help');
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Template delete failed', message: error.message, type: 'error' });
    }
  }, [authToken]);

  const handleSetDefaultGraph = useCallback(async (graph) => {
    if (!authToken || !graph) return;
    const isCurrentDefault = defaultGraphId === graph.id;
    try {
      if (isCurrentDefault) {
        if (graph.id === 'tab_slash_help') {
          arcEvents.emit('toast:notify', { title: 'Default active', message: 'New graphs already use the standard slash command starter.', type: 'info' });
          return;
        }
        const res = await fetch(apiUrl('/api/graphs/default'), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
          body: JSON.stringify({ graphId: 'tab_slash_help' })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not reset the default graph.');
        setDefaultGraphId(data.defaultGraphId || 'tab_slash_help');
        arcEvents.emit('toast:notify', { title: 'Default removed', message: 'Restored the standard slash command graph for new graphs.', type: 'info' });
        return;
      }

      let targetGraphId = graph.id;
      const isSaved = savedGraphs.some((saved) => saved.id === graph.id) || graphTemplates.some((t) => t.id === graph.id);
      if (!isSaved) {
        const saved = await persistGraph(graph);
        if (!saved) return;
        targetGraphId = saved.id;
      } else if (graph.isDirty) {
        await persistGraph(graph);
      }

      const res = await fetch(apiUrl('/api/graphs/default'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ graphId: targetGraphId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not change the default graph.');
      setDefaultGraphId(data.defaultGraphId);
      arcEvents.emit('toast:notify', { title: 'Default updated', message: `${graph.name || 'Graph'} will be used for new graphs.`, type: 'success' });
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Default update failed', message: error.message, type: 'error' });
    }
  }, [authToken, defaultGraphId, graphTemplates, persistGraph, savedGraphs]);

  const saveAndCloseGraph = useCallback(async (graph) => {
    if (!graph) return;
    const isSaved = savedGraphs.some((saved) => saved.id === graph.id);
    if (!isSaved) {
      if (desktopMode && settings.nativePromptWindows !== false) {
        try {
          await showDesktopPrompt({ kind: 'graph-name', title: 'Save graph', subtitle: 'Choose a name for this graph.', confirmText: 'Save and close', graphId: graph.id, mode: 'save-close', defaultValue: graph.name || '' });
        } catch (error) {
          console.warn('[ARC] Native graph name window is unavailable. Using the in app form.', error);
          setNameDialogError('');
          setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'save-close' });
        }
        return;
      }
      setNameDialogError('');
      setNameDialog({ graphId: graph.id, value: graph.name || '', mode: 'save-close' });
      return;
    }
    if (await persistGraph(graph)) closeTabImmediately(graph.id);
  }, [closeTabImmediately, desktopMode, persistGraph, savedGraphs, settings.nativePromptWindows]);

  const handleCloseTab = useCallback((id) => {
    const closingGraph = tabs.find((tab) => tab.id === id);
    if (!closingGraph) return;
    const initialState = savedGraphs.find((saved) => saved.id === id)
      || initialGraphStatesRef.current.get(id)
      || closingGraph;
    if (sameGraphContent(closingGraph, initialState)) {
      closeTabImmediately(id);
      return;
    }
    if (desktopMode && settings.nativeDialogs !== false) {
      const name = closingGraph.name || 'Untitled graph';
      void showNativeMessage(`“${name}” has unsaved changes.\n\nSave this graph to your Library before closing?`, {
        title: 'Save changes?',
        kind: 'warning',
        buttons: { yes: 'Save and close', no: 'Discard', cancel: 'Cancel' }
      })
        .then(async (choice) => {
          if (choice === 'Discard') closeTabImmediately(id);
          else if (choice === 'Save and close') await saveAndCloseGraph(closingGraph);
        })
        .catch((error) => {
          console.warn('[ARC] Native save changes dialog is unavailable. Using the in app dialog.', error);
          setCloseGraphDialog({ id, name });
        });
      return;
    }
    setCloseGraphDialog({ id, name: closingGraph.name || 'Untitled graph' });
  }, [closeTabImmediately, desktopMode, savedGraphs, saveAndCloseGraph, settings.nativeDialogs, tabs]);

  const handleSaveAndCloseGraph = useCallback(async () => {
    if (!closeGraphDialog) return;
    const graph = tabs.find((tab) => tab.id === closeGraphDialog.id);
    if (!graph) { setCloseGraphDialog(null); return; }
    setCloseGraphDialog(null);
    await saveAndCloseGraph(graph);
  }, [closeGraphDialog, saveAndCloseGraph, tabs]);

  const handleDiscardAndCloseGraph = useCallback(() => {
    if (!closeGraphDialog) return;
    closeTabImmediately(closeGraphDialog.id);
    setCloseGraphDialog(null);
  }, [closeGraphDialog, closeTabImmediately]);

  const handleOpenGraph = useCallback((graph) => {
    if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
    setActiveStudioTabId(null);
    const openTabs = tabsRef.current;
    const existing = openTabs.some((tab) => tab.id === graph.id);
    if (!existing && openTabs.length >= MAX_OPEN_GRAPH_TABS) {
      arcEvents.emit('toast:notify', { title: 'Graph tab limit reached', message: 'Close a tab to open another graph. Saved graphs remain available in the Library.', type: 'warning' });
      return;
    }
    if (isLowEndDevice || !warmTabIds.includes(graph.id)) markGraphLoading(graph.id);
    if (!existing) {
      const openedGraph = { ...graph, isDirty: false };
      tabsRef.current = [...openTabs, openedGraph];
      setTabs((current) => current.some((tab) => tab.id === graph.id) ? current : [...current, openedGraph]);
    }
    setActiveNodes(graph.nodes || []);
    setActiveConnections(graph.connections || []);
    activeNodesGraphIdRef.current = graph.id;
    activeTabIdRef.current = graph.id;
    setActiveTabId(graph.id);
    rememberUserGraph(graph.id);
    setIsLibraryOpen(false);
  }, [activeStudioTabId, discordTextStudio, embedStudio, isLowEndDevice, markGraphLoading, modalStudio, rememberUserGraph, studioWorkspaceTab, warmTabIds]);

  const traceGraphNode = useCallback((graphId, nodeId) => {
    const graph = graphLookup.get(graphId);
    if (!graph || !nodeId) return;
    if (['node', 'components-node'].includes(embedStudio.mode)) setEmbedStudio(null);
    else setEmbedStudio((current) => current?.collabId === embedStudio.collabId ? { ...current, isDirty: false } : current);
    setDiscordTextStudio(null);
    setPermissionStudio(null);
    handleOpenGraph(graph);
    setNodeFocusRequest({ graphId, nodeId, requestId: ++traceRequestIdRef.current });
    const expiresAt = Date.now() + 15000;
    errorPulseUntilRef.current.set(`${graphId}:${nodeId}`, expiresAt);
    setActivePulseGraphId(graphId);
    setActivePulseNodeIds([nodeId]);
    window.setTimeout(() => {
      if (errorPulseUntilRef.current.get(`${graphId}:${nodeId}`) === expiresAt) {
        errorPulseUntilRef.current.delete(`${graphId}:${nodeId}`);
        setActivePulseNodeIds((current) => current.filter((id) => id !== nodeId));
      }
    }, 15000);
  }, [graphLookup, handleOpenGraph]);

  const handleImportGraph = useCallback(async (file) => {
    if (!authToken || !file) return;
    try {
      const parsed = await readArcFilePayload(file, 'arc-graph');
      let integrityWarning = '';
      if (parsed?.format === 'arc-graph') {
        if (!parsed.integrity) integrityWarning = 'This graph has no integrity record. It may be an older export.';
        else {
          const { integrity, ...content } = parsed;
          const expected = await sha256Hex(stableJson(content));
          if (integrity.algorithm !== 'sha256' || integrity.digest !== expected) {
            arcEvents.emit('toast:notify', { title: 'Graph file may be corrupted', message: 'The SHA-256 integrity check failed. The file was not imported.', type: 'warning', duration: 7000 });
            return;
          }
        }
      } else if (/\.arcgraph$/i.test(file.name || '')) integrityWarning = 'This graph has no integrity record. It may be an older export.';
      const graph = parsed?.graph || parsed;
      if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.connections)) throw new Error('Choose a valid ARC Studio graph file.');
      const graphPluginRequirements = Array.isArray(parsed?.plugins) ? parsed.plugins : Array.isArray(graph.pluginRequirements) ? graph.pluginRequirements : [];
      if (!graph.name) graph.name = file.name.replace(/\.arcgraph$|\.arc\.json$|\.json$/i, '').replace(/[_-]+/g, ' ') || 'Imported graph';
      const availableTypes = new Set(getAvailableNodeDefinitions().map((def) => def.type));
      const unknownNodeTypes = [...new Set((graph.nodes || []).map((node) => node.type).filter((type) => type && !availableTypes.has(type)))];
      let unknownNodesWarning = '';
      if (unknownNodeTypes.length > 0) {
        unknownNodesWarning = `This graph contains unknown node types (${unknownNodeTypes.join(', ')}). Update ARC Studio or install the required plugins so they can display and execute.`;
      }
      if (unknownNodeTypes.length > 0 && !graphPluginRequirements.length) {
        const continueWithoutPlugins = await requestConfirmation({
          title: 'Import graph with unsupported nodes?',
          subtitle: graph.name,
          message: `This graph uses node types that are not available in this workspace: ${unknownNodeTypes.slice(0, 8).join(', ')}. Some nodes may not work because their plugins are missing or unsupported.`,
          confirmText: 'Import graph',
          cancelText: 'Cancel',
          variant: 'primary',
          icon: AlertTriangle
        });
        if (!continueWithoutPlugins) return;
      }
      let confirmCollaborativeText = false;
      if (externalCollaborativeWorkspace && hasImportableTextContent(graph)) {
        confirmCollaborativeText = await requestConfirmation({
          title: 'Import collaborative text?',
          subtitle: externalWorkspaceName,
          message: `This graph contains text or request fields. Importing it into “${externalWorkspaceName}” makes this content visible to members with graph read permission and editable by members with graph write permission. Continue?`,
          confirmText: 'Continue import',
          cancelText: 'Cancel',
          variant: 'primary',
          icon: ShieldCheck
        });
        if (!confirmCollaborativeText) return;
      }
      const body = await arcFileToBytes(file);
      const hasAttachments = (graph.nodes || []).some((node) => (node.data?.attachments || []).some((attachment) => typeof attachment.data === 'string' && attachment.data.startsWith('data:')));
      if (hasAttachments) setGraphUploadProgress({ graphId: graph.id || 'import', graphName: graph.name || 'Graph', percent: 0 });
      let data;
      try {
        const requestImport = (importPlugins) => xhrJson(apiUrl('/api/graphs/import'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/vnd.arc-studio.graph+zip', 'x-arc-token': authToken, 'x-arc-confirm-collaborative-text': String(confirmCollaborativeText), 'x-arc-import-plugins': String(importPlugins) },
          body,
          onUploadProgress: hasAttachments ? (percent) => setGraphUploadProgress({ graphId: graph.id || 'import', graphName: graph.name || 'Graph', percent }) : undefined
        });
        let response = await requestImport(false);
        if (response.status === 409 && response.data?.code === 'GRAPH_PLUGIN_IMPORT_CONFIRMATION_REQUIRED') {
          const plugins = Array.isArray(response.data.plugins) ? response.data.plugins : [];
          const pluginLines = plugins.map((plugin) => `${plugin.name} v${plugin.version || 'unknown'} · ${plugin.source}${plugin.available ? ' · already installed' : plugin.installable ? ' · can install' : ' · unavailable'}`);
          const canInstallPlugins = plugins.some((plugin) => plugin.installable);
          const confirmed = await requestConfirmation({
            title: 'Import graph plugins?',
            subtitle: graph.name,
            message: `${pluginLines.join('\n')}\n\n${canInstallPlugins ? 'Only plugins from the default or an already trusted source can be installed. Local plugins are not included in graph files.' : 'Some nodes may not work because these plugins are local, unavailable, or unsupported.'}`,
            confirmText: canInstallPlugins ? 'Install and import' : 'Import graph',
            cancelText: 'Cancel',
            variant: 'primary',
            icon: ShieldCheck
          });
          if (!confirmed) return;
          response = await requestImport(true);
        }
        data = response.data;
        if (!response.ok) {
          const detailMessage = data?.error || data?.detail || (response.status === 413 ? 'This graph payload exceeds the server size limit. Try removing large embedded attachments or reducing the node count.' : 'Could not import this graph.');
          throw new Error(detailMessage);
        }
      } finally {
        if (hasAttachments) setGraphUploadProgress((current) => current?.graphId === (graph.id || 'import') ? null : current);
      }
      const combinedWarning = [integrityWarning, unknownNodesWarning].filter(Boolean).join(' ');
      setSavedGraphs((previous) => [data.graph, ...previous.filter((item) => item.id !== data.graph.id)]);
      handleOpenGraph(data.graph);
      arcEvents.emit('toast:notify', combinedWarning
        ? { title: 'Graph imported with a warning', message: combinedWarning, type: 'warning', duration: 8000 }
        : { title: 'Graph imported', message: `${data.graph.name} added to the Library.`, type: 'success' });
    } catch (error) {
      const corrupted = /integrity|corrupt/i.test(error.message || '');
      arcEvents.emit('toast:notify', { title: corrupted ? 'Graph file may be corrupted' : 'Import failed', message: error.message || 'Could not read this graph file.', type: corrupted ? 'warning' : 'error' });
    }
  }, [authToken, externalCollaborativeWorkspace, externalWorkspaceName, handleOpenGraph, requestConfirmation]);
  desktopGraphImportHandlerRef.current = handleImportGraph;

  const handleDeleteSavedGraphs = useCallback(async (graphs) => {
    const targets = [...new Map(graphs.filter((graph) => graph?.id).map((graph) => [graph.id, graph])).values()];
    if (!authToken || !targets.length) return false;
    const names = targets.slice(0, 3).map((graph) => graph.name || 'Untitled graph').join(', ');
    const extra = targets.length > 3 ? ` and ${targets.length - 3} more` : '';
    const confirmation = targets.length === 1
      ? `Delete “${names}” from the Library? This cannot be undone.`
      : `Delete these ${targets.length} saved graphs from the Library? ${names}${extra}. This cannot be undone.`;
    const confirmed = await requestConfirmation({
      title: targets.length === 1 ? 'Delete saved graph?' : 'Delete saved graphs?',
      subtitle: `${[desktopMode && workspaceMode === 'remote' ? externalWorkspaceName : workspaceLabel, activeProjectName].filter(Boolean).join('/')}/`,
      message: confirmation,
      confirmText: 'Yes',
      cancelText: 'Cancel',
      variant: 'danger',
      icon: Trash2
    });
    if (!confirmed) return false;

    const deletedIds = [];
    let nextDefaultGraphId = null;
    let deleteError = null;
    for (const graph of targets) {
      try {
        const response = await fetch(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Could not delete ${graph.name || 'saved graph'}.`);
        deletedIds.push(graph.id);
        nextDefaultGraphId = data.defaultGraphId || 'tab_slash_help';
      } catch (error) {
        deleteError = error;
        break;
      }
    }

    if (deletedIds.length) {
      const deleted = new Set(deletedIds);
      setSavedGraphs((previous) => previous.filter((graph) => !deleted.has(graph.id)));
      setDefaultGraphId(nextDefaultGraphId || 'tab_slash_help');
      const remaining = tabs.filter((tab) => !deleted.has(tab.id));
      setTabs(remaining);
      if (deleted.has(activeTabId)) setActiveTabId(remaining[0]?.id || null);
    }

    if (deleteError) {
      const message = deletedIds.length
        ? `${deletedIds.length} graph${deletedIds.length === 1 ? '' : 's'} deleted. ${deleteError.message}`
        : deleteError.message;
      arcEvents.emit('toast:notify', { title: 'Delete incomplete', message, type: 'error' });
      return false;
    }
    arcEvents.emit('toast:notify', {
      title: targets.length === 1 ? 'Graph deleted' : 'Graphs deleted',
      message: targets.length === 1 ? names : `${deletedIds.length} graphs removed from the Library`,
      type: 'success'
    });
    return true;
  }, [activeProjectName, activeTabId, authToken, desktopMode, externalWorkspaceName, requestConfirmation, tabs, workspaceLabel, workspaceMode]);
  const handleDeleteSavedGraph = useCallback((graph) => handleDeleteSavedGraphs([graph]), [handleDeleteSavedGraphs]);

  const handleExportBot = useCallback(async (projectId = activeProjectId, skipReview = false, exportOptions = {}) => {
    if (!authToken || exportInFlightRef.current) return;
    const exportProjectId = typeof projectId === 'string' ? projectId : activeProjectId;
    if (!skipReview) {
      const exportGraphs = [...new Map(savedGraphs.map((graph) => [graph.id, graph])).values()];
      const enabledExportGraphs = exportGraphs.filter((graph) => graph.enabled !== false);
      const issues = enabledExportGraphs.flatMap((graph) => {
        const report = validateGraph(graph, graphLookup, botProfile?.intentSummary, projectVariables);
        return [
          ...report.errors.map((message) => ({ graphId: graph.id, nodeId: report.errorNodeIds?.[message], graphName: graph.name || 'Untitled graph', kind: 'error', message })),
          ...report.warnings.map((message) => ({ graphId: graph.id, nodeId: report.warningNodeIds?.[message], graphName: graph.name || 'Untitled graph', kind: 'warning', message }))
        ];
      });
      for (const graph of enabledExportGraphs) for (const node of graph.nodes || []) {
        const definition = BuiltInNodeDefinitions.find((item) => item.type === node.type);
        if (!definition || definition.pluginAdapter) issues.push({ graphId: graph.id, nodeId: node.id, graphName: graph.name || 'Untitled graph', kind: 'error', message: `${node.label || node.type}: this node type is not supported by the standalone bot runtime.` });
      }
      const gatewayIntents = [...new Set([
        'GUILDS',
        'GUILD_EXPRESSIONS',
        ...enabledExportGraphs.flatMap((graph) => (graph.nodes || []).flatMap((node) => (
          BuiltInNodeDefinitions.find((definition) => definition.type === node.type)?.gatewayIntents || []
        )))
      ].map(normalizeGatewayIntentName))].sort();
      const disabledIntents = gatewayIntents.filter((intent) => botProfile?.intentSummary?.some((item) => item.key === intent && item.portalEnabled === false));
      for (const intent of disabledIntents) issues.push({ kind: 'warning', message: `${intent.replaceAll('_', ' ')} is required by the exported graphs but is currently disabled in the Discord Developer Portal.` });
      const permissions = new Set();
      for (const graph of enabledExportGraphs) for (const node of graph.nodes || []) {
        if (['action_send_message', 'action_edit_message'].includes(node.type)) {
          permissions.add('View Channels');
          permissions.add('Send Messages');
          if (node.type === 'action_send_message' && (String(node.data?.thread_id || '').trim() || graph.connections?.some((wire) => wire.targetNodeId === node.id && (wire.targetPinId === 'thread_id' || wire.sourcePinId === 'thread_id')))) permissions.add('Send Messages in Threads');
          if (node.data?.embed || node.data?.blocks?.length || graph.connections?.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'embed')) permissions.add('Embed Links');
          if (node.data?.files?.length || graph.connections?.some((wire) => ['files', 'file_data'].includes(wire.targetPinId) && wire.targetNodeId === node.id)) permissions.add('Attach Files');
        }
        if (node.type === 'action_create_thread') {
          permissions.add('View Channels');
          const typeIsWired = graph.connections?.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'thread_type');
          const rawThreadType = node.data?.thread_type;
          const threadType = [11, '11'].includes(rawThreadType) ? 'public' : [12, '12'].includes(rawThreadType) ? 'private' : String(rawThreadType || 'public').toLowerCase();
          if (typeIsWired || !['public', 'private'].includes(threadType)) {
            permissions.add('Create Public Threads');
            permissions.add('Create Private Threads');
          } else permissions.add(threadType === 'private' ? 'Create Private Threads' : 'Create Public Threads');
        }
        if (node.type === 'action_start_thread_from_message') {
          permissions.add('View Channels');
          permissions.add('Send Messages');
          permissions.add('Create Public Threads');
        }
        if (['action_create_channel', 'action_edit_channel', 'action_delete_channel', 'action_voice_channel_status'].includes(node.type)) permissions.add('Manage Channels');
        if (['action_create_role', 'action_member_role'].includes(node.type)) permissions.add('Manage Roles');
        if (node.type === 'action_voice_state') permissions.add('Move Members');
      }
      const graphNames = exportGraphs.map((graph) => graph.name || 'Untitled graph');
      const usesCryptoNodes = enabledExportGraphs.some((graph) => (graph.nodes || []).some((node) => ['action_crypto_encrypt', 'action_crypto_decrypt'].includes(node.type)));
      let canIncludeBotToken = false;
      let hasBotToken = false;
      try {
        const response = await fetch(apiUrl('/api/bot/state'), { headers: { 'x-arc-token': authToken } });
        if (response.ok) {
          const botState = await response.json();
          canIncludeBotToken = botState.canExportBotToken === true;
          hasBotToken = exportProjectId === activeProjectId && Boolean(botState.hasToken);
        }
      } catch {}
      const summary = {
        graphNames,
        graphCount: exportGraphs.length,
        nodeCount: exportGraphs.reduce((count, graph) => count + (graph.nodes?.length || 0), 0),
        variableCount: exportGraphs.reduce((count, graph) => count + (graph.variables?.length || 0), 0) + projectVariables.length,
        requiredIntents: gatewayIntents,
        requiredPermissions: [...permissions].sort(),
        unsupportedNodeCount: enabledExportGraphs.reduce((count, graph) => count + (graph.nodes || []).filter((node) => {
          const definition = BuiltInNodeDefinitions.find((item) => item.type === node.type);
          return !definition || definition.pluginAdapter;
        }).length, 0),
        runtime: 'Node.js 22 or newer',
        configuration: [
          'The ZIP includes a .env file and an .env.example listing all supported variables.',
          'The bot token is left blank unless you choose to include it.',
          ...(usesCryptoNodes ? ['You can include a generated ARC_CRYPTO_SECRET for AES nodes with no passphrase.'] : [])
        ],
        usesCryptoNodes,
        canIncludeBotToken,
        showBotTokenOption: canIncludeBotToken,
        hasBotToken,
        isActiveProject: exportProjectId === activeProjectId,
        included: ['graphs.json and project-variables.json', 'integrity.json with SHA-256 file hashes', 'src/index.js, src/env.js, and src/engine/{GraphRunner,NodeRegistry,MathOperations,CronSchedule,SafeHttpRequest,PluginStore}.js', 'src/security/CryptoEngine.js', 'Chezcord source and package metadata under chezcord/', 'package.json, README.md, .env, .env.example, and LICENSE']
      };
      setExportReviewSections({});
      const review = {
        projectId: exportProjectId,
        issues,
        summary,
        includeCryptoSecret: usesCryptoNodes,
        includeBotToken: false
      };
      setExportReview(review);
      return;
    }
    exportInFlightRef.current = true;
    setExportInProgress(true);
    const exportId = globalThis.crypto?.randomUUID?.() || `export_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const toastId = `bot-export:${exportProjectId}:${exportId}`;
    const reportProgress = (percent, detail) => arcEvents.emit('toast:notify', {
      id: toastId,
      title: 'Exporting bot',
      message: detail,
      type: 'info',
      persistent: true,
      dismissible: false,
      progress: Math.max(0, Math.min(100, Math.round(percent)))
    });
    try {
      reportProgress(2, 'Preparing graph data');
      const exportRequest = {
        projectId: exportProjectId,
        exportId,
        includeCryptoSecret: exportOptions.includeCryptoSecret === true,
        includeBotToken: exportOptions.includeBotToken === true
      };
      if (desktopMode && typeof window.__TAURI_INTERNALS__?.invoke === 'function') {
        const receipt = await window.__TAURI_INTERNALS__.invoke('download_bot_export', {
          endpoint: apiUrl('/api/graphs/export/bot.zip'),
          token: authToken,
          projectId: exportProjectId,
          exportId,
          includeCryptoSecret: exportOptions.includeCryptoSecret === true,
          includeBotToken: exportOptions.includeBotToken === true
        });
        const revealed = receipt?.revealed === true;
        arcEvents.emit('toast:notify', {
          id: toastId,
          title: 'Bot export ready',
          message: revealed ? 'Saved the bot ZIP to Downloads and opened its location.' : 'Saved the bot ZIP to Downloads.',
          type: 'success',
          persistent: false,
          dismissible: true,
          progress: 100
        });
      } else {
        const fileHandle = typeof window.showSaveFilePicker === 'function'
          ? await window.showSaveFilePicker({ suggestedName: 'arc-bot-export.zip', types: [{ description: 'Standalone bot ZIP', accept: { 'application/zip': ['.zip'] } }] })
          : null;
        if (fileHandle) {
          const response = await fetch(apiUrl('/api/graphs/export/bot.zip'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
            body: JSON.stringify(exportRequest)
          });
          if (!response.ok) {
            let data = {};
            try { data = await response.json(); } catch {}
            throw new Error(data.error || 'Could not export bot.');
          }
          const writable = await fileHandle.createWritable();
          const reader = response.body?.getReader();
          if (!reader) throw new Error('This browser could not stream the bot archive to disk.');
          const total = Number(response.headers.get('content-length')) || 0;
          let received = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              await writable.write(value);
              received += value.byteLength;
              if (total > 0) reportProgress(92 + received / total * 7, `Saving bot ZIP · ${Math.floor(received / total * 100)}%`);
            }
            await writable.close();
          } catch (error) {
            await reader.cancel(error).catch(() => {});
            await writable.abort(error).catch(() => {});
            throw error;
          }
          arcEvents.emit('toast:notify', { id: toastId, title: 'Bot export ready', message: 'Saved the standalone bot ZIP.', type: 'success', persistent: false, dismissible: true, progress: 100 });
        } else {
          const response = await fetch(apiUrl('/api/graphs/export/bot.zip/download-ticket'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
            body: JSON.stringify(exportRequest)
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Could not export bot.');
          const anchor = document.createElement('a');
          anchor.href = apiUrl(data.downloadPath);
          anchor.download = 'arc-bot-export.zip';
          anchor.rel = 'noreferrer';
          anchor.click();
        }
      }
      void notifyDesktopInBackground({
        enabled: settings.desktopNotifications,
        title: 'Bot export complete',
        body: 'Your bot archive is ready.'
      });
    } catch (error) {
      if (error.name === 'AbortError') return;
      const alreadyRunning = /already running for this project/i.test(error.message || '');
      arcEvents.emit('toast:notify', { id: toastId, title: alreadyRunning ? 'Bot export in progress' : 'Export failed', message: alreadyRunning ? 'A collaborator is already building this project export.' : error.message, type: alreadyRunning ? 'info' : 'error', persistent: false, dismissible: true, duration: 5000 });
    } finally {
      exportInFlightRef.current = false;
      setExportInProgress(false);
    }
  }, [activeProjectId, authToken, botProfile?.intentSummary, currentUser, desktopMode, graphLookup, projectVariables, savedGraphs, settings.desktopNotifications, tabs, traceGraphNode]);

  const applyHistorySnapshot = useCallback((snapshot, graphId) => {
    const saved = savedGraphsRef.current.find((graph) => graph.id === graphId);
    const isDirty = saved ? !sameGraphContent(snapshot, saved) : true;
    const restored = { ...snapshot, isDirty };
    setTabs((previous) => previous.map((tab) => tab.id === graphId ? restored : tab));
    if (graphId === activeTabId) {
      setActiveNodes(restored.nodes || []);
      setActiveConnections(restored.connections || []);
    }
  }, [activeTabId]);

  const handleUndo = useCallback(() => {
    if (embedStudioOpenForActiveGraph) {
      if (isClientEditorLockActive(clientEditorLocks, embedStudio?.projectId, embedStudio?.graphId, embedStudio?.collabId)
        || isStudioLockActive(studioLocks, embedStudio?.projectId, embedStudio?.graphId, embedStudio?.collabId)) return;
      const history = embedStudioHistoryRef.current.get(embedStudio?.collabId);
      const previous = history?.past.pop();
      const current = embedStudioRef.current;
      if (!history || !previous || !current) return;
      history.future.push(snapshotEmbedStudio(current));
      history.lastAt = 0;
      const restored = { ...current, ...previous, isDirty: true };
      setEmbedStudio(restored);
      sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'embed', draft: collaborativeEmbedDraft(restored) });
      setHistoryRevision((revision) => revision + 1);
      return;
    }
    if (slashCommandStudioOpenForActiveGraph) {
      if (isClientEditorLockActive(clientEditorLocks, slashCommandStudio?.projectId, slashCommandStudio?.graphId, slashCommandStudio?.collabId)
        || isStudioLockActive(studioLocks, slashCommandStudio?.projectId, slashCommandStudio?.graphId, slashCommandStudio?.collabId)) return;
      const history = slashCommandStudioHistoryRef.current.get(slashCommandStudio?.collabId);
      const previous = history?.past.pop();
      const current = slashCommandStudioRef.current;
      if (!history || !previous || !current) return;
      history.future.push(structuredClone(Array.isArray(current.options) ? current.options : []));
      history.lastAt = 0;
      const restored = { ...current, options: previous, sharedDraft: previous };
      setSlashCommandStudio(restored);
      sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'arguments', draft: { options: previous } });
      setHistoryRevision((revision) => revision + 1);
      return;
    }
    if (isLocked) return;
    const history = historyRef.current.get(activeTabId);
    const previous = history?.past.pop();
    if (!history || !previous || !activeGraph) return;
    history.future.push(snapshotGraph(activeGraph));
    history.lastAt = 0;
    applyHistorySnapshot(previous, activeTabId);
    setHistoryRevision((revision) => revision + 1);
  }, [activeGraph, activeTabId, applyHistorySnapshot, clientEditorLocks, embedStudio?.collabId, embedStudio?.graphId, embedStudio?.projectId, embedStudioOpenForActiveGraph, isLocked, sendCollaborationAction, setEmbedStudio, setSlashCommandStudio, slashCommandStudio?.collabId, slashCommandStudio?.graphId, slashCommandStudio?.projectId, slashCommandStudioOpenForActiveGraph, studioLocks]);

  const handleRedo = useCallback(() => {
    if (embedStudioOpenForActiveGraph) {
      if (isClientEditorLockActive(clientEditorLocks, embedStudio?.projectId, embedStudio?.graphId, embedStudio?.collabId)
        || isStudioLockActive(studioLocks, embedStudio?.projectId, embedStudio?.graphId, embedStudio?.collabId)) return;
      const history = embedStudioHistoryRef.current.get(embedStudio?.collabId);
      const next = history?.future.pop();
      const current = embedStudioRef.current;
      if (!history || !next || !current) return;
      history.past.push(snapshotEmbedStudio(current));
      history.lastAt = 0;
      const restored = { ...current, ...next, isDirty: true };
      setEmbedStudio(restored);
      sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'embed', draft: collaborativeEmbedDraft(restored) });
      setHistoryRevision((revision) => revision + 1);
      return;
    }
    if (slashCommandStudioOpenForActiveGraph) {
      if (isClientEditorLockActive(clientEditorLocks, slashCommandStudio?.projectId, slashCommandStudio?.graphId, slashCommandStudio?.collabId)
        || isStudioLockActive(studioLocks, slashCommandStudio?.projectId, slashCommandStudio?.graphId, slashCommandStudio?.collabId)) return;
      const history = slashCommandStudioHistoryRef.current.get(slashCommandStudio?.collabId);
      const next = history?.future.pop();
      const current = slashCommandStudioRef.current;
      if (!history || !next || !current) return;
      history.past.push(structuredClone(Array.isArray(current.options) ? current.options : []));
      history.lastAt = 0;
      const restored = { ...current, options: next, sharedDraft: next };
      setSlashCommandStudio(restored);
      sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'arguments', draft: { options: next } });
      setHistoryRevision((revision) => revision + 1);
      return;
    }
    if (isLocked) return;
    const history = historyRef.current.get(activeTabId);
    const next = history?.future.pop();
    if (!history || !next || !activeGraph) return;
    history.past.push(snapshotGraph(activeGraph));
    history.lastAt = 0;
    applyHistorySnapshot(next, activeTabId);
    setHistoryRevision((revision) => revision + 1);
  }, [activeGraph, activeTabId, applyHistorySnapshot, clientEditorLocks, embedStudio?.collabId, embedStudio?.graphId, embedStudio?.projectId, embedStudioOpenForActiveGraph, isLocked, sendCollaborationAction, setEmbedStudio, setSlashCommandStudio, slashCommandStudio?.collabId, slashCommandStudio?.graphId, slashCommandStudio?.projectId, slashCommandStudioOpenForActiveGraph, studioLocks]);

  const handleValidateGraph = useCallback(() => {
    if (!activeGraph) return;
    const report = applyIgnoredGraphWarnings(validateGraph(activeGraph, graphLookup, botProfile?.intentSummary, projectVariables), activeProjectId, ignoredGraphWarnings);
    setValidationResult({ ...report, graphId: activeGraph.id, graphName: activeGraph?.name || 'Untitled graph' });
  }, [activeGraph, activeProjectId, graphLookup, botProfile?.intentSummary, projectVariables, ignoredGraphWarnings]);

  const handleOpenGraphReview = useCallback((targetGraph) => {
    if (!targetGraph) return;
    const graph = graphLookup.get(targetGraph.id) || targetGraph;
    handleOpenGraph(graph);
    const report = applyIgnoredGraphWarnings(validateGraph(graph, graphLookup, botProfile?.intentSummary, projectVariables), activeProjectId, ignoredGraphWarnings);
    setValidationResult({ ...report, graphId: graph.id, graphName: graph.name || 'Untitled graph' });
  }, [activeProjectId, botProfile?.intentSummary, graphLookup, handleOpenGraph, ignoredGraphWarnings, projectVariables]);

  const validationStatus = graphValidation.errors.length ? 'error' : graphValidation.warnings.length ? 'warning' : 'success';
  const newNodesUserKey = `${globalThis.location?.origin || 'arc'}:${apiUrl('/api/system/status')}:${desktopMode ? workspaceMode : 'web'}:${currentUser?.id || currentUser?.username || 'guest'}`;

  const makeNode = useCallback((type, position = null, data = null, label = null) => {
    const definition = BuiltInNodeDefinitions.find((item) => item.type === type);
    if (!definition) return null;
    if (!isNodeTypeSupported(type, supportedWorkspaceNodeTypes, failedWorkspaceNodeTypes)) return null;
    const nodeData = data ? structuredClone(data) : createDefaultNodeData(type);
    if (type === 'function_input' && !Array.isArray(nodeData.arguments)) nodeData.arguments = createDefaultNodeData(type).arguments;
    if (['variable_get', 'variable_set'].includes(type) && !availableVariables.some((variable) => variable.id === nodeData.variableId)) nodeData.variableId = '';
    return {
      id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      label: label || definition.label,
      createdAt: new Date().toISOString(),
      x: position?.x ?? 300 + Math.random() * 24,
      y: position?.y ?? 150 + Math.random() * 24,
      data: nodeData
    };
  }, [availableVariables, failedWorkspaceNodeTypes, supportedWorkspaceNodeTypes]);

  const appendNodeToGraph = useCallback((graph, node) => {
    if (!graph || !node || isLocked || !canWriteGraphs || graph.enabled === false) return;
    const additions = Array.isArray(node) ? node : [node];
    if (graph.id === activeTabId) {
      handleNodesChange([...activeNodes, ...additions]);
      return;
    }
    recordHistory(graph.id, { force: true, graph });
    const nextNodes = [...(graph.nodes || []), ...additions];
    setActiveNodes(nextNodes);
    setActiveConnections(graph.connections || []);
    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? { ...tab, nodes: nextNodes, isDirty: true } : tab));
    setActiveTabId(graph.id);
  }, [activeNodes, activeTabId, canWriteGraphs, handleNodesChange, isLocked, recordHistory]);

  const handlePlaceNode = useCallback((type, position = null) => {
    if (isLocked || !canWriteGraphs || activeGraph?.enabled === false) return;
    if (!isNodeTypeSupported(type, supportedWorkspaceNodeTypes, failedWorkspaceNodeTypes)
      || !isNodeTypeCreatable(type, BuiltInNodeDefinitions)) return;
    const targetGraph = activeGraph || handleAddBlankGraph();
    if (!targetGraph) return;
    const graphNodes = targetGraph.nodes || [];
    const isFunctionGraph = targetGraph.graphType === 'function' || graphNodes.some((item) => isFunctionGraphNodeType(item.type));
    if (type === 'function_input') {
      if (!isFunctionGraph && graphNodes.some((item) => String(item.type || '').startsWith('event_'))) {
        arcEvents.emit('toast:notify', { title: 'Function Input cannot use event graphs', message: 'Remove the event trigger first, or create a Function graph.', type: 'warning' });
        return;
      }
      if (graphNodes.some((item) => item.type === 'function_input')) {
        arcEvents.emit('toast:notify', { title: 'Function Input already exists', message: 'This Function graph already has one. Select it and add arguments there.', type: 'warning' });
        return;
      }
      if (!isFunctionGraph) setTabs((previous) => previous.map((tab) => tab.id === targetGraph.id ? { ...tab, graphType: 'function', isDirty: true } : tab));
    }
    if (type === 'function_return' && (targetGraph.graphType !== 'function' || (targetGraph.nodes || []).some((item) => item.type === 'function_return'))) {
      arcEvents.emit('toast:notify', { title: 'Return Value unavailable', message: 'A function graph has one Return Value node. Add multiple outputs to that node instead.', type: 'warning' });
      return;
    }
    if (type === 'function_return_exec' && !isFunctionGraph) {
      if (graphNodes.some((item) => String(item.type || '').startsWith('event_'))) {
        arcEvents.emit('toast:notify', { title: 'RETURN cannot use event graphs', message: 'Create a Function graph to add a RETURN node.', type: 'warning' });
        return;
      }
      setTabs((previous) => previous.map((tab) => tab.id === targetGraph.id ? { ...tab, graphType: 'function', isDirty: true } : tab));
    }
    const center = position || paletteNodePosition || viewportCenterRef.current;
    const node = makeNode(type, nodeTopLeftAtCenter(type, center));
    appendNodeToGraph(targetGraph, node);
    setPaletteNodePosition(null);
    recordLibraryItemUsage(activeProjectId, 'nodes', type);
  }, [activeGraph, activeProjectId, appendNodeToGraph, canWriteGraphs, failedWorkspaceNodeTypes, handleAddBlankGraph, isLocked, makeNode, paletteNodePosition, supportedWorkspaceNodeTypes]);

  const openPaletteAt = useCallback((position = null) => {
    if (isLocked || !canWriteGraphs || activeGraph?.enabled === false) return;
    const validPosition = Number.isFinite(position?.x) && Number.isFinite(position?.y) ? position : null;
    setPaletteNodePosition(validPosition || viewportCenterRef.current);
    setIsPaletteOpen(true);
  }, [activeGraph, canWriteGraphs, isLocked]);

  const handleDropNode = useCallback((payload, position) => {
    if (isLocked || !canWriteGraphs || activeGraph?.enabled === false) return;
    const requestedTypes = payload?.type === 'multi-node'
      ? payload.nodeTypes || []
      : [payload?.type === 'graph-call' ? 'function_call' : payload?.type === 'prefab' ? nodePrefabs.find((item) => item.id === payload.prefabId)?.node?.type : payload?.type === 'embed-asset' ? 'build_embed' : payload?.type === 'modal-asset' ? 'build_modal' : payload?.type === 'variable-get' ? 'variable_get' : payload?.nodeType].filter(Boolean);
    if (requestedTypes.length && !requestedTypes.some((type) => isNodeTypeSupported(type, supportedWorkspaceNodeTypes, failedWorkspaceNodeTypes))) return;
    const targetGraph = activeGraph || handleAddBlankGraph();
    if (!targetGraph) return;
    const graphNodes = targetGraph.nodes || [];
    const isFunctionGraph = targetGraph.graphType === 'function' || graphNodes.some((item) => isFunctionGraphNodeType(item.type));
    if (requestedTypes.includes('function_input')) {
      if (!isFunctionGraph && (graphNodes.some((item) => String(item.type || '').startsWith('event_')) || requestedTypes.some((item) => String(item || '').startsWith('event_')))) {
        arcEvents.emit('toast:notify', { title: 'Function Input cannot use event graphs', message: 'Remove the event trigger first, or create a Function graph.', type: 'warning' });
        return;
      }
      if (graphNodes.some((item) => item.type === 'function_input') || requestedTypes.filter((type) => type === 'function_input').length > 1) {
        arcEvents.emit('toast:notify', { title: 'Function Input already exists', message: 'This Function graph already has one. Select it and add arguments there.', type: 'warning' });
        return;
      }
      if (!isFunctionGraph) setTabs((previous) => previous.map((tab) => tab.id === targetGraph.id ? { ...tab, graphType: 'function', isDirty: true } : tab));
    }
    if (requestedTypes.includes('function_return') && (targetGraph.graphType !== 'function' || (targetGraph.nodes || []).some((item) => item.type === 'function_return') || requestedTypes.filter((type) => type === 'function_return').length > 1)) {
      arcEvents.emit('toast:notify', { title: 'Return Value unavailable', message: 'A function graph has one Return Value node. Add multiple outputs to that node instead.', type: 'warning' });
      return;
    }
    if (requestedTypes.includes('function_return_exec') && !isFunctionGraph) {
      if (graphNodes.some((item) => String(item.type || '').startsWith('event_')) || requestedTypes.some((type) => String(type || '').startsWith('event_'))) {
        arcEvents.emit('toast:notify', { title: 'RETURN cannot use event graphs', message: 'Create a Function graph to add a RETURN node.', type: 'warning' });
        return;
      }
      setTabs((previous) => previous.map((tab) => tab.id === targetGraph.id ? { ...tab, graphType: 'function', isDirty: true } : tab));
    }
    const placement = position || nodeTopLeftAtCenter(
      payload?.type === 'graph-call' ? 'function_call' : payload?.type === 'prefab' ? nodePrefabs.find((item) => item.id === payload.prefabId)?.node?.type : payload?.type === 'embed-asset' ? 'build_embed' : payload?.type === 'modal-asset' ? 'build_modal' : payload?.nodeType,
      viewportCenterRef.current
    );
    let nodesToAdd = [];
    if (payload?.type === 'multi-node') {
      nodesToAdd = (payload.nodeTypes || []).map((type, index) => makeNode(type, { x: placement.x + (index % 3) * 220, y: placement.y + Math.floor(index / 3) * 150 })).filter(Boolean);
    } else if (payload?.type === 'variable-get') {
      const variables = Array.isArray(payload.variables) && payload.variables.length ? payload.variables : [payload.data || {}];
      nodesToAdd = variables.filter((item) => availableVariables.some((variable) => variable.id === item.variableId && (variable.scope || 'graph') === (item.scope || 'graph')))
        .map((item, index) => makeNode('variable_get', { x: placement.x + (index % 3) * 220, y: placement.y + Math.floor(index / 3) * 150 }, { variableId: item.variableId, scope: item.scope || 'graph' })).filter(Boolean);
      if (!nodesToAdd.length) return;
    }
    let node;
    if (payload?.type === 'graph-call') {
      const graph = graphLookup.get(payload.graphId);
      if (!graph || graph.id === targetGraph.id) return;
      node = makeNode('function_call', placement, { graphId: graph.id }, `Call ${graph.name || 'Graph'}`);
    } else if (payload?.type === 'prefab') {
      const prefab = nodePrefabs.find((item) => item.id === payload.prefabId);
      if (!prefab?.node) return;
      node = makeNode(prefab.node.type, placement, prefab.node.data, prefab.node.label || prefab.name);
    } else if (payload?.type === 'embed-asset') {
      node = makeNode('build_embed', placement, { blocks: structuredClone(payload.blocks || []), components: structuredClone(payload.components || []), attachments: structuredClone(payload.attachments || []), embedName: payload.name || 'Untitled embed' }, payload.name || 'Embed');
    } else if (payload?.type === 'modal-asset') {
      node = makeNode('build_modal', placement, { modal: structuredClone(payload.modal || createDefaultModal()) }, payload.name || 'Show Popup Modal');
    } else {
      node = makeNode(payload?.nodeType, placement);
    }
    if (nodesToAdd.length) appendNodeToGraph(targetGraph, nodesToAdd);
    else if (node) appendNodeToGraph(targetGraph, node);

    if (payload?.type === 'multi-node') {
      for (const type of payload.nodeTypes || []) recordLibraryItemUsage(activeProjectId, 'nodes', type);
    } else if (payload?.type === 'graph-call') {
      recordLibraryItemUsage(activeProjectId, 'graphs', payload.graphId);
    } else if (payload?.type === 'embed-asset' || payload?.type === 'modal-asset') {
      recordLibraryItemUsage(activeProjectId, 'embeds', payload.id);
    } else if (payload?.nodeType) {
      recordLibraryItemUsage(activeProjectId, 'nodes', payload.nodeType);
    } else if (payload?.type === 'prefab') {
      const prefab = nodePrefabs.find((item) => item.id === payload.prefabId);
      if (prefab?.node?.type) recordLibraryItemUsage(activeProjectId, 'nodes', prefab.node.type);
    }
  }, [activeGraph, activeProjectId, appendNodeToGraph, availableVariables, canWriteGraphs, graphLookup, handleAddBlankGraph, isLocked, makeNode, nodePrefabs, supportedWorkspaceNodeTypes]);

  const handleRequestSaveNodePrefab = useCallback(async (node) => {
    if (!node) return;
    const defaultName = node.label || BuiltInNodeDefinitions.find((definition) => definition.type === node.type)?.label || 'Node';
    if (desktopMode) {
      const name = await requestPrompt({ title: 'Save node prefab', subtitle: 'Add this configured node to Saved nodes.', label: 'Node name', defaultValue: defaultName, maxLength: 80, confirmText: 'Save node', required: true });
      if (name === null || !name.trim()) return;
      const cleanName = name.trim();
      const savedNode = { ...structuredClone(node), id: undefined, x: undefined, y: undefined };
      const prefab = { id: `prefab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: cleanName, node: savedNode };
      const next = [prefab, ...nodePrefabs];
      setNodePrefabs(next);
      safeStorageSet('arc_node_prefabs', JSON.stringify(next));
      arcEvents.emit('toast:notify', { title: 'Node saved', message: `${cleanName} added to Saved nodes.`, type: 'success' });
      return;
    }
    setNodePrefabError('');
    setNodePrefabDialog({ node: structuredClone(node), name: defaultName });
  }, [desktopMode, nodePrefabs, requestPrompt]);

  const handleSaveNodePrefab = useCallback((event) => {
    event?.preventDefault?.();
    const name = String(nodePrefabDialog?.name || '').trim();
    if (!name) { setNodePrefabError('Enter a name for this saved node.'); return; }
    const node = { ...nodePrefabDialog.node, id: undefined, x: undefined, y: undefined };
    const prefab = { id: `prefab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name, node };
    const next = [prefab, ...nodePrefabs];
    setNodePrefabs(next);
    safeStorageSet('arc_node_prefabs', JSON.stringify(next));
    setNodePrefabDialog(null);
    arcEvents.emit('toast:notify', { title: 'Node saved', message: `${name} added to Saved nodes.`, type: 'success' });
  }, [nodePrefabDialog, nodePrefabs]);

  const handleDeleteNodePrefab = useCallback((prefab) => {
    const next = nodePrefabs.filter((item) => item.id !== prefab.id);
    setNodePrefabs(next);
    safeStorageSet('arc_node_prefabs', JSON.stringify(next));
  }, [nodePrefabs]);

  const openDiscordTextStudio = useCallback((node, fieldKey, label, value, maxLength, applyValue, parentStudioId = '', parentBlockContext = null, routeOverride = null, standaloneTab = false, language = '', plainText = false) => {
    if ((!activeGraph && !applyValue) || !activeProjectId || (!applyValue && (!node?.id || !fieldKey))) return;
    if (node?.id) studioFocusReturnRef.current = { graphId: activeGraph.id, nodeId: node.id };
    const graphId = activeGraph?.id || null;
    const previewNode = node || activeNodes.find((item) => item.id === embedStudio?.nodeId);
    const previewGraph = { nodes: activeNodes, connections: activeConnections };
    const collabId = routeOverride?.kind === 'text-variable'
      ? `text:${activeProjectId}:variable:${routeOverride.scope}:${routeOverride.scope === 'graph' ? graphId || 'workspace' : 'project'}:${routeOverride.variableId}`
      : `text:${activeProjectId}:${graphId || 'workspace'}:${parentStudioId || `${node?.id || 'inline'}:${fieldKey || label}`}`;
    const initialText = String(value ?? '');
    const route = routeOverride || (parentBlockContext && embedStudio ? {
      kind: 'embed-text', nodeId: embedStudio.nodeId || '', mode: embedStudio.mode,
      assetId: embedStudio.mode === 'asset' ? embedStudio.id : '',
      tab: embedStudio.route?.tab,
      blockId: parentBlockContext.blockId, blockKey: parentBlockContext.blockKey, blockCollection: parentBlockContext.blockCollection,
      label: String(label || ''), maxLength: Number(maxLength) || 0
    } : parentBlockContext && node?.id ? {
      kind: 'node-embed-text', nodeId: node.id, blockId: parentBlockContext.blockId,
      blockKey: parentBlockContext.blockKey, label: String(label || ''), maxLength: Number(maxLength) || 0
    } : node?.id ? {
      kind: 'text-node', nodeId: node.id, fieldKey, label: String(label || ''), maxLength: Number(maxLength) || 0
    } : null);
    const projectScopedStudio = ((standaloneTab || route?.standaloneTab) && !(route?.kind === 'text-variable' && route?.scope === 'graph'))
      || Boolean(parentStudioId && embedStudio?.standaloneTab);
    const studioTemplateVariables = projectScopedStudio ? projectVariables : availableVariables;
    textCollaborationRef.current.set(collabId, { baseText: initialText, localText: initialText, caret: 0 });
    const studio = {
      projectId: activeProjectId,
      graphId,
      collabId,
      route,
      standaloneTab: Boolean(standaloneTab || route?.standaloneTab),
      language,
      plainText,
      readOnly: Boolean(routeOverride?.readOnly || route?.readOnly),
      nodeId: node?.id || null,
      fieldKey,
      label,
      value: initialText,
      localDraft: initialText,
      maxLength,
      templateVariables: studioTemplateVariables,
      templateValuePaths: getTemplateValuePaths(activeGraph, node, studioTemplateVariables, mediaAssets, callableGraphs),
      templatePreviewValues: getTemplatePreviewInputs(previewGraph, previewNode, studioTemplateVariables),
      templateSuggestions: getTemplateSocketSuggestions(activeGraph, node).filter((item) => !availableVariables.some((variable) => variable.name?.toLowerCase() === item.name.toLowerCase())),
      applyValue,
      parentBlockContext
    };
    if (studio.standaloneTab) openStudioInWorkspaceTab('text', { id: collabId, kind: 'text', label: String(label || 'Text Studio'), route: studio.route }, () => setDiscordTextStudio(studio));
    else requestStudioOpen('text', () => setDiscordTextStudio(studio), Boolean(parentStudioId));
  }, [activeGraph, activeConnections, activeNodes, activeProjectId, availableVariables, callableGraphs, embedStudio, mediaAssets, openStudioInWorkspaceTab, projectVariables, requestStudioOpen]);

  const openVariableTextEditor = useCallback((variable, scope, isReadOnly = false) => {
    const targetGraphId = activeTabId;
    setVariableScope(scope === 'graph' ? 'graph' : 'project');
    const structured = variable.type === 'array' || variable.type === 'object';
    const initialValue = structured ? JSON.stringify(variable.initialValue ?? (variable.type === 'array' ? [] : {}), null, 2) : String(variable.initialValue ?? '');
    const applyValue = (text) => {
      if (isReadOnly) return true;
      let initialValue = text;
      if (structured) {
        try {
          initialValue = JSON.parse(text);
          if (variable.type === 'array' ? !Array.isArray(initialValue) : !initialValue || typeof initialValue !== 'object' || Array.isArray(initialValue)) throw new Error('The JSON value has the wrong shape.');
          if (JSON.stringify(initialValue).length > 10000) throw new Error('Variable values are limited to 10,000 characters.');
        } catch (error) {
          arcEvents.emit('toast:notify', { title: 'Variable not updated', message: error.message === 'The JSON value has the wrong shape.' || error.message.startsWith('Variable values') ? error.message : 'Enter valid JSON before applying this value.', type: 'error' });
          return false;
        }
      } else initialValue = String(text).slice(0, 10000);
      const source = scope === 'project' ? projectVariables : (tabs.find((tab) => tab.id === targetGraphId)?.variables || []);
      const next = source.map((item) => item.id === variable.id ? { ...item, initialValue } : item);
      if (scope === 'project') handleProjectVariablesChange(next);
      else if (activeTabId === targetGraphId) handleVariablesChange(next);
      else {
        const targetGraph = tabs.find((tab) => tab.id === targetGraphId);
        if (!targetGraph) return false;
        recordHistory(targetGraphId, { graph: targetGraph });
        setTabs((current) => current.map((tab) => tab.id === targetGraphId ? { ...tab, variables: next, isDirty: true } : tab));
      }
      return true;
    };
    const variableLabel = `${variable.name}${structured ? ' · JSON' : ''} · ${scope === 'project' ? 'Project' : 'Graph'}`;
    openDiscordTextStudio(null, null, variableLabel, initialValue, 12000, applyValue, '', null, {
      kind: 'text-variable', scope, variableId: variable.id, label: variableLabel, maxLength: 12000, readOnly: isReadOnly, standaloneTab: true
    });
  }, [activeTabId, handleProjectVariablesChange, handleVariablesChange, openDiscordTextStudio, projectVariables, recordHistory, tabs]);

  const openPermissionStudio = useCallback((node, routeMode = '') => {
    if (!node?.id || !activeGraph || !activeProjectId) return;
    studioFocusReturnRef.current = { graphId: activeGraph.id, nodeId: node.id };
    const definition = BuiltInNodeDefinitions.find((item) => item.type === node.type);
    const mode = routeMode || (node.type === 'data_permission_overwrites' ? 'overwrites' : ['event_slash_command', 'event_user_command', 'event_message_command'].includes(node.type) ? 'command' : 'role');
    const studio = {
      projectId: activeProjectId,
      graphId: activeGraph.id,
      nodeId: node.id,
      route: { kind: 'permission', nodeId: node.id, mode, label: node.label || definition?.label || node.type },
      mode,
      nodeName: node.label || definition?.label || node.type,
      data: mode === 'command'
        ? { ...structuredClone(node.data || {}), permissions: String(node.data?.defaultMemberPermissions ?? '') }
        : structuredClone(node.data || {}),
      connectedTargetIds: activeConnections.filter((wire) => wire.targetNodeId === node.id && /^target_id_\d+$/.test(wire.targetPinId)).map((wire) => wire.targetPinId),
      permissionsConnected: activeConnections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'permissions')
    };
    requestStudioOpen('permission', () => setPermissionStudio(studio));
  }, [activeGraph, activeConnections, activeProjectId, requestStudioOpen]);

  const applyPermissionStudio = useCallback((data) => {
    if (!permissionStudio) return;
    const graph = tabs.find((tab) => tab.id === permissionStudio.graphId);
    if (!graph || permissionStudio.projectId !== activeProjectId) { setPermissionStudio(null); return; }
    const appliedData = permissionStudio.mode === 'command'
      ? { defaultMemberPermissions: data.permissions }
      : data;
    const nextNodes = (graph.nodes || []).map((node) => node.id === permissionStudio.nodeId ? { ...node, data: { ...node.data, ...appliedData } } : node);
    recordHistory(graph.id, { graph });
    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? { ...tab, nodes: nextNodes, isDirty: true } : tab));
    if (activeTabId === graph.id) setActiveNodes(nextNodes);
    setPermissionStudio(null);
  }, [activeProjectId, activeTabId, permissionStudio, recordHistory, tabs]);

  const openSlashCommandStudio = useCallback((node) => {
    if (!node?.id || node.type !== 'event_slash_command' || !activeGraph || !activeProjectId) return;
    studioFocusReturnRef.current = { graphId: activeGraph.id, nodeId: node.id };
    const collabId = `arguments:${activeProjectId}:${activeGraph.id}:${node.id}`;
    const options = addSlashOptionEditorIds(structuredClone(Array.isArray(node.data?.options) ? node.data.options : []), node.id);
    slashCommandBaseRef.current.set(collabId, options);
    const studio = {
      projectId: activeProjectId,
      graphId: activeGraph.id,
      nodeId: node.id,
      route: { kind: 'arguments', nodeId: node.id },
      collabId,
      commandName: String(node.data?.commandName || ''),
      options,
      sharedDraft: options
    };
    requestStudioOpen('arguments', () => setSlashCommandStudio(studio));
  }, [activeGraph, activeProjectId, requestStudioOpen, setSlashCommandStudio]);

  const updateSlashCommandStudioDraft = useCallback((options, isStructural = false) => {
    const current = slashCommandStudioRef.current;
    if (!current || isClientEditorLockActive(clientEditorLocks, current.projectId, current.graphId, current.collabId)
      || isStudioLockActive(studioLocks, current.projectId, current.graphId, current.collabId)) return;
    recordSlashCommandStudioHistory(current, isStructural);
    sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'arguments', draft: { options } });
    setSlashCommandStudio((prev) => prev?.collabId === current.collabId ? { ...prev, options, sharedDraft: options } : prev);
  }, [clientEditorLocks, sendCollaborationAction, setSlashCommandStudio, studioLocks]);

  const applySlashCommandStudio = useCallback((options) => {
    if (!slashCommandStudio || isClientEditorLockActive(clientEditorLocks, slashCommandStudio.projectId, slashCommandStudio.graphId, slashCommandStudio.collabId)
      || isStudioLockActive(studioLocks, slashCommandStudio.projectId, slashCommandStudio.graphId, slashCommandStudio.collabId)) return;
    const graph = tabs.find((tab) => tab.id === slashCommandStudio.graphId);
    if (!graph || slashCommandStudio.projectId !== activeProjectId) { setSlashCommandStudio(null); return; }
    const nextNodes = (graph.nodes || []).map((node) => node.id === slashCommandStudio.nodeId ? { ...node, data: { ...node.data, options } } : node);
    recordHistory(graph.id, { graph });
    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? { ...tab, nodes: nextNodes, isDirty: true } : tab));
    if (activeTabId === graph.id) setActiveNodes(nextNodes);
    setSlashCommandStudio(null);
  }, [activeProjectId, activeTabId, clientEditorLocks, recordHistory, slashCommandStudio, studioLocks, tabs]);

  const openModalStudioForNode = useCallback((node) => {
    if (!node?.id || !activeGraph || !activeProjectId) return;
    studioFocusReturnRef.current = { graphId: activeGraph.id, nodeId: node.id };
    const studio = {
      projectId: activeProjectId,
      graphId: activeGraph.id,
      collabId: `modal:${activeProjectId}:${activeGraph.id}:node:${node.id}`,
      nodeId: node.id,
      route: { kind: 'popup-modal', nodeId: node.id },
      nodeName: node.label || BuiltInNodeDefinitions.find((item) => item.type === node.type)?.label || 'Show Popup Modal',
      modal: structuredClone(node.data?.modal || createDefaultModal())
    };
    modalStudioBaseRef.current.set(studio.collabId, { name: studio.nodeName || '', modal: structuredClone(studio.modal) });
    requestStudioOpen('popup-modal', () => setModalStudio(studio));
  }, [activeGraph, activeProjectId, requestStudioOpen]);

  const updateModalStudioDraft = useCallback((modal) => {
    setModalStudio((current) => {
      if (!current || isClientEditorLockActive(clientEditorLocks, current.projectId, current.graphId, current.collabId)
        || isStudioLockActive(studioLocks, current.projectId, current.graphId, current.collabId)) return current;
      const next = { ...current, modal, isDirty: true };
      const draft = { name: next.name || '', modal: next.modal || {} };
      if (current.collabId) {
        sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'popup-modal', draft });
      }
      return next;
    });
  }, [clientEditorLocks, sendCollaborationAction, studioLocks]);

  const applyModalStudio = useCallback((modal) => {
    if (!modalStudio || isClientEditorLockActive(clientEditorLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId)
      || isStudioLockActive(studioLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId)) return;
    const graph = tabs.find((tab) => tab.id === modalStudio.graphId);
    if (!graph || modalStudio.projectId !== activeProjectId) { setModalStudio(null); return; }
    const nextNodes = (graph.nodes || []).map((node) => node.id === modalStudio.nodeId
      ? { ...node, data: { ...node.data, modal } }
      : node);
    recordHistory(graph.id, { graph });
    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? { ...tab, nodes: nextNodes, isDirty: true } : tab));
    if (activeTabId === graph.id) setActiveNodes(nextNodes);
    setModalStudio(null);
  }, [activeProjectId, activeTabId, clientEditorLocks, modalStudio, recordHistory, studioLocks, tabs]);

  const updateEmbedStudioBlockValue = useCallback((blockId, fieldKey, value, blockCollection = 'blocks') => {
    const current = embedStudioRef.current;
    if (!current || isClientEditorLockActive(clientEditorLocks, current.projectId, current.graphId, current.collabId)
      || isStudioLockActive(studioLocks, current.projectId, current.graphId, current.collabId)) return;
    recordEmbedStudioHistory(current);
    const patchNodes = (nodes) => (nodes || []).map((block) => {
      if (block.id === blockId) {
        const path = String(fieldKey || '').split('.');
        const updated = { ...block };
        let target = updated;
        for (const key of path.slice(0, -1)) { target[key] = Array.isArray(target[key]) ? [...target[key]] : { ...(target[key] || {}) }; target = target[key]; }
        target[path.at(-1)] = value;
        return updated;
      }
      return Array.isArray(block.children) ? { ...block, children: patchNodes(block.children) } : block;
    });
    const collection = blockCollection === 'componentsV2Layout' ? 'componentsV2Layout' : 'blocks';
    const next = { ...current, [collection]: patchNodes(current[collection] || []), isDirty: true };
    setEmbedStudio(next);
    sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'embed', draft: collaborativeEmbedDraft(next) });
  }, [clientEditorLocks, sendCollaborationAction, setEmbedStudio, studioLocks]);

  const applyDiscordTextStudio = useCallback((value) => {
    if (!discordTextStudio) return false;
    if (isClientEditorLockActive(clientEditorLocks, discordTextStudio.projectId, discordTextStudio.graphId, discordTextStudio.collabId)
      || isStudioLockActive(studioLocks, discordTextStudio.projectId, discordTextStudio.graphId, discordTextStudio.collabId)) return false;
    if (discordTextStudio.projectId !== activeProjectId) { setDiscordTextStudio(null); if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId); return false; }
    const nextValue = String(value);
    if (typeof discordTextStudio.applyValue === 'function') {
      if (discordTextStudio.applyValue(nextValue) === false) return false;
      setDiscordTextStudio(null);
      if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId);
      return true;
    }
    const graph = tabs.find((tab) => tab.id === discordTextStudio.graphId);
    if (!graph) { setDiscordTextStudio(null); if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId); return false; }
    if (discordTextStudio.parentBlockContext) {
      updateEmbedStudioBlockValue(discordTextStudio.parentBlockContext.blockId, discordTextStudio.parentBlockContext.blockKey, nextValue);
      setDiscordTextStudio(null);
      if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId);
      return true;
    }
    const nextNodes = (graph.nodes || []).map((node) => node.id === discordTextStudio.nodeId
      ? { ...node, data: { ...node.data, [discordTextStudio.fieldKey]: nextValue } }
      : node);
    recordHistory(graph.id, { graph });
    setTabs((previous) => previous.map((tab) => tab.id === graph.id ? { ...tab, nodes: nextNodes, isDirty: true } : tab));
    if (activeTabId === graph.id) setActiveNodes(nextNodes);
    setDiscordTextStudio(null);
    if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId);
    return true;
  }, [activeProjectId, activeTabId, clientEditorLocks, clearStudioWorkspaceTab, discordTextStudio, recordHistory, studioLocks, tabs, updateEmbedStudioBlockValue]);

  const openEmbedStudioForNode = useCallback((node, routeOverride = null) => {
    if (node?.id && activeTabId) studioFocusReturnRef.current = { graphId: activeTabId, nodeId: node.id };
    const isComponentsBuilderNode = node.type === 'build_components';
    const isMessageComponentsNode = isComponentsBuilderNode || ['action_send_message', 'action_reply_interaction', 'action_edit_message', 'action_edit_interaction_reply'].includes(node.type);

    const embedWire = activeConnections.find((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'embed');
    const embedSourceNode = embedWire ? activeNodes.find((n) => n.id === embedWire.sourceNodeId) : null;
    let initialBlocks = embedSourceNode?.data?.blocks
      ? structuredClone(getEmbedBlocks(embedSourceNode.data))
      : node.data?.blocks
        ? structuredClone(getEmbedBlocks(node.data))
        : [];

    const wiredFields = {};
    if (node.type === 'build_embed') {
      if (!Array.isArray(node.data?.blocks)) {
        const legacyWires = activeConnections.filter((item) => item.targetNodeId === node.id);
        let migratedBlocks = [...initialBlocks];
        for (const wire of legacyWires) {
          const legacyField = LEGACY_EMBED_PIN_FIELDS[wire.targetPinId];
          if (legacyField && !migratedBlocks.some((block) => block.type === legacyField[0])) migratedBlocks.push(createEmbedBlock(legacyField[0]));
          if (wire.targetPinId === 'timestamp') {
            const timestamp = migratedBlocks.find((block) => block.type === 'timestamp');
            if (timestamp) timestamp.now = false;
            else migratedBlocks.push({ ...createEmbedBlock('timestamp'), now: false });
          }
          const legacyFieldPin = /^field_(.+)_(name|value)$/.exec(wire.targetPinId);
          if (legacyFieldPin && !migratedBlocks.some((block) => block.id === legacyFieldPin[1])) migratedBlocks.push({ id: legacyFieldPin[1], type: 'field', name: '', value: '', inline: false });
        }
        initialBlocks = migratedBlocks;
      }
      const blockPins = embedBlockPins(initialBlocks, availableVariables);
      const sourcePinLabel = (wire) => {
        const sourceNode = activeNodes.find((item) => item.id === wire.sourceNodeId);
        if (!sourceNode) return wire.sourcePinId;
        if (sourceNode.type === 'variable_get') return availableVariables.find((variable) => variable.id === sourceNode.data?.variableId)?.name || 'Value';
        if (sourceNode.type === 'function_input') return sourceNode.data?.name || 'Value';
        const sourceDefinition = BuiltInNodeDefinitions.find((item) => item.type === sourceNode.type);
        const dynamicPins = sourceNode.type === 'build_embed' ? embedBlockPins(getEmbedBlocks(sourceNode.data || {}), availableVariables) : [];
        return [...(sourceDefinition?.outputs || []), ...dynamicPins].find((pin) => pin.id === wire.sourcePinId)?.label || wire.sourcePinId;
      };
      const makeToken = (label) => {
        const words = String(label || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').match(/[A-Za-z0-9]+/g) || [];
        return words.map((word, index) => index ? `${word[0].toUpperCase()}${word.slice(1)}` : `${word[0].toLowerCase()}${word.slice(1)}`).join('') || 'value';
      };
      for (const wire of activeConnections.filter((item) => item.targetNodeId === node.id)) {
        let targetPin = blockPins.find((pin) => pin.id === wire.targetPinId);
        if (!targetPin && LEGACY_EMBED_PIN_FIELDS[wire.targetPinId]) {
          const [type, key] = LEGACY_EMBED_PIN_FIELDS[wire.targetPinId];
          const block = initialBlocks.find((item) => item.type === type);
          if (block) targetPin = blockPins.find((pin) => pin.id === `block_${block.id}_${key}`);
        }
        if (!targetPin) {
          const legacyField = /^field_(.+)_(name|value)$/.exec(wire.targetPinId);
          if (legacyField) targetPin = blockPins.find((pin) => pin.id === `block_${legacyField[1]}_${legacyField[2]}`);
        }
        if (!targetPin) continue;
        const label = sourcePinLabel(wire);
      wiredFields[targetPin.id] = { label, source: `${activeNodes.find((item) => item.id === wire.sourceNodeId)?.label || BuiltInNodeDefinitions.find((item) => item.type === activeNodes.find((entry) => entry.id === wire.sourceNodeId)?.type)?.label || 'Node'} · ${label}`, token: `{{${makeToken(label)}}}` };
      }
    }

    const componentsWire = activeConnections.find((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'components');
    const compSourceNode = componentsWire ? activeNodes.find((n) => n.id === componentsWire.sourceNodeId) : null;
    const initialComponents = compSourceNode?.data?.components?.length
      ? structuredClone(compSourceNode.data.components)
      : Array.isArray(node.data?.components)
        ? structuredClone(node.data.components)
        : [];
    const initialComponentsV2Layout = structuredClone(
      (isComponentsBuilderNode ? node.data?.componentsV2 : compSourceNode?.data?.componentsV2) || node.data?.componentsV2Layout || []
    );

    const contentWire = activeConnections.find((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'content');
    const contentSourceNode = contentWire ? activeNodes.find((n) => n.id === contentWire.sourceNodeId) : null;
    const sourceDescription = (wire, sourceNode) => {
      if (!wire) return '';
      const definition = BuiltInNodeDefinitions.find((item) => item.type === sourceNode?.type);
      const pin = [...(definition?.outputs || [])].find((item) => item.id === wire.sourcePinId);
      return `${sourceNode?.label || definition?.label || 'Node'} · ${pin?.label || wire.sourcePinId}`;
    };
    let initialContent = String(node.data?.content || '');
    if (contentWire && contentSourceNode) {
      const sourceDefinition = BuiltInNodeDefinitions.find((item) => item.type === contentSourceNode.type);
      const outputLabel = contentSourceNode.type === 'variable_get'
        ? availableVariables.find((item) => item.id === contentSourceNode.data?.variableId)?.name || 'value'
        : contentSourceNode.type === 'function_input'
          ? contentSourceNode.data?.name || 'value'
          : sourceDefinition?.outputs?.find((pin) => pin.id === contentWire.sourcePinId)?.label || contentWire.sourcePinId;
      const token = String(outputLabel).replace(/([a-z0-9])([A-Z])/g, '$1 $2').match(/[A-Za-z0-9]+/g)?.map((word, index) => index ? `${word[0].toUpperCase()}${word.slice(1)}` : `${word[0].toLowerCase()}${word.slice(1)}`).join('') || 'value';
      initialContent = `{{${token}}}`;
      if (contentSourceNode.type === 'value_text') {
        initialContent = String(contentSourceNode.data?.value ?? '');
      } else if (contentSourceNode.type === 'format_text') {
        initialContent = String(contentSourceNode.data?.template ?? '');
      } else if (contentSourceNode.type === 'variable_get') {
        const v = availableVariables.find((item) => item.id === contentSourceNode.data?.variableId);
        if (v?.initialValue !== undefined) initialContent = String(v.initialValue);
      } else if (contentSourceNode.data?.value !== undefined) {
        initialContent = String(contentSourceNode.data.value);
      } else if (contentSourceNode.data?.template !== undefined) {
        initialContent = String(contentSourceNode.data.template);
      } else if (contentSourceNode.data?.content !== undefined) {
        initialContent = String(contentSourceNode.data.content);
      }
    }

    const studio = {
      graphId: activeTabId,
      projectId: activeProjectId,
      collabId: `embed:${activeProjectId}:${activeTabId}:node:${node.id}`,
      mode: isMessageComponentsNode ? 'components-node' : 'node',
      route: routeOverride || { kind: isMessageComponentsNode ? 'components' : 'embed', nodeId: node.id, mode: isMessageComponentsNode ? 'components-node' : 'node', tab: isMessageComponentsNode ? 'components' : 'embed' },
      nodeId: node.id,
      connectedEmbedNodeId: embedSourceNode?.id || null,
      connectedComponentsNodeId: compSourceNode?.id || null,
      isEmbedWired: Boolean(embedWire),
      isComponentsWired: Boolean(componentsWire),
      isComponentsBuilderNode,
      componentsV2Layout: initialComponentsV2Layout,
      componentsV2Enabled: isComponentsBuilderNode || compSourceNode?.type === 'build_components' || Boolean(node.data?.componentsV2Enabled),
      canEnableComponentsV2: !isComponentsBuilderNode && !node.data?.componentsV2Enabled && !contentWire && !embedWire && !componentsWire && !String(node.data?.content || '').trim() && initialBlocks.length === 0,
      componentsV2DisabledReason: contentWire || String(node.data?.content || '').trim() ? 'Clear the message content field and disconnect its wire first.' : embedWire || initialBlocks.length ? 'Remove the embed content and disconnect its wire first.' : componentsWire ? 'Disconnect the existing Components input first.' : '',
      isContentWired: Boolean(contentWire),
      embedSourceLabel: sourceDescription(embedWire, embedSourceNode),
      componentsSourceLabel: sourceDescription(componentsWire, compSourceNode),
      contentSourceLabel: sourceDescription(contentWire, contentSourceNode),
      id: null,
      name: node.data?.componentName || node.data?.embedName || node.label || embedSourceNode?.data?.embedName || (isComponentsBuilderNode ? 'Untitled component' : 'Untitled embed'),
      content: initialContent,
      blocks: isMessageComponentsNode || node.type === 'build_embed' ? initialBlocks : structuredClone(getEmbedBlocks(node.data || {})),
      wiredFields,
      components: initialComponents,
      attachments: structuredClone(node.data?.attachments || embedSourceNode?.data?.attachments || []),
      isDirty: false
    };
    collaborativeEmbedBaseRef.current.set(studio.collabId, collaborativeEmbedDraft(studio));
    requestStudioOpen('embed', () => setEmbedStudio(studio));
  }, [activeConnections, activeNodes, activeProjectId, activeTabId, availableVariables, requestStudioOpen]);

  const updateEmbedStudioDraft = useCallback((patchOrUpdater) => {
    const current = embedStudioRef.current;
    if (!current || isClientEditorLockActive(clientEditorLocks, current.projectId, current.graphId, current.collabId)
      || isStudioLockActive(studioLocks, current.projectId, current.graphId, current.collabId)) return;
    const patch = typeof patchOrUpdater === 'function' ? patchOrUpdater(current) : patchOrUpdater;
    if (!patch || typeof patch !== 'object') return;
    recordEmbedStudioHistory(current);
    const next = { ...current, ...patch, isDirty: true };
    setEmbedStudio(next);
    if (current.standaloneTab && typeof patch.name === 'string') {
      const label = patch.name || 'Untitled embed';
      setStudioWorkspaceTab((tab) => tab?.id === current.collabId ? { ...tab, label } : tab);
      setStudioWorkspaceTabs((tabs) => tabs.map((tab) => tab.id === current.collabId ? { ...tab, label } : tab));
    }
    sendCollaborationAction({
      kind: 'studio-draft', studioId: current.collabId, studioType: 'embed',
      draft: collaborativeEmbedDraft(next)
    });
  }, [clientEditorLocks, sendCollaborationAction, setEmbedStudio, studioLocks]);

  const handleEmbedStudioIssuesChange = useCallback((hasIssues) => {
    const collabId = embedStudioRef.current?.collabId;
    if (!collabId) return;
    setStudioWorkspaceTab((tab) => tab?.id === collabId && tab.hasIssues !== hasIssues ? { ...tab, hasIssues } : tab);
    setStudioWorkspaceTabs((tabs) => {
      let changed = false;
      const next = tabs.map((tab) => {
        if (tab.id !== collabId || tab.hasIssues === hasIssues) return tab;
        changed = true;
        return { ...tab, hasIssues };
      });
      return changed ? next : tabs;
    });
  }, []);

  const openEmbedAsset = useCallback((asset, routeOverride = null) => {
    const isComponentsV2Asset = asset.kind === 'components-v2';
    const route = { ...(routeOverride || { kind: isComponentsV2Asset ? 'components' : 'embed', mode: 'asset', assetId: asset.id, tab: isComponentsV2Asset ? 'components' : 'embed' }), standaloneTab: true };
    const studio = { graphId: activeTabId, projectId: activeProjectId, collabId: `embed:${activeProjectId}:${activeTabId}:asset:${asset.id}`, mode: 'asset', route, standaloneTab: true, id: asset.id, kind: asset.kind || 'embed', name: asset.name || (isComponentsV2Asset ? 'Untitled component' : 'Untitled embed'), blocks: structuredClone(asset.blocks || []), components: structuredClone(asset.components || []), componentsV2Layout: structuredClone(asset.componentsV2Layout || []), componentsV2Enabled: isComponentsV2Asset, attachments: structuredClone(asset.attachments || []), isDirty: false };
    collaborativeEmbedBaseRef.current.set(studio.collabId, collaborativeEmbedDraft(studio));
    openStudioInWorkspaceTab('embed', { id: studio.collabId, kind: 'embed', label: studio.name, route: studio.route }, () => setEmbedStudio(studio));
  }, [activeProjectId, activeTabId, openStudioInWorkspaceTab]);

  const createEmbedAsset = useCallback((routeOverride = null, pendingImportFile = null) => {
    const route = { ...(routeOverride || { kind: 'embed', mode: 'new', tab: 'embed' }), standaloneTab: true };
    const suffix = pendingImportFile ? `:import:${globalThis.crypto?.randomUUID?.() || Date.now()}` : '';
    const studio = { graphId: activeTabId, projectId: activeProjectId, collabId: `embed:${activeProjectId}:${activeTabId}:new${suffix}`, mode: 'new', route, standaloneTab: true, id: null, nodeId: null, name: 'Untitled embed', blocks: [], components: [], attachments: [], pendingImportFile, isDirty: false };
    collaborativeEmbedBaseRef.current.set(studio.collabId, collaborativeEmbedDraft(studio));
    openStudioInWorkspaceTab('embed', { id: studio.collabId, kind: 'embed', label: studio.name, route: studio.route }, () => setEmbedStudio(studio));
  }, [activeProjectId, activeTabId, openStudioInWorkspaceTab]);

  const createComponentsV2Asset = useCallback((routeOverride = null, pendingImportFile = null) => {
    const route = { ...(routeOverride || { kind: 'components', mode: 'new', tab: 'components' }), standaloneTab: true };
    const suffix = pendingImportFile ? `:import:${globalThis.crypto?.randomUUID?.() || Date.now()}` : '';
    const studio = {
      graphId: activeTabId,
      projectId: activeProjectId,
      collabId: `embed:${activeProjectId}:${activeTabId}:new:components-v2${suffix}`,
      mode: 'new',
      route,
      standaloneTab: true,
      id: null,
      nodeId: null,
      kind: 'components-v2',
      name: 'Untitled Components V2',
      blocks: [],
      components: [],
      componentsV2Layout: [],
      componentsV2Enabled: true,
      attachments: [],
      pendingImportFile,
      isDirty: false
    };
    collaborativeEmbedBaseRef.current.set(studio.collabId, collaborativeEmbedDraft(studio));
    openStudioInWorkspaceTab('embed', { id: studio.collabId, kind: 'embed', label: studio.name, route: studio.route }, () => setEmbedStudio(studio));
  }, [activeProjectId, activeTabId, openStudioInWorkspaceTab]);

  const persistEmbedAsset = useCallback(async (studio) => {
    if (!authToken) throw new Error('Sign in before saving an embed to this workspace.');
    const name = String(studio?.name || '').trim() || 'Untitled embed';
    const id = studio?.id || `embed_asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const normalizedName = name.toLowerCase();
    const duplicate = embedAssets.find((item) => item.id !== id && String(item.name || '').trim().toLowerCase() === normalizedName);
    if (duplicate) {
      const typeLabel = duplicate.kind === 'modal' ? 'A popup modal' : duplicate.kind === 'components-v2' ? 'A Components V2 asset' : 'An embed';
      throw new Error(`${typeLabel} named "${name}" already exists in the library.`);
    }
    const asset = { id, name, blocks: structuredClone(studio?.blocks || []), components: structuredClone(studio?.components || []), attachments: structuredClone(studio?.attachments || []), updatedAt: new Date().toISOString() };
    const response = await fetch(apiUrl('/api/embeds'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify(asset) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save this embed.');
    setEmbedAssets(data.embeds || [data.embed, ...embedAssets.filter((item) => item.id !== data.embed?.id)]);
    return data.embed;
  }, [authToken, embedAssets]);

  const persistComponentsV2Asset = useCallback(async (studio) => {
    if (!authToken) throw new Error('Sign in before saving Components V2 to this workspace.');
    const name = String(studio?.name || '').trim() || 'Untitled Components V2';
    const id = studio?.id || `components_v2_asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const normalizedName = name.toLowerCase();
    const duplicate = embedAssets.find((item) => item.id !== id && String(item.name || '').trim().toLowerCase() === normalizedName);
    if (duplicate) {
      const typeLabel = duplicate.kind === 'modal' ? 'A popup modal' : duplicate.kind === 'components-v2' ? 'A Components V2 asset' : 'An embed';
      throw new Error(`${typeLabel} named "${name}" already exists in the library.`);
    }
    const asset = { id, name, kind: 'components-v2', blocks: [], components: [], componentsV2Layout: structuredClone(studio?.componentsV2Layout || []), attachments: structuredClone(studio?.attachments || []), updatedAt: new Date().toISOString() };
    const response = await fetch(apiUrl('/api/embeds'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify(asset) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save Components V2 to the library.');
    setEmbedAssets(data.embeds || [data.embed, ...embedAssets.filter((item) => item.id !== data.embed?.id)]);
    return data.embed;
  }, [authToken, embedAssets]);

  const openModalAsset = useCallback((asset, routeOverride = null) => {
    const route = { ...(routeOverride || { kind: 'popup-modal', mode: 'asset', assetId: asset.id }), standaloneTab: true };
    const studio = {
      graphId: activeTabId,
      projectId: activeProjectId,
      collabId: `modal:${activeProjectId}:${activeTabId}:asset:${asset.id}`,
      mode: 'asset',
      route,
      standaloneTab: true,
      id: asset.id,
      nodeId: null,
      name: asset.name || 'Untitled modal',
      modal: structuredClone(asset.modal || createDefaultModal())
    };
    modalStudioBaseRef.current.set(studio.collabId, { name: studio.name, modal: structuredClone(studio.modal) });
    openStudioInWorkspaceTab('popup-modal', { id: studio.collabId, kind: 'popup-modal', label: studio.name, route: studio.route }, () => setModalStudio(studio));
  }, [activeProjectId, activeTabId, openStudioInWorkspaceTab]);

  const createModalAsset = useCallback((routeOverride = null, pendingImportFile = null) => {
    const route = { ...(routeOverride || { kind: 'popup-modal', mode: 'new' }), standaloneTab: true };
    const suffix = pendingImportFile ? `:import:${globalThis.crypto?.randomUUID?.() || Date.now()}` : '';
    const studio = {
      graphId: activeTabId,
      projectId: activeProjectId,
      collabId: `modal:${activeProjectId}:${activeTabId}:new${suffix}`,
      mode: 'new',
      route,
      standaloneTab: true,
      id: null,
      nodeId: null,
      name: 'Untitled modal',
      pendingImportFile,
      modal: createDefaultModal()
    };
    modalStudioBaseRef.current.set(studio.collabId, { name: studio.name, modal: structuredClone(studio.modal) });
    openStudioInWorkspaceTab('popup-modal', { id: studio.collabId, kind: 'popup-modal', label: studio.name, route: studio.route }, () => setModalStudio(studio));
  }, [activeProjectId, activeTabId, openStudioInWorkspaceTab]);
  desktopAssetImportHandlersRef.current = { createEmbedAsset, createComponentsV2Asset, createModalAsset };
  const canReuseActiveEmptyStudioForAsset = useCallback((kind) => {
    const context = activeAssetStudioContextRef.current;
    const tab = context?.studioWorkspaceTab;
    if (!tab || context.activeStudioTabId !== tab.id) return false;
    if (kind === 'popup-modal') {
      const studio = context.modalStudio;
      return tab.kind === 'popup-modal' && studio?.standaloneTab && studio.mode === 'new'
        && studio.collabId === tab.id && studio.isDirty !== true && !studio.pendingImportFile
        && JSON.stringify(studio.modal) === JSON.stringify(createDefaultModal());
    }
    const studio = context.embedStudio;
    const componentStudio = studio?.kind === 'components-v2' || tab.route?.kind === 'components';
    const kindMatches = kind === 'components-v2' ? componentStudio : !componentStudio;
    return tab.kind === 'embed' && kindMatches && studio?.standaloneTab && studio.mode === 'new'
      && studio.collabId === tab.id && studio.isDirty !== true && !studio.pendingImportFile
      && !String(studio.content || '').trim()
      && !studio.blocks?.length && !studio.components?.length
      && !studio.componentsV2Layout?.length && !studio.attachments?.length;
  }, []);
  const reuseActiveEmptyStudioForAsset = useCallback((kind, file) => {
    if (!canReuseActiveEmptyStudioForAsset(kind)) return false;
    const context = activeAssetStudioContextRef.current;
    const tabId = context.studioWorkspaceTab.id;
    if (kind === 'popup-modal') {
      context.setModalStudio((studio) => studio?.collabId === tabId ? { ...studio, pendingImportFile: file } : studio);
    } else {
      context.setEmbedStudio((studio) => studio?.collabId === tabId ? { ...studio, pendingImportFile: file } : studio);
    }
    return true;
  }, [canReuseActiveEmptyStudioForAsset]);
  const openDroppedAssetInNewStudio = useCallback(({ file, kind }) => {
    const handlers = desktopAssetImportHandlersRef.current;
    if (kind === 'popup-modal') handlers.createModalAsset?.({ kind: 'popup-modal', mode: 'new' }, file);
    else if (kind === 'components-v2') handlers.createComponentsV2Asset?.({ kind: 'components', mode: 'new', tab: 'components' }, file);
    else handlers.createEmbedAsset?.({ kind: 'embed', mode: 'new', tab: 'embed' }, file);
  }, []);
  const routeStudioImportToNewTab = useCallback((file, kind) => {
    if (canReuseActiveEmptyStudioForAsset(kind)) return false;
    openDroppedAssetInNewStudio({ file, kind });
    return true;
  }, [canReuseActiveEmptyStudioForAsset, openDroppedAssetInNewStudio]);
  const openNextDroppedAsset = useCallback(() => {
    const next = droppedAssetQueueRef.current.shift();
    if (!next) return;
    if (next.reuseEmptyStudio && reuseActiveEmptyStudioForAsset(next.kind, next.file)) return;
    openDroppedAssetInNewStudio(next);
  }, [openDroppedAssetInNewStudio, reuseActiveEmptyStudioForAsset]);
  openNextDroppedAssetRef.current = openNextDroppedAsset;
  const handleDroppedAssetResolved = useCallback(() => {
    window.requestAnimationFrame(openNextDroppedAsset);
  }, [openNextDroppedAsset]);

  const persistModalAsset = useCallback(async (nameOrStudio, modalData = null) => {
    if (modalStudio && isStudioLockActive(studioLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId)) throw new Error('This popup modal studio is locked.');
    if (!authToken) throw new Error('Sign in before saving a modal to this workspace.');
    const modalPayload = modalData || (typeof nameOrStudio === 'object' && nameOrStudio?.modal ? nameOrStudio.modal : modalStudio?.modal);
    const providedName = typeof nameOrStudio === 'string' ? nameOrStudio : (typeof nameOrStudio === 'object' && nameOrStudio?.name ? nameOrStudio.name : modalStudio?.name || modalPayload?.title || 'Untitled modal');
    const name = String(providedName || 'Untitled modal').trim() || 'Untitled modal';
    const id = (typeof nameOrStudio === 'object' && nameOrStudio?.id) || modalStudio?.id || `modal_asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const normalizedName = name.toLowerCase();
    const duplicate = embedAssets.find((item) => item.id !== id && String(item.name || '').trim().toLowerCase() === normalizedName);
    if (duplicate) {
      const typeLabel = duplicate.kind === 'modal' ? 'A popup modal' : duplicate.kind === 'components-v2' ? 'A Components V2 asset' : 'An embed';
      throw new Error(`${typeLabel} named "${name}" already exists in the library.`);
    }
    const asset = { id, name, kind: 'modal', modal: structuredClone(modalPayload), updatedAt: new Date().toISOString() };
    const response = await fetch(apiUrl('/api/embeds'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify(asset) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save this modal.');
    setEmbedAssets(data.embeds || [data.embed, ...embedAssets.filter((item) => item.id !== data.embed?.id)]);
    if (modalStudio?.standaloneTab) {
      const savedAsset = data.embed || { ...asset, id };
      const route = modalStudio.mode === 'new' ? savedStandaloneStudioRoute(modalStudio, savedAsset, 'popup-modal') : modalStudio.route;
      modalStudioBaseRef.current.set(modalStudio.collabId, { name, modal: structuredClone(modalPayload) });
      setModalStudio((current) => current?.collabId === modalStudio.collabId ? { ...current, id: savedAsset.id, mode: 'asset', name, isDirty: false, route } : current);
      if (modalStudio.mode === 'new') updateStudioWorkspaceRoute(modalStudio.collabId, route, name);
    }
    arcEvents.emit('toast:notify', { title: 'Modal saved', message: `${name} saved to library.`, type: 'success' });
    return data.embed;
  }, [authToken, embedAssets, modalStudio, studioLocks, updateStudioWorkspaceRoute]);

  const handleSaveEmbedStudio = useCallback(async () => {
    if (!embedStudio || isStudioLockActive(studioLocks, embedStudio.projectId, embedStudio.graphId, embedStudio.collabId)) return;
    if (['node', 'components-node'].includes(embedStudio.mode)) {
      const nextNodes = activeNodes.map((node) => {
        if (node.id === embedStudio.nodeId) {
          const isComponentsBuilderNode = node.type === 'build_components';
          return {
            ...node,
            data: {
              ...node.data,
              ...(embedStudio.attachments ? { attachments: structuredClone(embedStudio.attachments) } : {}),
              ...(isComponentsBuilderNode ? { componentsV2: structuredClone(embedStudio.componentsV2Layout || []), componentName: embedStudio.name.trim() || 'Untitled component' } : {}),
              ...(!isComponentsBuilderNode && embedStudio.componentsV2Enabled ? { componentsV2Enabled: true, componentsV2Layout: structuredClone(embedStudio.componentsV2Layout || []) } : {}),
              ...(embedStudio.mode === 'node' ? { blocks: structuredClone(embedStudio.blocks), embedName: embedStudio.name.trim() || 'Untitled embed' } : {}),
              ...(!embedStudio.isContentWired && ['action_send_message', 'action_reply_interaction', 'action_edit_message', 'action_edit_interaction_reply'].includes(node.type) ? { content: String(embedStudio.content || '') } : {}),
              ...(!isComponentsBuilderNode ? { components: structuredClone(embedStudio.components || []) } : {})
            }
          };
        }
        if (embedStudio.connectedEmbedNodeId && node.id === embedStudio.connectedEmbedNodeId) {
          return {
            ...node,
            data: {
              ...node.data,
              blocks: structuredClone(embedStudio.blocks),
              ...(embedStudio.attachments ? { attachments: structuredClone(embedStudio.attachments) } : {})
            }
          };
        }
        if (embedStudio.connectedComponentsNodeId && node.id === embedStudio.connectedComponentsNodeId) {
          return {
            ...node,
            data: {
              ...node.data,
              ...(node.type === 'build_components' ? { componentsV2: structuredClone(embedStudio.componentsV2Layout || []) } : { components: structuredClone(embedStudio.components || []) })
            }
          };
        }
        return node;
      });
      const embedNode = activeNodes.find((node) => node.id === embedStudio.nodeId);
      if (embedNode?.type === 'build_embed' && !Array.isArray(embedNode.data?.blocks)) {
        const pinRemap = new Map();
        for (const [legacyPin, [type, key]] of Object.entries(LEGACY_EMBED_PIN_FIELDS)) {
          const block = embedStudio.blocks.find((item) => item.type === type);
          if (block) pinRemap.set(legacyPin, `block_${block.id}_${key}`);
        }
        for (const block of embedStudio.blocks) {
          if (block.type !== 'field') continue;
          pinRemap.set(`field_${block.id}_name`, `block_${block.id}_name`);
          pinRemap.set(`field_${block.id}_value`, `block_${block.id}_value`);
        }
        const nextConnections = activeConnections.map((wire) => wire.targetNodeId === embedNode.id && pinRemap.has(wire.targetPinId)
          ? { ...wire, targetPinId: pinRemap.get(wire.targetPinId) }
          : wire);
        if (nextConnections.some((wire, index) => wire !== activeConnections[index])) handleConnectionsChange(nextConnections);
      }
      handleNodesChange(nextNodes);
    } else {
      try {
        if (embedStudio.kind === 'components-v2') await persistComponentsV2Asset(embedStudio);
        else await persistEmbedAsset(embedStudio);
      } catch (error) { arcEvents.emit('toast:notify', { title: embedStudio.kind === 'components-v2' ? 'Components V2 not saved' : 'Embed not saved', message: error.message, type: 'error' }); return; }
    }
    setEmbedStudio(null);
  }, [activeConnections, activeNodes, embedStudio, handleConnectionsChange, handleNodesChange, persistComponentsV2Asset, persistEmbedAsset, studioLocks]);

  const handleSaveEmbedAsAsset = useCallback(async () => {
    if (!embedStudio || isStudioLockActive(studioLocks, embedStudio.projectId, embedStudio.graphId, embedStudio.collabId)) return;
    try {
      const asset = await persistEmbedAsset({ ...embedStudio, id: null });
      arcEvents.emit('toast:notify', { title: 'Embed saved', message: `${asset.name} added to Embeds.`, type: 'success' });
      if (embedStudio.mode === 'new') {
        const route = savedStandaloneStudioRoute(embedStudio, asset);
        setEmbedStudio((current) => current?.collabId === embedStudio.collabId ? { ...current, ...asset, id: asset.id, mode: 'asset', isDirty: false, route } : current);
        updateStudioWorkspaceRoute(embedStudio.collabId, route, asset.name);
      }
    } catch (error) { arcEvents.emit('toast:notify', { title: 'Embed not saved', message: error.message, type: 'error' }); }
  }, [embedStudio, persistEmbedAsset, studioLocks, updateStudioWorkspaceRoute]);

  const handleSaveComponentsV2AsAsset = useCallback(async () => {
    if (!embedStudio?.componentsV2Enabled || isStudioLockActive(studioLocks, embedStudio.projectId, embedStudio.graphId, embedStudio.collabId)) return;
    const proposedName = await requestPrompt({
      title: 'Name Components V2 layout',
      subtitle: 'Add to the component library',
      label: 'Layout name',
      defaultValue: String(embedStudio.name || 'Untitled Components V2'),
      placeholder: 'e.g. Navigation Header',
      confirmText: 'Save layout',
      icon: LayoutGrid
    });
    if (proposedName === null) return;
    const name = proposedName.trim();
    if (!name) {
      arcEvents.emit('toast:notify', { title: 'Components V2 not saved', message: 'Enter a name before saving this layout to the library.', type: 'warning' });
      return;
    }
    try {
      const asset = await persistComponentsV2Asset({ ...embedStudio, id: null, name });
      arcEvents.emit('toast:notify', { title: 'Components V2 saved', message: `${asset.name} added to Components V2 in the library.`, type: 'success' });
      if (embedStudio.mode === 'new') {
        const route = savedStandaloneStudioRoute(embedStudio, asset, 'components-v2');
        setEmbedStudio((current) => current?.collabId === embedStudio.collabId ? { ...current, ...asset, id: asset.id, mode: 'asset', name: asset.name, isDirty: false, route } : current);
        updateStudioWorkspaceRoute(embedStudio.collabId, route, asset.name);
      }
    } catch (error) { arcEvents.emit('toast:notify', { title: 'Components V2 not saved', message: error.message, type: 'error' }); }
  }, [embedStudio, persistComponentsV2Asset, requestPrompt, studioLocks, updateStudioWorkspaceRoute]);

  const handleSaveEmbedShortcut = useCallback(async () => {
    const studio = embedStudioRef.current;
    if (!studio || isStudioLockActive(studioLocks, studio.projectId, studio.graphId, studio.collabId)) return false;
    if (studio.mode === 'asset' && studio.id) {
      try {
        const isComponentsV2Asset = studio.kind === 'components-v2';
        const asset = isComponentsV2Asset ? await persistComponentsV2Asset(studio) : await persistEmbedAsset(studio);
        setEmbedStudio((current) => current?.collabId === studio.collabId ? { ...current, ...asset, mode: 'asset', isDirty: false } : current);
        arcEvents.emit('toast:notify', { title: isComponentsV2Asset ? 'Components V2 saved' : 'Embed saved', message: `${asset.name} updated in the library.`, type: 'success' });
        return true;
      } catch (error) {
        arcEvents.emit('toast:notify', { title: studio.kind === 'components-v2' ? 'Components V2 not saved' : 'Embed not saved', message: error.message, type: 'error' });
        return false;
      }
    }
    const proposedName = await requestPrompt({
      title: 'Name embed for library',
      subtitle: 'Add to the embed library',
      label: 'Embed name',
      defaultValue: String(studio.name || 'Untitled embed'),
      placeholder: 'e.g. Welcome embed',
      confirmText: 'Continue',
      icon: Sparkles
    });
    if (proposedName === null) return false;
    const name = proposedName.trim();
    if (!name) {
      arcEvents.emit('toast:notify', { title: 'Embed not saved', message: 'Enter a name before saving this embed to the library.', type: 'warning' });
      return false;
    }
    const confirmed = await requestConfirmation({
      title: 'Save embed to library?',
      subtitle: name,
      message: `Save “${name}” to the Embed Library?`,
      confirmText: 'Save to library',
      variant: 'primary',
      icon: Sparkles
    });
    if (!confirmed) return false;
    let asset;
    try { asset = await persistEmbedAsset({ ...studio, id: null, name }); }
    catch (error) {
      arcEvents.emit('toast:notify', { title: 'Embed not saved', message: error.message, type: 'error' });
      return false;
    }
    arcEvents.emit('toast:notify', { title: 'Embed saved', message: `${asset.name} added to the library.`, type: 'success' });
    if (['node', 'components-node'].includes(studio.mode)) {
      await handleSaveEmbedStudio();
      window.setTimeout(() => {
        const graph = tabsRef.current.find((tab) => tab.id === studio.graphId);
        if (graph?.isDirty) persistGraph(graph);
      }, 0);
    } else {
      const route = studio.standaloneTab ? savedStandaloneStudioRoute(studio, asset) : studio.route;
      setEmbedStudio((current) => current?.collabId === studio.collabId ? { ...current, ...asset, mode: 'asset', isDirty: false, route } : current);
      if (studio.standaloneTab) updateStudioWorkspaceRoute(studio.collabId, route, asset.name);
    }
    return true;
  }, [handleSaveEmbedStudio, persistComponentsV2Asset, persistEmbedAsset, persistGraph, requestConfirmation, requestPrompt, studioLocks, updateStudioWorkspaceRoute]);
  saveEmbedShortcutRef.current = handleSaveEmbedShortcut;

  const handleSaveTextStudio = useCallback(() => {
    const studio = discordTextStudio;
    if (!studio || isStudioLockActive(studioLocks, studio.projectId, studio.graphId, studio.collabId)) return false;
    const text = String(studio.sharedDraft ?? studio.localDraft ?? studio.value ?? '');
    if (applyDiscordTextStudio(text) === false) return false;
    if (studio.parentBlockContext) {
      window.setTimeout(() => { saveEmbedShortcutRef.current?.(); }, 0);
      return true;
    }
    window.setTimeout(() => {
      const graph = tabsRef.current.find((tab) => tab.id === studio.graphId);
      if (graph?.isDirty) persistGraph(graph);
    }, 0);
    return true;
  }, [applyDiscordTextStudio, discordTextStudio, handleSaveEmbedShortcut, persistGraph, studioLocks]);

  const handleDeleteEmbedAsset = useCallback(async (asset) => {
    if (!authToken) return;
    try {
      const response = await fetch(apiUrl(`/api/embeds/${encodeURIComponent(asset.id)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not delete this embed.');
      setEmbedAssets(data.embeds || []);
    } catch (error) { arcEvents.emit('toast:notify', { title: 'Embed not deleted', message: error.message, type: 'error' }); }
  }, [authToken]);

  const handleStartBot = useCallback(async (confirmed = false) => {
    if (!authToken) return;
    if (!networkOnline) {
      arcEvents.emit('toast:notify', { title: 'Gateway unavailable', message: 'Reconnect to the internet before connecting to Discord. You can continue testing with Simulation.', type: 'warning' });
      return;
    }
    triggerLoadingBar();
    try {
      const runtimeGraphs = new Map(savedGraphs.map((graph) => [graph.id, graph]));
      for (const graph of tabs) runtimeGraphs.set(graph.id, graph);
      const failedGraphs = [...runtimeGraphs.values()].map((graph) => ({ graph, report: validateGraph(graph, runtimeGraphs, botProfile?.intentSummary, projectVariables) })).filter(({ report }) => report.errors.length);
      if (failedGraphs.length) {
        setValidationResult({
          graphName: 'Bot workspace',
          errors: failedGraphs.flatMap(({ graph, report }) => report.errors.map((issue) => `${graph.name || graph.id}: ${issue}`)),
          warnings: [],
          issueItems: failedGraphs.flatMap(({ graph, report }) => report.errors.map((message) => ({
            kind: 'error',
            message: `${graph.name || graph.id}: ${message}`,
            graphId: graph.id,
            nodeId: report.errorNodeIds?.[message]
          })))
        });
        arcEvents.emit('toast:notify', { title: 'Bot not started', message: 'Fix graph issues before connecting.', type: 'warning' });
        return;
      }
      let currentIntents = botProfile?.intentSummary || [];
      try {
        const intentResponse = await fetch(apiUrl('/api/bot/intents?refresh=1'), { headers: { 'x-arc-token': authToken } });
        const intentData = await intentResponse.json();
        if (intentResponse.ok && Array.isArray(intentData.intents)) {
          currentIntents = intentData.intents;
          setBotProfile((profile) => profile ? { ...profile, intentSummary: intentData.intents } : profile);
        }
      } catch {}
      const unavailablePrivileged = currentIntents.filter((intent) => intent.required && intent.privileged && intent.portalEnabled === false);
      if (unavailablePrivileged.length && confirmed !== true) {
        if (desktopMode) {
          const accepted = await requestConfirmation({
            title: 'Connect with limited gateway access?',
            subtitle: 'Discord currently reports these privileged intents as disabled.',
            message: `Graphs that need ${unavailablePrivileged.map((intent) => intent.label).join(' and ')} may not receive the required events or data. Enable them in the Discord Developer Portal for full functionality.`,
            confirmText: 'Connect anyway',
            cancelText: 'Cancel',
            variant: 'primary',
            icon: AlertCircle
          });
          if (!accepted) return;
        } else {
          setGatewayIntentConfirm(unavailablePrivileged);
          return;
        }
      }
      const newlySaved = [];
      for (const graph of tabs) {
        if (!graph.isDirty && savedGraphs.some((saved) => saved.id === graph.id)) continue;
        newlySaved.push(await saveGraphWithProgress(graph));
      }
      if (newlySaved.length) {
        const byId = new Map(newlySaved.map((graph) => [graph.id, graph]));
        setSavedGraphs((previous) => [...byId.values(), ...previous.filter((graph) => !byId.has(graph.id))]);
        setTabs((previous) => previous.map((graph) => {
          const saved = byId.get(graph.id);
          return saved && sameGraphContent(graph, saved) ? { ...saved, isDirty: false } : graph;
        }));
      }
      botStartPendingRef.current = true;
      arcEvents.emit('toast:notify', { title: 'Bot starting', message: `${runtimeGraphs.size} graph${runtimeGraphs.size === 1 ? '' : 's'} ready`, type: 'info' });
      const res = await fetch(apiUrl('/api/bot/start'), { method: 'POST', headers: { 'x-arc-token': authToken } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not connect the gateway.');
    } catch (error) {
      botStartPendingRef.current = false;
      arcEvents.emit('toast:notify', { title: 'Gateway error', message: error.message, type: 'error' });
    }
  }, [authToken, desktopMode, networkOnline, requestConfirmation, savedGraphs, saveGraphWithProgress, tabs, triggerLoadingBar, botProfile?.intentSummary]);

  const handleStopBot = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch(apiUrl('/api/bot/stop'), { method: 'POST', headers: { 'x-arc-token': authToken } });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Could not stop the gateway.');
      }
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Gateway error', message: error.message, type: 'error' });
    }
  }, [authToken]);

  const handleIntentSummaryChange = useCallback((intents) => {
    if (!Array.isArray(intents)) return;
    setBotProfile((profile) => profile ? { ...profile, intentSummary: intents } : profile);
  }, []);

  const handleClearLogs = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch(apiUrl('/api/logs'), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
      if (!res.ok) throw new Error('Could not clear console output.');
      setLogs([]);
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Console error', message: error.message, type: 'error' });
    }
  }, [authToken]);

  const handleLogout = async () => {
    if (desktopMode) await closeDesktopPrompts().catch(() => {});
    if (authToken) {
      fetch(apiUrl('/api/auth/logout'), { method: 'POST', headers: { 'x-arc-token': authToken } }).catch(() => {});
    }
    safeStorageRemove('arc_token');
    if (desktopMode && workspaceMode === 'local') {
      removeLocalDesktopSessionToken();
      localSessionRef.current = null;
    }
    setAuthToken('');
    setCurrentUser(null);
    setTabs([]);
    setActiveTabId(null);
    setNeedsProjectOnboarding(false);
    reconnectGraphBaseRef.current.clear();
  };

  const forceSignOut = useCallback(() => {
    if (desktopMode) void closeDesktopPrompts().catch(() => {});
    safeStorageRemove('arc_token');
    if (desktopMode && workspaceMode === 'local') {
      removeLocalDesktopSessionToken();
      localSessionRef.current = null;
    }
    setAuthToken('');
    setCurrentUser(null);
    setTabs([]);
    setActiveTabId(null);
    setActiveNodes([]);
    setActiveConnections([]);
    setNeedsProjectOnboarding(false);
    graphsHydratedRef.current = false;
    setWorkspaceHydrated(false);
    reconnectGraphBaseRef.current.clear();
  }, [desktopMode, workspaceMode]);
  forceSignOutRef.current = forceSignOut;

  const handleAuthComplete = async (token, user, persistSession = true, modeOverride = '') => {
    const activeWorkspaceMode = modeOverride || workspaceModeRef.current;
    if (authToken !== token) setIsReady(false);
    if (desktopMode && !persistSession) safeStorageRemove('arc_token');
    else safeStorageSet('arc_token', token);
    if (desktopMode && activeWorkspaceMode === 'local') {
      if (persistSession) {
        writeLocalDesktopSessionToken(token);
        localSessionRef.current = { token, user };
        try {
          const invoke = window.__TAURI_INTERNALS__?.invoke;
          if (typeof invoke === 'function') await invoke('save_local_session_token', { token });
        } catch (error) {
          arcEvents.emit('toast:notify', { title: 'Session storage unavailable', message: error.message || 'ARC will keep this session in app storage only.', type: 'warning' });
        }
      } else {
        removeLocalDesktopSessionToken();
        localSessionRef.current = { token, user };
      }
    }
    let shouldCreateProject = false;
    try {
      const response = await fetch(apiUrl('/api/projects'), { headers: { 'x-arc-token': token } });
      const data = await response.json();
      if (response.ok) {
        const nextProjects = Array.isArray(data.projects) ? data.projects : [];
        setProjects(nextProjects);
        setMaxProjects(desktopMode && activeWorkspaceMode === 'local' ? null : data.maxProjects === undefined ? 10 : data.maxProjects);
        setActiveProjectId(data.activeProjectId || '');
        shouldCreateProject = nextProjects.length === 0 || nextProjects.some((project) => project.id === data.activeProjectId && project.pendingStarterChoice);
      }
    } catch {}
    try {
      const response = await fetch(apiUrl('/api/projects/templates'), { headers: { 'x-arc-token': token } });
      const data = await response.json();
      if (response.ok && Array.isArray(data.templates)) setProjectStarters(data.templates);
    } catch {}
    setNeedsProjectOnboarding(shouldCreateProject);
    setAuthToken(token);
    setCurrentUser(user);
    setNeedsSetup(false);
  };
  authCompleteRef.current = handleAuthComplete;

  const handleCreateProjectFromTemplate = async ({ name = newProjectName, templateId = newProjectTemplate, nameManuallyEdited = projectNameManuallyEdited, throwOnError = false } = {}) => {
    if (projectActionsDisabled) {
      const error = new Error('The workspace is not ready to create a project.');
      setProjectError(error.message);
      if (throwOnError) throw error;
      return;
    }
    const starter = projectStarters.find((item) => item.id === templateId);
    const proposedName = !nameManuallyEdited && templateId !== 'blank'
      ? suggestAvailableProjectName(starter?.name || name, projects.map((project) => project.name))
      : String(name || '').trim();
    if (!proposedName) {
      const error = new Error('Enter a project name before creating the project.');
      setProjectError(error.message);
      if (throwOnError) throw error;
      return;
    }
    const normalizedName = normalizeProjectName(proposedName);
    if (projects.some((project) => normalizeProjectName(project.name) === normalizedName)) {
      const error = new Error('A project with this name already exists. Choose a different name.');
      setProjectError(error.message);
      if (throwOnError) throw error;
      return;
    }
    setProjectBusy(true);
    setProjectError('');
    try {
      let createName = proposedName;
      let data;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await fetch(apiUrl('/api/projects'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify({ name: createName, templateId }) });
        data = await response.json();
        if (response.ok) break;
        const message = data.error || 'Could not create the project.';
        const canSuggestNextName = !nameManuallyEdited && templateId !== 'blank' && /already exists/i.test(message) && attempt < 2;
        if (!canSuggestNextName) throw new Error(message);
        const latestResponse = await fetch(apiUrl('/api/projects'), { headers: { 'x-arc-token': authToken } });
        const latestData = await latestResponse.json();
        if (!latestResponse.ok || !Array.isArray(latestData.projects)) throw new Error(message);
        setProjects(latestData.projects);
        createName = suggestAvailableProjectName(starter?.name || createName, latestData.projects.map((project) => project.name));
        setNewProjectName(createName);
      }
      if (!data?.project?.id) throw new Error('Could not create the project.');
      setProjects(data.projects || []);
      setMaxProjects(localDesktopWorkspace ? null : data.maxProjects === undefined ? maxProjects : data.maxProjects);
      const project = data.project;
      setProjectTemplateDialog(false);
      setNewProjectName('');
      setProjectNameManuallyEdited(false);
      if (project?.id) await handleActivateProject(project.id, true);
    } catch (error) {
      setProjectError(error.message);
      if (throwOnError) throw error;
    }
    finally { setProjectBusy(false); }
  };

  const openCreateProjectFromTemplate = async () => {
    setNewProjectTemplate('blank');
    setNewProjectName('');
    setProjectNameManuallyEdited(false);
    setProjectError('');
    if (!desktopMode) { setProjectTemplateDialog(true); return; }
    try {
      await showDesktopPrompt({
        kind: 'create-project',
        title: 'Create from template',
        subtitle: 'Choose a starter and name your project.',
        blocking: true,
        defaultName: '',
        defaultTemplateId: 'blank',
        existingProjectNames: projects.map((project) => project.name),
        starters: projectStarters.map(({ id, name, description }) => ({ id, name, description }))
      });
    } catch (error) {
      console.warn('[ARC] Native project template window is unavailable. Using the in app dialog.', error);
      setProjectTemplateDialog(true);
    }
  };

  const handleExportProject = async (project) => {
    if (!project || projectActionsDisabled) return;
    setProjectBusy(true);
    try {
      if (project.id === activeProjectId) await ensureWorkspaceGraphsSaved();
      const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}/export?summary=1`), { headers: { 'x-arc-token': authToken } });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Could not export the project.'); }
      const bundle = await response.json();
      const exportDialog = {
        project,
        bundle,
        omittedFields: bundle.sensitiveData?.omittedFields || 0,
        includeSecrets: false,
        passwordProtect: false,
        password: '',
        confirmPassword: '',
        error: '',
        isSubmitting: false
      };
      if (desktopMode) {
        let options;
        try {
          options = await showDesktopPrompt({
            kind: 'project-export',
            title: 'Export project',
            subtitle: `${project.name || 'Project'} (.arcproject)`,
            omittedFields: exportDialog.omittedFields,
            confirmText: 'Export project',
            cancelText: 'Cancel'
          });
        } catch (error) {
          console.warn('[ARC] Native project export options are unavailable. Using the in app options.', error);
          setProjectExportDialog(exportDialog);
          return;
        }
        if (options) await handleExecuteProjectExport(options.passwordProtect, { ...exportDialog, ...options });
      } else {
        setProjectExportDialog(exportDialog);
      }
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Project export failed', message: error.message || 'Could not prepare the project export.', type: 'error' });
    } finally {
      setProjectBusy(false);
    }
  };

  const handleExecuteProjectExport = async (forceEncryption, preparedDialog = null) => {
    const currentDialog = preparedDialog || projectExportDialog;
    if (!currentDialog || currentDialog.isSubmitting) return;
    const shouldEncrypt = typeof forceEncryption === 'boolean' ? forceEncryption : currentDialog.passwordProtect;
    const { project, includeSecrets, password, confirmPassword } = currentDialog;
    if (shouldEncrypt) {
      if (!password || password.length < 12 || password.length > 1024) {
        const error = 'Use an export password between 12 and 1,024 characters.';
        if (preparedDialog) arcEvents.emit('toast:notify', { title: 'Project export failed', message: error, type: 'error' });
        else setProjectExportDialog((cur) => ({ ...cur, passwordProtect: true, error }));
        return;
      }
      if (password !== confirmPassword) {
        const error = 'The export passwords do not match.';
        if (preparedDialog) arcEvents.emit('toast:notify', { title: 'Project export failed', message: error, type: 'error' });
        else setProjectExportDialog((cur) => ({ ...cur, passwordProtect: true, error }));
        return;
      }
    }
    if (!preparedDialog) setProjectExportDialog((cur) => ({ ...cur, isSubmitting: true, error: '' }));
    try {
      const filename = `${String(project.name || 'project').replace(/[\\/:*?"<>|]/g, '_')}.arcproject`;
      if (desktopMode) {
        const invoke = window.__TAURI_INTERNALS__?.invoke;
        if (typeof invoke !== 'function') throw new Error('ARC Studio could not save the project file.');
        const receipt = await invoke('download_project_export', {
          endpoint: apiUrl(`/api/projects/${encodeURIComponent(project.id)}/export/archive`),
          token: authToken,
          filename,
          password: shouldEncrypt ? password : '',
          includeSecrets
        });
        const revealed = receipt?.revealed === true;
        void notifyDesktopInBackground({
          enabled: settings.desktopNotifications,
          title: 'Project export complete',
          body: 'Your project archive is ready in Downloads.'
        });
        arcEvents.emit('toast:notify', {
          title: 'Project exported',
          message: `${revealed ? `Saved ${filename} to Downloads and opened its location.` : `Saved ${filename} to Downloads.`}${shouldEncrypt ? ' Password protected.' : ''}`,
          type: 'success'
        });
        if (typeof receipt?.path === 'string') console.info(`ARC Studio project export saved to ${receipt.path}`);
      } else {
        const fileHandle = typeof window.showSaveFilePicker === 'function'
          ? await window.showSaveFilePicker({
            suggestedName: filename,
            types: [{ description: 'ARC Studio project', accept: { 'application/vnd.arc-studio.project+zip': ['.arcproject'] } }]
          })
          : null;
        if (fileHandle) {
          const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}/export/archive`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
            body: JSON.stringify({ password: shouldEncrypt ? password : '', includeSecrets })
          });
          if (!response.ok) {
            let data = {};
            try { data = await response.json(); } catch {}
            throw new Error(data.error || 'Could not export the project.');
          }
          const writable = await fileHandle.createWritable();
          try { await response.body.pipeTo(writable); }
          catch (error) { await writable.abort(error).catch(() => {}); throw error; }
          arcEvents.emit('toast:notify', { title: 'Project exported', message: `${filename} was downloaded.${shouldEncrypt ? ' Password protected.' : ''}`, type: 'success' });
          setProjectExportDialog(null);
          return;
        }
        const ticketResponse = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}/export/archive/download-ticket`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
          body: JSON.stringify({ password: shouldEncrypt ? password : '', includeSecrets })
        });
        const ticketData = await ticketResponse.json().catch(() => ({}));
        if (!ticketResponse.ok) throw new Error(ticketData.error || 'Could not prepare the project download.');
        const link = document.createElement('a');
        link.href = apiUrl(ticketData.downloadPath);
        link.download = filename;
        link.rel = 'noreferrer';
        link.click();
        arcEvents.emit('toast:notify', { title: 'Project download started', message: `${filename}${shouldEncrypt ? ' will be password protected.' : ''}`, type: 'success' });
      }
      setProjectExportDialog(null);
    } catch (error) {
      if (preparedDialog) arcEvents.emit('toast:notify', { title: 'Project export failed', message: error.message || 'Could not export the project.', type: 'error' });
      else setProjectExportDialog((cur) => cur ? { ...cur, error: error.message || 'Could not export the project.', isSubmitting: false } : null);
    }
  };

  const handleImportProject = async () => {
    if (!projectWorkspaceConnected || !projectImportFile || projectImportAnalysisStatus === 'checking' || !projectImportTrusted || projectBusy || projectImportRenameRequired && !projectImportName.trim() || projectImportSharingWarning && !projectImportSharingApproved || projectImportPlugins.length && !projectImportPluginsApproved || projectImportCompatibility?.code === 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED' && !projectImportOldVersionApproved) return;
    projectImportActiveRef.current = true;
    projectImportCancelRequestedRef.current = false;
    setProjectBusy(true);
    setProjectImportError('');
    const importUrl = apiUrl('/api/projects/import');
    let lastUploadPercent = -1;
    let lastUploadProgressAt = 0;
    const updateUploadProgress = (loaded, total) => {
      const percent = total > 0 ? Math.min(100, Math.floor(loaded / total * 100)) : -1;
      const now = Date.now();
      if ((percent >= 0 && percent === lastUploadPercent) || (percent < 0 && now - lastUploadProgressAt < 200)) return;
      lastUploadPercent = percent;
      lastUploadProgressAt = now;
      setProjectImportProgress({ phase: total > 0 && loaded >= total ? 'processing' : 'uploading', loaded, total });
    };
    const requestJson = (headers, body, trackUpload = false) => new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      projectImportRequestRef.current = request;
      request.open('POST', importUrl);
      request.responseType = 'text';
      for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
      if (trackUpload) request.upload.addEventListener('progress', (event) => {
        updateUploadProgress(event.loaded, event.lengthComputable ? event.total : Number(projectImportFile.size) || 0);
      });
      request.addEventListener('load', () => {
        if (projectImportRequestRef.current === request) projectImportRequestRef.current = null;
        let data = {};
        try { data = JSON.parse(request.responseText || '{}'); } catch {}
        resolve({ status: request.status, data });
      }, { once: true });
      request.addEventListener('error', () => {
        if (projectImportRequestRef.current === request) projectImportRequestRef.current = null;
        reject(new Error('The server could not be reached. Check the connection and try again.'));
      }, { once: true });
      request.addEventListener('abort', () => {
        if (projectImportRequestRef.current === request) projectImportRequestRef.current = null;
        const error = new Error('The project import was cancelled.');
        error.name = 'AbortError';
        reject(error);
      }, { once: true });
      if (trackUpload) setProjectImportProgress({ phase: 'uploading', loaded: 0, total: Number(projectImportFile.size) || 0 });
      else setProjectImportProgress({ phase: 'processing', loaded: 0, total: 0 });
      request.send(body || null);
    });
    const throwIfImportCancelled = () => {
      if (!projectImportCancelRequestedRef.current) return;
      const error = new Error('The project import was cancelled.');
      error.name = 'AbortError';
      throw error;
    };
    const stageProjectImport = async (sessionId) => {
      if (desktopMode && projectImportFile.path) {
        const invoke = window.__TAURI_INTERNALS__?.invoke;
        if (typeof invoke !== 'function') throw new Error('ARC Studio could not upload this project file.');
        const uploadId = globalThis.crypto?.randomUUID?.() || sessionId;
        let unlisten = null;
        try {
          unlisten = await listenTauriEvent('arc-project-import-upload', ({ payload }) => {
            if (payload?.uploadId !== uploadId) return;
            updateUploadProgress(Number(payload.loaded) || 0, Number(payload.total) || 0);
          });
        } catch {}
        throwIfImportCancelled();
        projectImportNativeUploadRef.current = uploadId;
        setProjectImportProgress({ phase: 'uploading', loaded: 0, total: 0 });
        try {
          return await invoke('upload_project_import_file', {
            endpoint: new URL(importUrl, window.location.href).toString(),
            token: authToken,
            path: projectImportFile.path,
            uploadId,
            sessionId
          });
        } finally {
          projectImportNativeUploadRef.current = '';
          unlisten?.();
        }
      }
      if (!projectImportFile || typeof projectImportFile.slice !== 'function') throw new Error('Choose a project file that ARC Studio can read.');
      return requestJson({
        'Content-Type': 'application/vnd.arc-studio.project+zip',
        'x-arc-token': authToken,
        'x-arc-import-session-create': sessionId
      }, projectImportFile, true);
    };
    const rememberStagedProject = (staged) => {
      const stagedData = staged?.data || {};
      if (staged.status !== 202) {
        projectImportSessionRef.current = '';
        throw new Error(stagedData.error || stagedData.detail || 'Could not stage this project file.');
      }
      const stagedSessionId = String(stagedData.importSessionId || '');
      if (!stagedSessionId) throw new Error('The server did not create a project import session.');
      projectImportSessionRef.current = stagedSessionId;
      setProjectImportEncrypted(stagedData.encrypted === true);
      setProjectImportHasText(stagedData.hasImportableTextContent === true);
      setProjectImportPlugins(Array.isArray(stagedData.plugins) ? stagedData.plugins : []);
      if (stagedData.hasImportableTextContent && !localDesktopWorkspace) {
        setProjectImportSharingWarning({ workspaceName: String(stagedData.workspaceName || externalWorkspaceName).trim() || externalWorkspaceName });
      }
      setProjectImportProgress(null);
      return stagedData;
    };
    try {
      let sessionId = projectImportSessionRef.current;
      if (!sessionId) {
        sessionId = globalThis.crypto?.randomUUID?.() || `import_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        projectImportSessionRef.current = sessionId;
        const staged = await stageProjectImport(sessionId);
        throwIfImportCancelled();
        const stagedData = rememberStagedProject(staged);
        sessionId = projectImportSessionRef.current;
        if (stagedData.encrypted === true) {
          setProjectImportError('');
          return;
        }
        if (stagedData.hasImportableTextContent && !localDesktopWorkspace && !projectImportSharingApproved
          || Array.isArray(stagedData.plugins) && stagedData.plugins.length > 0 && !projectImportPluginsApproved) {
          setProjectImportError('');
          return;
        }
      }

      const headers = {
        'Content-Type': 'application/vnd.arc-studio.project+zip',
        'x-arc-token': authToken,
        'x-arc-import-session': sessionId,
        'x-arc-trusted': 'true',
        'x-arc-allow-old-version': String(projectImportOldVersionApproved),
        'x-arc-confirm-collaborative-text': String(projectImportSharingApproved),
        'x-arc-import-plugins': String(projectImportPluginsApproved),
        'x-arc-project-password': encodeHeaderValue(projectImportPassword),
        ...(projectImportRenameRequired ? { 'x-arc-project-name': encodeHeaderValue(projectImportName.trim()) } : {})
      };
      let response = await requestJson(headers, null, false);
      throwIfImportCancelled();
      let data = response.data || {};
      if (response.status === 410 && data.code === 'PROJECT_IMPORT_SESSION_EXPIRED') {
        const replacementSessionId = globalThis.crypto?.randomUUID?.() || `import_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        projectImportSessionRef.current = replacementSessionId;
        const staged = await stageProjectImport(replacementSessionId);
        throwIfImportCancelled();
        const stagedData = rememberStagedProject(staged);
        sessionId = projectImportSessionRef.current;
        if (stagedData.encrypted && projectImportPassword.length < 12
          || stagedData.hasImportableTextContent && !localDesktopWorkspace && !projectImportSharingApproved
          || Array.isArray(stagedData.plugins) && stagedData.plugins.length > 0 && !projectImportPluginsApproved) {
          setProjectImportError('');
          return;
        }
        headers['x-arc-import-session'] = sessionId;
        response = await requestJson(headers, null, false);
        throwIfImportCancelled();
        data = response.data || {};
        if (response.status === 410 && data.code === 'PROJECT_IMPORT_SESSION_EXPIRED') {
          projectImportSessionRef.current = '';
          throw new Error('The project upload session expired again. Choose Import project to upload the file again.');
        }
      }
      if (response.status === 409 && data.code === 'IMPORT_SHARED_CONTENT_CONFIRMATION_REQUIRED') {
        projectImportSessionRef.current = String(data.importSessionId || sessionId);
        setProjectImportEncrypted(false);
        setProjectImportHasText(true);
        setProjectImportSharingWarning({ workspaceName: String(data.workspaceName || externalWorkspaceName).trim() || externalWorkspaceName });
        setProjectImportSharingApproved(false);
        setProjectImportProgress(null);
        setProjectImportError('');
        return;
      }
      if (response.status === 409 && data.code === 'PROJECT_PLUGIN_IMPORT_CONFIRMATION_REQUIRED') {
        projectImportSessionRef.current = String(data.importSessionId || sessionId);
        setProjectImportPlugins(Array.isArray(data.plugins) ? data.plugins : []);
        setProjectImportPluginsApproved(false);
        setProjectImportProgress(null);
        setProjectImportError('');
        return;
      }
      if (response.status === 409 && data.code === 'PROJECT_NAME_CONFLICT') {
        projectImportSessionRef.current = String(data.importSessionId || sessionId);
        setProjectImportRenameRequired(true);
        setProjectImportName(String(data.suggestedName || '').slice(0, 64));
        setProjectImportProgress(null);
        setProjectImportError('');
        return;
      }
      if (response.status === 409 && ['PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED', 'PROJECT_REQUIRES_NEWER_ARC'].includes(data.code)) {
        projectImportSessionRef.current = String(data.importSessionId || sessionId);
        setProjectImportCompatibility(data);
        setProjectImportOldVersionApproved(false);
        setProjectImportProgress(null);
        setProjectImportError('');
        return;
      }
      if (response.status === 400 && ['PROJECT_PASSWORD_REQUIRED', 'PROJECT_PASSWORD_INVALID'].includes(data.code)) {
        projectImportSessionRef.current = String(data.importSessionId || sessionId);
        setProjectImportEncrypted(true);
        setProjectImportProgress(null);
        setProjectImportError(data.code === 'PROJECT_PASSWORD_REQUIRED' ? '' : data.error || 'The password is incorrect or the encrypted project file is damaged.');
        return;
      }
      if (response.status < 200 || response.status >= 300) {
        projectImportSessionRef.current = '';
        const message = data.error || data.detail || (response.status === 413 ? 'The server could not process this project archive.' : 'Could not import the project.');
        throw new Error(message);
      }
      projectImportSessionRef.current = '';
      setProjectImportProgress(null);
      setProjects(data.projects || []);
      setMaxProjects(localDesktopWorkspace ? null : data.maxProjects === undefined ? maxProjects : data.maxProjects);
      const imported = data.project;
      projectImportPathRef.current = null;
      setProjectImportFile(null);
      setProjectImportTrusted(false);
      setProjectImportPassword('');
      setProjectImportSharingWarning(null);
      setProjectImportSharingApproved(false);
      setProjectImportPlugins([]);
      setProjectImportPluginsApproved(false);
      setProjectImportCompatibility(null);
      setProjectImportOldVersionApproved(false);
      arcEvents.emit('toast:notify', data.integrityWarning
        ? { title: 'Project imported with a warning', message: 'This older file has no integrity record and could not be checked.', type: 'warning', duration: 7000 }
        : { title: 'Project imported', message: imported?.name || 'Project added to your workspace', type: 'success' });
    } catch (error) {
      if (error.name !== 'AbortError' && !projectImportCancelRequestedRef.current) {
        setProjectImportError(error.message);
        setProjectImportProgress(null);
        if (/password/i.test(error.message || '')) {
          setProjectImportSharingWarning(null);
          setProjectImportCompatibility(null);
        }
        if (/integrity|corrupt/i.test(error.message || '')) arcEvents.emit('toast:notify', { title: 'Project file may be corrupted', message: error.message, type: 'warning', duration: 7000 });
      }
    }
    finally {
      projectImportActiveRef.current = false;
      projectImportCancelRequestedRef.current = false;
      projectImportRequestRef.current = null;
      setProjectBusy(false);
    }
  };

  const cancelProjectImport = () => {
    const wasActive = projectImportActiveRef.current;
    projectImportCancelRequestedRef.current = true;
    const request = projectImportRequestRef.current;
    projectImportRequestRef.current = null;
    request?.abort();
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    const nativeUploadId = projectImportNativeUploadRef.current;
    if (nativeUploadId && typeof invoke === 'function') invoke('cancel_project_import_upload', { uploadId: nativeUploadId }).catch(() => {});
    const sessionId = projectImportSessionRef.current;
    projectImportSessionRef.current = '';
    if (sessionId && authToken) fetch(apiUrl(`/api/projects/import/${encodeURIComponent(sessionId)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } }).catch(() => {});
    if (!wasActive) setProjectBusy(false);
    setProjectImportProgress(null);
    const canceledPath = projectImportFile?.path;
    projectImportPathRef.current = null;
    if (canceledPath) {
      setOpenedProjectFiles((current) => current.filter((path) => path !== canceledPath));
      const queue = window.__ARC_STUDIO_OPEN_FILES__;
      if (Array.isArray(queue)) window.__ARC_STUDIO_OPEN_FILES__ = queue.filter((path) => path !== canceledPath);
    }
    setProjectImportFile(null);
    setProjectImportTrusted(false);
    setProjectImportPassword('');
    setProjectImportSharingWarning(null);
    setProjectImportSharingApproved(false);
    setProjectImportError('');
    setProjectImportCompatibility(null);
    setProjectImportOldVersionApproved(false);
    setProjectImportPlugins([]);
    setProjectImportPluginsApproved(false);
  };

  useEffect(() => {
    if (!desktopMode) return undefined;
    const openFilePicker = (accept, onFile) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.hidden = true;
      document.body.append(input);
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (file) onFile(file);
        input.remove();
      }, { once: true });
      window.addEventListener('focus', () => window.setTimeout(() => input.remove(), 0), { once: true });
      input.click();
    };
    const onMenuAction = (event) => {
      if (window.__ARC_STUDIO_PROMPT_BLOCKED__) return;
      switch (event.detail) {
        case 'file.new-graph': handleAddTab(); break;
        case 'file.new-blank-graph': handleAddBlankGraph(); break;
        case 'file.new-embed-asset': createEmbedAsset(); break;
        case 'file.new-components-asset': createComponentsV2Asset(); break;
        case 'file.new-modal-asset': createModalAsset(); break;
        case 'file.open-graph': openFilePicker('.arcgraph,application/zip', (file) => handleImportGraph(file)); break;
        case 'file.open-project': openFilePicker('.arcproject,application/zip', (file) => {
          setProjectImportFile(file);
          setProjectImportTrusted(false);
          setProjectImportError('');
          setProjectImportCompatibility(null);
          setProjectImportOldVersionApproved(false);
        }); break;
        case 'file.save-graph': handleSaveGraph(); break;
        case 'file.export-graph': handleExportGraph(); break;
        case 'file.export-project': {
          const project = projects.find((item) => item.id === activeProjectId);
          if (project) handleExportProject(project);
          break;
        }
        case 'edit.undo': handleUndo(); break;
        case 'edit.redo': handleRedo(); break;
        case 'view.library': {
          const shouldOpen = !isLibraryOpen;
          setIsLibraryOpen(shouldOpen);
          if (shouldOpen) { setIsProjectsOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(false); }
          break;
        }
        case 'view.console': setConsoleOpenRequest((request) => request + 1); break;
        case 'view.tests': setTestsOpenRequest((request) => request + 1); break;
        case 'view.settings': window.dispatchEvent(new Event('arc:open-editor-settings')); break;
        case 'help.about': window.dispatchEvent(new Event('arc:open-editor-settings-about')); break;
        case 'help.shortcuts': window.dispatchEvent(new Event('arc:open-shortcuts-help')); break;
        case 'help.discord': window.open('https://discord.gg/FMv3T6XSyq', '_blank', 'noopener'); break;
        default: break;
      }
    };
    const dispatchMenuAction = (event) => {
      if (window.__ARC_STUDIO_MENU_ACTION__ === event.detail) window.__ARC_STUDIO_MENU_ACTION__ = null;
      if (!projectWorkspaceConnected) {
        window.__ARC_STUDIO_PENDING_MENU_ACTION__ = event.detail;
        return;
      }
      onMenuAction(event);
    };
    window.addEventListener('arc:desktop-menu-action', dispatchMenuAction);
    const startupAction = window.__ARC_STUDIO_MENU_ACTION__ || window.__ARC_STUDIO_PENDING_MENU_ACTION__;
    if (desktopMode && projectWorkspaceConnected && startupAction) {
      window.__ARC_STUDIO_MENU_ACTION__ = null;
      window.__ARC_STUDIO_PENDING_MENU_ACTION__ = null;
      queueMicrotask(() => onMenuAction({ detail: startupAction }));
    }
    return () => window.removeEventListener('arc:desktop-menu-action', dispatchMenuAction);
  }, [activeProjectId, createComponentsV2Asset, createEmbedAsset, createModalAsset, desktopMode, handleAddBlankGraph, handleAddTab, handleExportGraph, handleExportProject, handleImportGraph, handleRedo, handleSaveGraph, handleUndo, isLibraryOpen, projectWorkspaceConnected, projects]);

  const handleSetProjectLimit = async (value) => {
    if (localDesktopWorkspace || !projectWorkspaceConnected) return;
    try {
      const response = await fetch(apiUrl('/api/projects/settings'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ maxProjects: value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update the project limit.');
      setMaxProjects(localDesktopWorkspace ? null : data.maxProjects ?? null);
    } catch (error) { setProjectError(error.message); }
  };

  const handleSetIdleDisconnectMinutes = async (value) => {
    if (localDesktopWorkspace) return;
    try {
      const response = await fetch(apiUrl('/api/projects/idle-disconnect'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ idleDisconnectMinutes: Number(value) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update the idle timeout.');
      setProjects((current) => current.map((project) => project.id === data.projectId ? { ...project, idleDisconnectMinutes: data.idleDisconnectMinutes } : project));
    } catch (error) { arcEvents.emit('toast:notify', { title: 'Idle timeout not changed', message: error.message, type: 'error' }); }
  };

  const handleActivateProject = async (projectId, allowWhileBusy = false) => {
    if ((!projectWorkspaceConnected && !allowWhileBusy) || !projectId || projectId === activeProjectId || projectBusy && !allowWhileBusy) return;
    setProjectBusy(true);
    setProjectError('');
    try {
      await ensureWorkspaceGraphsSaved();
      const activationUrl = apiUrl(`/api/projects/${encodeURIComponent(projectId)}/activate`);
      const activationOptions = { method: 'POST', headers: { 'x-arc-token': authToken } };
      let response;
      try {
        response = await fetch(activationUrl, activationOptions);
      } catch (firstError) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        try { response = await fetch(activationUrl, activationOptions); }
        catch { throw new Error('The workspace could not be reached while switching projects. Try again.'); }
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not open project.');
      const projectGraphs = (data.graphs || []).map(migrateFunctionGraphEntry);
      setProjects(data.projects || []);
      setMaxProjects(localDesktopWorkspace ? null : data.maxProjects === undefined ? maxProjects : data.maxProjects);
      setNeedsProjectOnboarding(!(data.projects || []).length);
      setActiveProjectId(data.activeProjectId || projectId);
      setSavedGraphs(projectGraphs);
      setGraphTemplates(data.graphLibrary?.templates || []);
      setGraphSnapshots(data.graphLibrary?.snapshots || []);
      setDefaultGraphId(data.graphLibrary?.defaultGraphId ?? '');
      setEmbedAssets(data.embeds || []);
      setBotProfile(data.botProfile || null);
      setBotStatus(data.botStatus || 'DISCONNECTED');
      setBotMetrics(data.botMetrics || { latencyMs: null, averageLatencyMs: null, jitterMs: null, rateLimitedUntil: 0, rateLimitScope: null });
      setLogs(data.logs || []);
      setTabs([]);
      setActiveTabId(null);
      setActiveNodes([]);
      setActiveConnections([]);
      setLogs([]);
      setIsProjectsOpen(false);
      graphsHydratedRef.current = true;
      setWorkspaceHydrated(true);
      if (localDesktopWorkspace) {
        const storedIds = safeStorageGet(`arc_project_${projectId}_arc_open_graph_ids`, null);
        let openIds = [];
        try { openIds = storedIds ? JSON.parse(storedIds) : []; } catch {}
        const graphById = new Map(projectGraphs.map((graph) => [graph.id, graph]));
        const opened = (Array.isArray(openIds) ? openIds.map((id) => graphById.get(id)).filter(Boolean) : []).slice(0, MAX_OPEN_GRAPH_TABS);
        setTabs(opened);
        const preferred = safeStorageGet(`arc_project_${projectId}_arc_active_graph_id`, '');
        setActiveTabId(opened.some((graph) => graph.id === preferred) ? preferred : opened[0]?.id || null);
      } else {
        projectTabStartupPendingRef.current = true;
        projectTabSafeRestorePendingRef.current = true;
        projectTabSafeRestoreProjectRef.current = projectId;
        projectTabStartupBaselineRef.current = new Set();
      }
      setWorkspaceRevision((revision) => revision + 1);
      historyRef.current.clear();
      return true;
    } catch (error) { setProjectError(error.message); return false; }
    finally { setProjectBusy(false); }
  };

  useEffect(() => {
    if (desktopMode || browserRouteHandledRef.current || !isReady || !authToken || projects.length === 0 || !graphsHydratedRef.current) return;
    const route = initialBrowserRouteRef.current;
    if (!route) return;
    if (route.projectId && !projects.some((project) => project.id === route.projectId)) {
      browserRouteHandledRef.current = true;
      browserInitialRouteSettledRef.current = true;
      browserStudioRestorePendingRef.current = false;
      arcEvents.emit('toast:notify', { title: 'Project unavailable', message: 'This project is not available in the current workspace.', type: 'warning' });
      return;
    }
    if (route.projectId && route.projectId !== activeProjectId) {
      if (browserProjectSwitchRef.current) return;
      browserProjectSwitchRef.current = true;
      void handleActivateProject(route.projectId, true).finally(() => { browserProjectSwitchRef.current = false; });
      return;
    }
    if (browserProjectSwitchRef.current) return;
    if (route.projectId && activeProjectId !== route.projectId) return;
    if (route.emptyWorkspace && !route.graphId) {
      setTabs([]);
      setActiveTabId(null);
      setActiveNodes([]);
      setActiveConnections([]);
    }
    if (route.graphId) {
      const graph = savedGraphs.find((item) => item.id === route.graphId);
      if (!graph) {
        browserRouteHandledRef.current = true;
        browserInitialRouteSettledRef.current = true;
        browserStudioRestorePendingRef.current = false;
        arcEvents.emit('toast:notify', { title: 'Graph unavailable', message: 'This graph is not available in the selected project.', type: 'warning' });
        return;
      }
      handleOpenGraph(graph);
      if (route.nodeId) setNodeFocusRequest({ graphId: graph.id, nodeId: route.nodeId, requestId: `url-${Date.now()}` });
    }
    const panel = route.panel;
    setIsLibraryOpen(panel === 'library');
    setIsVariablesOpen(panel === 'variables');
    setIsPluginStoreOpen(panel === 'plugins');
    setIsBotSidebarOpen(panel === 'bot');
    setIsProjectsOpen(panel === 'projects');
    if (route.variableScope === 'project' || route.variableScope === 'graph') setVariableScope(route.variableScope);
    if (['graphs', 'nodes', 'data', 'assets'].includes(route.librarySection)) setLibrarySection(route.librarySection);
    browserRouteHandledRef.current = true;
  }, [activeProjectId, authToken, desktopMode, handleOpenGraph, isReady, projects, savedGraphs, socketReadyRevision]);

  useEffect(() => {
    if (desktopMode || !browserRouteHandledRef.current || !browserStudioRestorePendingRef.current || !authToken || !activeProjectId) return;
    const route = initialBrowserRouteRef.current;
    const studioRoute = route?.studio;
    if (!studioRoute?.kind) {
      browserStudioRestorePendingRef.current = false;
      return;
    }
    if (route.projectId && route.projectId !== activeProjectId) return;
    if (route.graphId && (activeTabId !== route.graphId || !activeGraph)) return;
    if (route.graphId && activeGraph && (
      activeNodes.length !== (activeGraph.nodes || []).length
      || activeNodes.some((item, index) => item !== activeGraph.nodes[index])
      || activeConnections.length !== (activeGraph.connections || []).length
      || activeConnections.some((item, index) => item !== activeGraph.connections[index])
    )) return;
    if (!route.graphId && route.emptyWorkspace && activeTabId) return;

    const matchesStudioRoute = (candidate) => {
      if (!candidate || candidate.kind !== studioRoute.kind) return false;
      for (const key of ['nodeId', 'fieldKey', 'scope', 'variableId', 'mode', 'standaloneTab', 'assetId', 'mediaAssetId', 'blockId', 'blockKey', 'blockCollection', 'tab']) {
        if (studioRoute[key] && candidate[key] !== studioRoute[key]) return false;
      }
      return true;
    };
    const alreadyRestored = [discordTextStudio, embedStudio, permissionStudio, slashCommandStudio, modalStudio]
      .some((studio) => studio?.projectId === activeProjectId && studio.graphId === (route.graphId || null) && matchesStudioRoute(studio.route));
    if (alreadyRestored) {
      browserStudioRestorePendingRef.current = false;
      return;
    }

    const finishRestore = (message) => {
      if (message) {
        browserStudioRestorePendingRef.current = false;
        arcEvents.emit('toast:notify', { title: 'Studio could not be reopened', message, type: 'warning' });
      }
    };
    const findNode = () => activeGraph?.nodes?.find((node) => node.id === studioRoute.nodeId);
    const node = findNode();

    if (studioRoute.kind === 'text-variable') {
      const variables = studioRoute.scope === 'project' ? projectVariables : (activeGraph?.variables || []);
      const variable = variables.find((item) => item.id === studioRoute.variableId);
      if (!variable) { finishRestore('The selected variable is no longer available.'); return; }
      openVariableTextEditor(variable, studioRoute.scope === 'project' ? 'project' : 'graph');
      finishRestore();
      return;
    }
    if (studioRoute.kind === 'media-text') {
      const asset = mediaAssets.find((item) => item.id === studioRoute.mediaAssetId);
      if (!asset) { finishRestore('The selected media file is no longer available.'); return; }
      openProjectMediaText(asset);
      finishRestore();
      return;
    }
    if (studioRoute.kind === 'text-node') {
      if (!node || !studioRoute.fieldKey) { finishRestore('The selected text field is no longer available.'); return; }
      openDiscordTextStudio(node, studioRoute.fieldKey, studioRoute.label || studioRoute.fieldKey, node.data?.[studioRoute.fieldKey] ?? '', studioRoute.maxLength || undefined, undefined, '', null, studioRoute);
      finishRestore();
      return;
    }
    if (studioRoute.kind === 'node-embed-text') {
      const block = node?.data?.blocks?.find((item) => item.id === studioRoute.blockId);
      if (!node || !block || !studioRoute.blockKey) { finishRestore('The selected embed text field is no longer available.'); return; }
      const applyValue = (value) => {
        const blocks = (node.data?.blocks || []).map((item) => item.id === studioRoute.blockId ? { ...item, [studioRoute.blockKey]: value } : item);
        handleNodesChange(activeNodes.map((item) => item.id === node.id ? { ...item, data: { ...item.data, blocks } } : item));
        return true;
      };
      openDiscordTextStudio(node, null, studioRoute.label || studioRoute.blockKey, block[studioRoute.blockKey] ?? '', studioRoute.maxLength || undefined, applyValue, '', { blockId: studioRoute.blockId, blockKey: studioRoute.blockKey }, studioRoute);
      finishRestore();
      return;
    }
    if (['embed', 'components', 'permission', 'arguments', 'popup-modal'].includes(studioRoute.kind)) {
      if (studioRoute.mode === 'asset') {
        const asset = embedAssets.find((item) => item.id === studioRoute.assetId);
        if (!asset) { finishRestore(studioRoute.kind === 'popup-modal' ? 'The selected modal asset is no longer available.' : 'The selected embed asset is no longer available.'); return; }
        if (studioRoute.kind === 'popup-modal') openModalAsset(asset, studioRoute);
        else openEmbedAsset(asset, studioRoute);
      } else if (studioRoute.mode === 'new') {
        if (studioRoute.kind === 'popup-modal') createModalAsset(studioRoute);
        else if (studioRoute.kind === 'components') createComponentsV2Asset(studioRoute);
        else createEmbedAsset(studioRoute);
      } else {
        if (!node) { finishRestore('The selected node is no longer available.'); return; }
        if (studioRoute.kind === 'embed' || studioRoute.kind === 'components') openEmbedStudioForNode(node, studioRoute);
        else if (studioRoute.kind === 'permission') openPermissionStudio({ ...node, label: studioRoute.label || node.label }, studioRoute.mode);
        else if (studioRoute.kind === 'arguments') openSlashCommandStudio(node);
        else openModalStudioForNode(node);
      }
      finishRestore();
      return;
    }
    if (studioRoute.kind === 'embed-text') {
      const parentMode = studioRoute.mode || 'node';
      const parentMatches = embedStudio?.projectId === activeProjectId
        && embedStudio.mode === parentMode
        && (!studioRoute.tab || embedStudio.route?.tab === studioRoute.tab)
        && (parentMode === 'asset' ? embedStudio.id === studioRoute.assetId : parentMode === 'new' || embedStudio.nodeId === studioRoute.nodeId);
      if (!parentMatches) {
        if (parentMode === 'asset') {
          const asset = embedAssets.find((item) => item.id === studioRoute.assetId);
          if (!asset) { finishRestore('The selected embed asset is no longer available.'); return; }
          openEmbedAsset(asset, { kind: 'embed', mode: 'asset', assetId: asset.id, tab: studioRoute.tab || 'embed' });
        } else if (parentMode === 'new') createEmbedAsset({ kind: 'embed', mode: 'new', tab: studioRoute.tab || 'embed' });
        else if (node) openEmbedStudioForNode(node, { kind: parentMode === 'components-node' ? 'components' : 'embed', nodeId: node.id, mode: parentMode, tab: studioRoute.tab || 'embed' });
        else { finishRestore('The selected embed node is no longer available.'); return; }
        return;
      }
      const isComponentsV2Text = studioRoute.blockCollection === 'componentsV2Layout';
      let block = null;
      const findBlock = (nodes) => {
        for (const item of nodes || []) {
          if (item.id === studioRoute.blockId) { block = item; return true; }
          if (findBlock(item.children)) return true;
        }
        return false;
      };
      findBlock(isComponentsV2Text ? embedStudio.componentsV2Layout : embedStudio.blocks);
      if (!block || !studioRoute.blockKey) { finishRestore('The selected embed text field is no longer available.'); return; }
      const value = String(studioRoute.blockKey).split('.').reduce((current, key) => current?.[key], block) ?? '';
      openDiscordTextStudio(null, null, studioRoute.label || studioRoute.blockKey, value, studioRoute.maxLength || undefined,
        (next) => updateEmbedStudioBlockValue(studioRoute.blockId, studioRoute.blockKey, next, studioRoute.blockCollection),
        embedStudio.collabId, { blockId: studioRoute.blockId, blockKey: studioRoute.blockKey, blockCollection: studioRoute.blockCollection }, studioRoute);
      finishRestore();
      return;
    }
    finishRestore('This studio link is not recognized.');
  }, [activeConnections, activeGraph, activeNodes, activeProjectId, activeTabId, authToken, createComponentsV2Asset, createEmbedAsset, desktopMode, discordTextStudio, embedAssets, embedStudio, mediaAssets, modalStudio, openDiscordTextStudio, openEmbedAsset, openEmbedStudioForNode, openModalAsset, openModalStudioForNode, openPermissionStudio, openProjectMediaText, openSlashCommandStudio, openVariableTextEditor, permissionStudio, projectVariables, slashCommandStudio, updateEmbedStudioBlockValue]);

  useEffect(() => {
    if (desktopMode || desktopPasskeyBridgeState || !browserRouteHandledRef.current || browserStudioRestorePendingRef.current || !authToken || !activeProjectId) return;
    if (!browserInitialRouteSettledRef.current) {
      const initialRoute = initialBrowserRouteRef.current;
      if (initialRoute?.projectId && initialRoute.projectId !== activeProjectId) return;
      if (initialRoute?.graphId && (activeTabId !== initialRoute.graphId || !activeGraph)) return;
      if (!initialRoute?.graphId && initialRoute?.emptyWorkspace && activeTabId) return;
      browserInitialRouteSettledRef.current = true;
    }
    const graphId = activeTabId && tabs.some((tab) => tab.id === activeTabId) ? activeTabId : '';
    const segments = ['/projects', encodeURIComponent(projectIdToRouteSegment(activeProjectId))];
    const url = new URL(window.location.href);
    url.search = '';
    const panel = isLibraryOpen ? 'library' : isVariablesOpen ? 'variables' : isPluginStoreOpen ? 'plugins' : isBotSidebarOpen ? 'bot' : isProjectsOpen ? 'projects' : '';
    if (panel) url.searchParams.set('panel', panel);
    if (panel === 'library') url.searchParams.set('library', librarySection);
    if (panel === 'variables') url.searchParams.set('variableScope', variableScope);
    const studioRoute = discordTextStudioOpenForActiveGraph ? discordTextStudio.route
      : embedStudioOpenForActiveGraph ? embedStudio.route
        : permissionStudioOpenForActiveGraph ? permissionStudio.route
          : slashCommandStudioOpenForActiveGraph ? slashCommandStudio.route
            : modalStudioOpenForActiveGraph ? modalStudio.route : activeStudioTabId ? studioWorkspaceTabs.find((tab) => tab.id === activeStudioTabId)?.route || null : null;
    const activeStandaloneTab = studioWorkspaceTabs.find((tab) => tab.id === activeStudioTabId);
    if (activeStandaloneTab && activeStandaloneTab.kind !== 'text' && studioRoute?.mode === 'asset' && studioRoute.assetId) {
      segments.push('assets', encodeURIComponent(studioRoute.kind || 'embed'), encodeURIComponent(assetIdToRouteSegment(studioRoute.assetId, studioRoute.kind)));
    } else if (graphId) segments.push('graphs', encodeURIComponent(graphIdToRouteSegment(graphId)));
    url.pathname = segments.join('/');
    const selectedNode = graphId && !(studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) ? selectedCanvasNodeId : '';
    if (selectedNode) url.searchParams.set('node', selectedNode);
    if (!graphId && !(studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id)) url.searchParams.set('empty', '1');
    if (!activeStandaloneTab || activeStandaloneTab.kind === 'text' || studioRoute?.mode !== 'asset') writeStudioRouteParams(url.searchParams, studioRoute);
    if (url.pathname !== window.location.pathname || url.search !== window.location.search) window.history.replaceState(window.history.state, '', url);
  }, [activeProjectId, activeStudioTabId, activeTabId, desktopMode, desktopPasskeyBridgeState, discordTextStudio, discordTextStudioOpenForActiveGraph, embedStudio, embedStudioOpenForActiveGraph, isBotSidebarOpen, isLibraryOpen, isPluginStoreOpen, isProjectsOpen, isVariablesOpen, librarySection, modalStudio, modalStudioOpenForActiveGraph, permissionStudio, permissionStudioOpenForActiveGraph, selectedCanvasNodeId, slashCommandStudio, slashCommandStudioOpenForActiveGraph, studioWorkspaceTabs, tabs, variableScope, authToken]);

  useEffect(() => {
    const startupProjectId = window.__ARC_STUDIO_CONFIG__?.startupProjectId;
    if (!desktopMode || !startupProjectId || !isReady || !authToken || startupProjectHandledRef.current || !projects.length) return;
    if (!projects.some((project) => project.id === startupProjectId)) {
      startupProjectHandledRef.current = true;
      arcEvents.emit('toast:notify', { title: 'Could not open project', message: 'This project is no longer in the workspace.', type: 'error' });
      return;
    }
    startupProjectHandledRef.current = true;
    if (startupProjectId !== activeProjectId) void handleActivateProject(startupProjectId);
  }, [activeProjectId, authToken, desktopMode, isReady, projects]);

  const handleOpenProjectInNewWindow = async (project) => {
    if (!desktopMode || !localDesktopWorkspace || !project) return;
    try {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') throw new Error('Desktop window controls are unavailable.');
      await invoke('open_project_window', {
        projectId: project.id,
        apiBaseUrl: window.__ARC_STUDIO_CONFIG__?.apiBaseUrl || window.location.origin
      });
      arcEvents.emit('toast:notify', { title: 'Project window opened', message: project.name, type: 'success' });
    } catch (error) {
      arcEvents.emit('toast:notify', { title: 'Could not open project window', message: error.message, type: 'error' });
    }
  };

  const openProjectMenu = (event, project, anchor = null) => {
    if (!projectWorkspaceConnected) return;
    event.preventDefault?.();
    event.stopPropagation();
    const root = document.querySelector('.app-root');
    const bounds = root?.getBoundingClientRect();
    const scale = getArcUiScale();
    const rootWidth = root?.offsetWidth || window.innerWidth / scale;
    const rootHeight = root?.offsetHeight || window.innerHeight / scale;
    const clientX = anchor?.x ?? event.clientX;
    const clientY = anchor?.y ?? event.clientY;
    const x = (clientX - (bounds?.left || 0)) / scale;
    const y = (clientY - (bounds?.top || 0)) / scale;
    const menuWidth = 190;
    const menuHeight = ((desktopMode && localDesktopWorkspace ? 7 : 3) + (canManageProjects ? 1 : 0)) * 40 - 4;
    setProjectMenu({ project, x: Math.max(8, Math.min(x, rootWidth - menuWidth - 8)), y: Math.max(8, Math.min(y, rootHeight - menuHeight - 8)) });
  };

  const handleRenameProject = async (event, projectOverride = null, nameOverride = null) => {
    event?.preventDefault?.();
    const targetProject = projectOverride || projectRename;
    if (!targetProject || projectActionsDisabled || !canManageProjects) return;
    const name = String(nameOverride ?? projectRenameName).trim();
    if (!name) {
      if (projectOverride) arcEvents.emit('toast:notify', { title: 'Project not renamed', message: 'Enter a project name.', type: 'warning' });
      else setProjectRenameError('Enter a project name.');
      return;
    }
    if (name.length > 64) {
      if (projectOverride) arcEvents.emit('toast:notify', { title: 'Project not renamed', message: 'Project names can be up to 64 characters.', type: 'warning' });
      else setProjectRenameError('Project names can be up to 64 characters.');
      return;
    }
    setProjectBusy(true);
    setProjectRenameError('');
    try {
      const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(targetProject.id)}/rename`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ name })
      });
      let data = {};
      try { data = await response.json(); } catch {}
      if (!response.ok) throw new Error(data.error || 'Could not rename the project.');
      if (Array.isArray(data.projects)) setProjects(data.projects);
      else setProjects((current) => current.map((project) => project.id === data.project?.id ? data.project : project));
      setProjectRename(null);
      setProjectRenameName('');
    } catch (error) {
      if (projectOverride) arcEvents.emit('toast:notify', { title: 'Project not renamed', message: error.message || 'Could not rename the project.', type: 'error' });
      else setProjectRenameError(error.message || 'Could not rename the project.');
    } finally {
      setProjectBusy(false);
    }
  };

  const handleDeleteProject = async (projectOverride = null, confirmedNameOverride = null) => {
    const targetProject = projectOverride || projectDelete;
    const confirmedName = confirmedNameOverride ?? projectDeleteName;
    if (!targetProject || projectActionsDisabled) return;
    setProjectBusy(true);
    setProjectDeleteError('');
    try {
      if (targetProject.id === activeProjectId) await ensureWorkspaceGraphsSaved();
      const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(targetProject.id)}`), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ confirmName: confirmedName })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not delete the project.');
      setProjects((data.projects || []).filter((project) => project.id !== data.deletedProjectId));
      setMaxProjects(localDesktopWorkspace ? null : data.maxProjects === undefined ? maxProjects : data.maxProjects);
      safeStorageRemove(`arc_project_${targetProject.id}_arc_open_graph_ids`);
      safeStorageRemove(`arc_project_${targetProject.id}_arc_active_graph_id`);
      if (targetProject.id === activeProjectId) {
        setActiveProjectId(data.activeProjectId || '');
        setNeedsProjectOnboarding(!(data.projects || []).length);
        setSavedGraphs((data.graphs || []).map(migrateFunctionGraphEntry));
        setGraphTemplates(data.graphLibrary?.templates || []);
        setGraphSnapshots(data.graphLibrary?.snapshots || []);
        setDefaultGraphId(data.graphLibrary?.defaultGraphId ?? '');
        setEmbedAssets(data.embeds || []);
        setBotProfile(data.botProfile || null);
        setBotStatus('DISCONNECTED');
        setBotMetrics({ latencyMs: null, averageLatencyMs: null, jitterMs: null, rateLimitedUntil: 0, rateLimitScope: null });
        setTabs([]);
        setActiveTabId(null);
        setActiveNodes([]);
        setActiveConnections([]);
        setLogs([]);
        graphsHydratedRef.current = true;
        setWorkspaceHydrated(true);
        historyRef.current.clear();
        setWorkspaceRevision((revision) => revision + 1);
      }
      setProjectDelete(null);
      setProjectDeleteName('');
    } catch (error) {
      if (projectOverride) arcEvents.emit('toast:notify', { title: 'Project not deleted', message: error.message || 'Could not delete the project.', type: 'error' });
      else setProjectDeleteError(error.message);
    }
    finally { setProjectBusy(false); }
  };

  const attemptDeleteProject = () => {
    if (!projectDelete || projectActionsDisabled) return;
    if (projectDeleteName.trim() !== projectDelete.name) {
      setProjectDeletePromptError('Enter the exact project name to confirm.');
      setProjectDeleteFieldShake(false);
      if (projectDeleteFeedbackTimerRef.current) clearTimeout(projectDeleteFeedbackTimerRef.current);
      if (projectDeleteShakeTimerRef.current) clearTimeout(projectDeleteShakeTimerRef.current);
      projectDeleteInputRef.current?.focus();
      requestAnimationFrame(() => setProjectDeleteFieldShake(true));
      projectDeleteShakeTimerRef.current = setTimeout(() => setProjectDeleteFieldShake(false), 1000);
      projectDeleteFeedbackTimerRef.current = setTimeout(() => setProjectDeletePromptError(''), 1600);
      return;
    }
    setProjectDeletePromptError('');
    handleDeleteProject();
  };

  useEffect(() => {
    if (!projectMenu) return undefined;
    const dismiss = () => setProjectMenu(null);
    const keydown = (event) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', dismiss);
    window.addEventListener('keydown', keydown);
    const removePageBlurListener = onPageBlur(dismiss);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('keydown', keydown);
      removePageBlurListener();
    };
  }, [projectMenu]);

  const handleCreateFirstProject = async (name, templateId = 'blank') => {
    const response = await fetch(apiUrl('/api/projects/initialize'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
      body: JSON.stringify({ name, templateId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not create the project.');
    const projectId = data.project?.id;
    if (!projectId) throw new Error('The workspace did not return the new project.');
    setProjects(data.projects || []);
    setMaxProjects(localDesktopWorkspace ? null : data.maxProjects === undefined ? maxProjects : data.maxProjects);
    setActiveProjectId(data.activeProjectId || projectId);
    const initialGraphs = (data.graphs || []).map(migrateFunctionGraphEntry);
    setSavedGraphs(initialGraphs);
    setGraphTemplates(data.graphLibrary?.templates || []);
    setGraphSnapshots(data.graphLibrary?.snapshots || []);
    setDefaultGraphId(data.graphLibrary?.defaultGraphId ?? '');
    setEmbedAssets(data.embeds || []);
    setBotProfile(data.botProfile || null);
    const initialTabs = initialGraphs;
    setTabs(initialTabs);
    setActiveTabId(initialTabs[0]?.id || null);
    setNeedsProjectOnboarding(false);
    graphsHydratedRef.current = true;
    setWorkspaceHydrated(true);
    historyRef.current.clear();
    setWorkspaceRevision((revision) => revision + 1);
  };

  const activateWorkspace = async (mode, url = '') => {
    if (desktopMode) await closeDesktopPrompts().catch(() => {});
    try {
      writeWindowStorage('arc_workspace_mode', mode);
      if (mode === 'remote') writeWindowStorage('arc_remote_workspace_url', url);
    } catch {}
    deletedGraphsRef.current.clear();
    reconnectGraphBaseRef.current.clear();
    collaborationPresenceRef.current = { projectId: '', graphId: '' };
    pendingCollaborationActionRef.current.clear();
    latestRemoteCollaborationRevisionRef.current.clear();
    localCanvasMotionRoomRef.current = '';
    collaborationMotionSendIntervalRef.current = COLLABORATION_ACTION_BATCH_MS;
    clearRemoteCollaborationActionBatch();
    liveGraphReadyRef.current.clear();
    liveGraphBaseRef.current.clear();
    liveGraphRevisionRef.current.clear();
    lastLiveGraphSentRef.current.clear();
    pendingLiveGraphRef.current.clear();
    remoteProjectTabGraphsRef.current.clear();
    unsharedProjectTabIdsRef.current.clear();
    initialGraphStatesRef.current.clear();
    projectTabSyncRef.current = { projectId: '', socketRevision: -1, graphIds: [] };
    projectTabStartupBaselineRef.current = new Set();
    projectTabStartupPendingRef.current = !(desktopMode && mode === 'local');
    projectTabSafeRestorePendingRef.current = !(desktopMode && mode === 'local');
    projectTabSafeRestoreProjectRef.current = '';
    for (const timer of liveGraphSendTimersRef.current.values()) window.clearTimeout(timer);
    liveGraphSendTimersRef.current.clear();
    window.clearTimeout(collaborationActionTimerRef.current);
    collaborationActionTimerRef.current = null;
    setWorkspaceMode(mode);
    setFailedWorkspaceNodeTypes(new Set());
    nodeRegistryRevisionRef.current = '';
    installedPluginsRef.current = [];
    setInstalledPlugins([]);
    registerPluginNodeDefinitions([]);
    setPluginDefinitionsRevision((revision) => revision + 1);
    setTransientCanvasMotionSupported(false);
    setSupportedWorkspaceNodeTypes(null);
    setWorkspaceCompatibilityNotice('');
    setWorkspaceSwitchOpen(false);
    if (mode === 'remote') setRemoteWorkspaceUrl(url);
    if (mode === 'remote') {
      safeStorageRemove('arc_token');
      setAuthToken('');
    }
    setWorkspaceError('');
    setCurrentUser(null);
    setAuthToken(mode === 'local' && desktopMode
      ? readLocalDesktopSessionToken() || safeStorageGet('arc_token')
      : safeStorageGet('arc_token'));
    setNeedsSetup(false);
    setIsReady(false);
    setTabs([]);
    setSavedGraphs([]);
    setEmbedAssets([]);
    setMediaAssets([]);
    setActiveTabId(null);
    setActiveNodes([]);
    setActiveConnections([]);
    setGraphTemplates([]);
    setGraphSnapshots([]);
    graphsHydratedRef.current = false;
    setWorkspaceHydrated(false);
    historyRef.current.clear();
    setWorkspaceRevision((revision) => revision + 1);
  };

  const handleConnectWorkspace = async (value) => {
    if (!networkOnline) throw new Error('External workspaces are unavailable offline.');
    const url = normalizeWorkspaceUrl(value);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${url}/api/system/status`, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Workspace responded with HTTP ${response.status}.`);
      let status;
      try { status = await response.json(); }
      catch { throw new Error('This server did not return a valid ARC Studio response.'); }
      if (typeof status.isSetupCompleted !== 'boolean') throw new Error('This server is not an ARC Studio workspace.');
      const requiredClientVersion = String(status.minimumClientVersion || status.version || '').trim();
      const minimumVersionOrder = compareArcVersions(studioPackage.version, requiredClientVersion);
      if (minimumVersionOrder === null || minimumVersionOrder < 0) throw new Error(`Update ARC Studio to ${requiredClientVersion || 'the required version'} or newer before connecting.`);
      const registryCompatibility = getNodeRegistryCompatibility({
        nodeRegistryProtocolVersion: status.nodeRegistryProtocolVersion,
        nodeRegistryFeatures: SUPPORTED_NODE_REGISTRY_FEATURES
      }, status.nodeRegistryRequiredFeatures);
      if (!registryCompatibility.compatible) {
        const unsupported = registryCompatibility.unsupportedFeatures.length ? ` Unsupported features: ${registryCompatibility.unsupportedFeatures.join(', ')}.` : '';
        throw new Error(`This workspace requires node registry protocol ${status.nodeRegistryProtocolVersion ?? 'unknown'}, which this client cannot use.${unsupported} Update ARC Studio before connecting.`);
      }
      setMinimumRequiredClientVersion(requiredClientVersion);
      let compatibilityNotice = '';
      let supportedNodeTypes = null;
      if (desktopMode) {
        setWorkspaceNodeDefinitions(null);
        setFailedWorkspaceNodeTypes(new Set());
        nodeRegistryRevisionRef.current = '';
        setPluginDefinitionsRevision((revision) => revision + 1);
        const serverVersion = String(status.version || '').trim();
        const versionOrder = compareArcVersions(serverVersion, studioPackage.version);
        let serverNodeTypes = Array.isArray(status.supportedNodeTypes) ? status.supportedNodeTypes : null;
        if (Array.isArray(serverNodeTypes) && serverNodeTypes.length && serverNodeTypes.every((type) => typeof type === 'string')) {
          supportedNodeTypes = new Set(serverNodeTypes);
        }
        if (versionOrder < 0) compatibilityNotice = `Connected to older workspace version ${serverVersion}.`;
        else if (versionOrder > 0) compatibilityNotice = `Connected to newer workspace version ${serverVersion}. Some editor-specific controls may not be available.`;
      }
      const name = (typeof status.workspaceName === 'string' && status.workspaceName.trim() ? status.workspaceName.trim() : new URL(url).host).slice(0, 35);
      await activateWorkspace('remote', url);
      setRemoteWorkspaceName(name);
      safeStorageSet('arc_remote_workspace_name', name);
      setTransientCanvasMotionSupported(status.collaborationFeatures?.transientCanvasMotion === true);
      setWorkspaceSupportsPasskeys(status.securityFeatures?.passkeys === true);
      setSupportedWorkspaceNodeTypes(supportedNodeTypes);
      setWorkspaceCompatibilityNotice(compatibilityNotice);
      return { notice: compatibilityNotice };
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The workspace did not respond in time.');
      if (error instanceof TypeError) throw new Error('Could not reach this workspace. Check the URL, network, and server CORS settings.');
      throw error;
    } finally {
      window.clearTimeout(timeout);
      controller.abort();
    }
  };
  connectWorkspaceRef.current = handleConnectWorkspace;

  useEffect(() => {
    if (!desktopMode) return undefined;
    let disposed = false;
    let unsubscribe = () => {};
    let unsubscribeTickets = () => {};
    let queue = Promise.resolve();
    const finishDesktopPasskey = async ({ state, ticket }) => {
      const flow = peekDesktopPasskeyFlow(state);
      if (!flow) return;
      let kind = flow.kind;
      try {
        const result = await redeemDesktopPasskey({ state, ticket });
        kind = result.flow.kind;
        if (kind === 'authentication') {
          await connectWorkspaceRef.current?.(result.flow.origin);
          await authCompleteRef.current?.(result.token, result.user, result.flow.persistSession, 'remote');
          arcEvents.emit('toast:notify', { title: 'Signed in with a passkey', message: result.user?.username || '', type: 'success' });
        } else {
          arcEvents.emit('toast:notify', { title: 'Passkey added', message: 'You can use it the next time you sign in.', type: 'success' });
          arcEvents.emit('passkeys:changed', { passkeys: result.passkeys });
        }
        const invoke = window.__TAURI_INTERNALS__?.invoke;
        if (typeof invoke === 'function') await invoke('show_main_window_after_startup').catch(() => {});
        arcEvents.emit('desktop-passkey:finished', { ok: true, kind });
      } catch (error) {
        const message = error?.message || 'The passkey request could not be completed.';
        arcEvents.emit('toast:notify', {
          title: kind === 'registration' ? 'Passkey setup failed' : 'Passkey sign in failed',
          message,
          type: 'error',
          duration: 8000
        });
        arcEvents.emit('desktop-passkey:finished', { ok: false, kind, error: message });
      }
    };
    subscribeDesktopPasskeyCallbacks((urls) => {
      for (const raw of urls || []) {
        const callback = parseDesktopPasskeyCallback(raw);
        if (!callback) continue;
        queue = queue.then(() => finishDesktopPasskey(callback)).catch(() => {});
      }
    }, (error) => {
      if (disposed) return;
      arcEvents.emit('toast:notify', {
        title: 'Passkey links unavailable',
        message: error?.message || 'ARC Studio could not listen for passkey responses.',
        type: 'warning',
        duration: 8000
      });
    }).then((cleanup) => {
      if (disposed) cleanup();
      else unsubscribe = cleanup;
    });
    unsubscribeTickets = subscribeDesktopPasskeyTickets((notice) => {
      if (!notice || notice.ended) {
        arcEvents.emit('toast:notify', {
          title: 'Passkey request ended',
          message: 'The passkey request ended before it was approved. Start again from ARC Studio.',
          type: 'info',
          duration: 6000
        });
        arcEvents.emit('desktop-passkey:finished', { ok: false, kind: notice?.kind || 'authentication', error: 'The passkey request ended before it was approved.' });
        return;
      }
      queue = queue.then(() => finishDesktopPasskey({ state: notice.state, ticket: notice.ticket }));
      return queue;
    });
    return () => { disposed = true; unsubscribe(); unsubscribeTickets(); };
  }, [desktopMode]);

  useEffect(() => {
    if (!desktopMode) return undefined;
    const surface = (workspaceSwitchOpen || needsSetup || needsProjectOnboarding || !authToken || !currentUser) ? 'splash' : 'workspace';
    try { window.__TAURI_INTERNALS__?.invoke?.('set_menu_context', { surface })?.catch?.(() => {}); } catch {}
    return undefined;
  }, [authToken, currentUser, desktopMode, needsProjectOnboarding, needsSetup, workspaceSwitchOpen]);

  const handleSelectWorkspace = async (mode) => {
    if (mode === 'local' && workspaceMode !== 'local') await activateWorkspace('local');
  };

  const handleRetryWorkspace = () => {
    setWorkspaceError('');
    setIsReady(false);
    setWorkspaceRevision((revision) => revision + 1);
  };

  const handleSwitchWorkspace = async () => {
    if (desktopMode) await closeDesktopPrompts().catch(() => {});
    if (workspaceMode === 'local' && authToken && currentUser) {
      localSessionRef.current = { token: authToken, user: currentUser };
      try {
        if (localStorage.getItem('arc_local_keep_signed_in') !== 'false') writeLocalDesktopSessionToken(authToken);
        else removeLocalDesktopSessionToken();
      } catch { writeLocalDesktopSessionToken(authToken); }
    }
    workspaceReturnRef.current = authToken && currentUser ? {
      mode: workspaceMode,
      url: workspaceMode === 'remote' ? remoteWorkspaceUrl : '',
      name: workspaceMode === 'remote' ? remoteWorkspaceName : '',
      token: authToken,
      user: currentUser
    } : null;
    safeStorageRemove('arc_token');
    setAuthToken('');
    setCurrentUser(null);
    setWorkspaceSwitchOpen(true);
  };

  const handleBackToWorkspaceEditor = async () => {
    if (desktopMode) await closeDesktopPrompts().catch(() => {});
    const session = workspaceReturnRef.current;
    if (!session?.token) return;
    try {
      writeWindowStorage('arc_workspace_mode', session.mode);
      if (session.mode === 'remote') writeWindowStorage('arc_remote_workspace_url', session.url);
    } catch {}
    setWorkspaceMode(session.mode);
    if (session.mode === 'remote') {
      setRemoteWorkspaceUrl(session.url);
      setRemoteWorkspaceName(session.name || '');
      safeStorageSet('arc_remote_workspace_name', session.name || '');
    }
    setWorkspaceError('');
    setIsReady(false);
    try {
      const profileUrl = session.mode === 'remote'
        ? new URL('/api/auth/me', normalizeWorkspaceUrl(session.url)).href
        : apiUrl('/api/auth/me');
      const response = await fetch(profileUrl, { headers: { 'x-arc-token': session.token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.user) throw new Error(`The saved ${session.mode === 'local' ? 'Local Workspace' : 'workspace'} session has expired. Sign in again.`);
      if (session.mode === 'local') localSessionRef.current = { token: session.token, user: data.user };
      safeStorageSet('arc_token', session.token);
      setAuthToken(session.token);
      setCurrentUser(data.user);
      setWorkspaceError('');
      setWorkspaceSwitchOpen(false);
      workspaceReturnRef.current = null;
      setWorkspaceRevision((revision) => revision + 1);
    } catch (error) {
      if (session.mode === 'local') {
        localSessionRef.current = null;
        removeLocalDesktopSessionToken();
      }
      workspaceReturnRef.current = null;
      safeStorageRemove('arc_token');
      setAuthToken('');
      setCurrentUser(null);
      setWorkspaceError(error?.message || 'The saved session has expired. Sign in again.');
      setWorkspaceSwitchOpen(false);
      setIsReady(true);
    }
  };

  const handleResetLocalData = async (password) => {
    if (!desktopMode || workspaceMode !== 'local') throw new Error('Reset is available for the desktop Local Workspace only.');
    if (currentUser?.isPrimaryAdmin !== true) throw new Error('Only the Local Workspace owner can delete its data.');
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') throw new Error('The desktop reset service is unavailable.');
    let serverPort = null;
    try {
      const configuredApiUrl = window.__ARC_STUDIO_CONFIG__?.apiBaseUrl || '';
      const serverUrl = new URL(configuredApiUrl || (import.meta.env.DEV ? window.location.origin : ''));
      if (serverUrl.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(serverUrl.hostname)) {
        serverPort = Number(serverUrl.port) || 80;
      }
    } catch { /* Rust */ }
    await invoke('reset_local_data', { username: currentUser?.username || '', password, serverPort });
    try {
      const windowPrefix = `::window:${encodeURIComponent(String(window.__ARC_STUDIO_CONFIG__?.windowId || 'main'))}`;
      for (const key of Object.keys(localStorage)) {
        if (!key.includes(windowPrefix) || key.startsWith('arc_remote_') || key.startsWith('arc_trusted_') || key.includes('::workspace:')) continue;
        localStorage.removeItem(key);
      }
      writeWindowStorage('arc_workspace_mode', 'local');
      sessionStorage.clear();
    } catch {}
  };

  const adjustUiScale = (step) => {
    setSettings((current) => {
      const currentScale = Number(current.uiScale) || 100;
      const nextScale = String(Math.min(140, Math.max(80, currentScale + step)));
      const next = { ...current, uiScale: nextScale };
      safeStorageSet('arc_editor_settings', JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    if (!authToken || remoteWorkspaceBlocked || settings.autoSnapshots === false) return undefined;
    const intervalMinutes = Math.max(10, Math.min(1440, Number(settings.snapshotIntervalMinutes) || 30));
    const retentionHours = settings.snapshotRetentionHours === 0 || settings.snapshotRetentionHours === '0'
      ? 0
      : Math.max(12, Math.min(8760, Number(settings.snapshotRetentionHours) || 12));
    const timer = window.setInterval(async () => {
      if (autoSnapshotInFlightRef.current) return;
      const graphs = tabsRef.current.filter((graph) => graph?.id && !graph.localRecoveryOnly && Array.isArray(graph.nodes) && Array.isArray(graph.connections));
      if (!graphs.length) return;
      autoSnapshotInFlightRef.current = true;
      try {
        for (const graph of graphs) {
          const response = await fetch(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}/snapshots`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
            body: JSON.stringify({ graph, name: 'Automatic checkpoint', automatic: true, retentionHours })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Could not save an automatic graph snapshot.');
          if (Array.isArray(data.snapshots)) setGraphSnapshots(data.snapshots);
        }
      } catch (error) {
        arcEvents.emit('toast:notify', { title: 'Automatic snapshot failed', message: error.message, type: 'error' });
      } finally {
        autoSnapshotInFlightRef.current = false;
      }
    }, intervalMinutes * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authToken, remoteWorkspaceBlocked, settings.autoSnapshots, settings.snapshotIntervalMinutes, settings.snapshotRetentionHours]);

  useEffect(() => {
    if (remoteWorkspaceBlocked) return undefined;
    const onKeyDown = (event) => {
      if (window.__ARC_STUDIO_PROMPT_BLOCKED__) return;
      if (typeof event.key !== 'string') return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('.settings-shortcut-record.is-recording')) return;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const configuredShortcuts = settings.shortcuts || {};
      const shortcuts = { ...DEFAULT_SHORTCUTS, redo: getDefaultShortcut('redo', shortcutPlatform), ...configuredShortcuts };
      if (!Object.prototype.hasOwnProperty.call(configuredShortcuts, 'redo') || configuredShortcuts.redo === DEFAULT_SHORTCUTS.redo) shortcuts.redo = getDefaultShortcut('redo', shortcutPlatform);
      if (!Object.prototype.hasOwnProperty.call(configuredShortcuts, 'toggleEditorLock') || configuredShortcuts.toggleEditorLock === DEFAULT_SHORTCUTS.toggleEditorLock) shortcuts.toggleEditorLock = getDefaultShortcut('toggleEditorLock', shortcutPlatform);
      if (shortcutMatches(event, shortcuts.toggleEditorLock)) {
        event.preventDefault();
        event.stopPropagation();
        if (!(target instanceof HTMLElement && target.closest('[role="dialog"]')) && !closeGraphDialog) {
          handleToggleLock();
        }
        return;
      }
      if (shortcutMatches(event, shortcuts.closeTab)) {
        event.preventDefault();
        event.stopPropagation();
        const dialogIsOpen = Boolean(closeGraphDialog) || (target instanceof HTMLElement && target.closest('[role="dialog"]'));
        if (!dialogIsOpen) {
          if (activeStudioTabId) closeStudioWorkspaceTab(activeStudioTabId);
          else if (activeTabId) handleCloseTab(activeTabId);
        }
        return;
      }
      if (shortcutMatches(event, shortcuts.connectGateway)) {
        event.preventDefault();
        event.stopPropagation();
        if (!(target instanceof HTMLElement && target.closest('[role="dialog"]'))) {
          if (botStatus !== 'CONNECTING' && !botStartPendingRef.current) {
            if (botStatus === 'ONLINE') handleStopBot();
            else handleStartBot();
          }
        }
        return;
      }
      const isSaveTargetInput = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      const isShortcutStudioEditor = discordTextStudioOpenForActiveGraph || embedStudioOpenForActiveGraph;
      if (shortcutMatches(event, shortcuts.saveGraph)
        && (!isSaveTargetInput || isShortcutStudioEditor)
        && (!(target instanceof HTMLElement && target.closest('[role="dialog"]')) || isShortcutStudioEditor)) {
        event.preventDefault();
        event.stopPropagation();
        if (discordTextStudioOpenForActiveGraph) handleSaveTextStudio();
        else if (embedStudioOpenForActiveGraph) handleSaveEmbedShortcut();
        else handleSaveGraph();
        return;
      }
      if (target instanceof HTMLElement && target.closest('[role="dialog"]')) return;
      const isShortcutInput = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (!isShortcutInput && !(target instanceof HTMLElement && target.closest('.arc-dropdown')) && embedStudioOpenForActiveGraph && shortcutMatches(event, shortcuts.togglePreviewMode)) {
        event.preventDefault();
        event.stopPropagation();
        window.dispatchEvent(new Event('arc:toggle-message-preview-mode'));
        return;
      }
      const isBlockedSplashThemeShortcut = intelMacDevDesktop
        && (desktopPasskeyBridgeState || !isReady || workspaceSwitchOpen || needsSetup || needsProjectOnboarding || !authToken || !currentUser);
      if (!isShortcutInput && shortcutMatches(event, shortcuts.cycleTheme)) {
        event.preventDefault();
        event.stopPropagation();
        if (!isBlockedSplashThemeShortcut) {
          const currentIndex = THEME_PRESETS.findIndex((preset) => preset.id === colorTheme);
          const nextPreset = THEME_PRESETS[(currentIndex + 1) % THEME_PRESETS.length];
          handleColorThemeChange(nextPreset.id);
        }
        return;
      }
      if (!isShortcutInput && shortcutMatches(event, shortcuts.cycleThemePrevious)) {
        event.preventDefault();
        event.stopPropagation();
        if (!isBlockedSplashThemeShortcut) {
          const currentIndex = THEME_PRESETS.findIndex((preset) => preset.id === colorTheme);
          const previousIndex = (currentIndex - 1 + THEME_PRESETS.length) % THEME_PRESETS.length;
          handleColorThemeChange(THEME_PRESETS[previousIndex].id);
        }
        return;
      }
      if (command && !event.altKey && key === 'f') {
        const sidebarOpen = isLibraryOpen || isProjectsOpen || isPluginStoreOpen || isBotSidebarOpen || isVariablesOpen;
        if (sidebarOpen) {
          event.preventDefault();
          event.stopPropagation();
          window.dispatchEvent(new Event('arc:canvas-find-close'));
          const searchInput = document.querySelector('.graph-library-search input, aside[aria-label="Projects"] .project-sidebar-search input, aside[aria-label="Plugin store"] .plugin-store-search input, aside[aria-label="Bot"] input[placeholder*="search" i], aside[aria-label="Variables"] input[placeholder*="search" i], aside input[placeholder^="Filter " i]');
          if (searchInput instanceof HTMLInputElement && !searchInput.disabled) {
            searchInput.focus();
            searchInput.select();
          }
          return;
        }
      }
      if (command && !event.altKey && key === 'g'
        && (isLibraryOpen || isProjectsOpen || isPluginStoreOpen || isBotSidebarOpen || isVariablesOpen)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (shortcutMatches(event, shortcuts.switchTabNext) && tabs.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        const currentIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId));
        const nextTabId = tabs[(currentIndex + 1) % tabs.length].id;
        setActiveTabId(nextTabId);
        rememberUserGraph(nextTabId);
        return;
      }
      if (shortcutMatches(event, shortcuts.switchTabPrevious) && tabs.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        const currentIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId));
        const nextTabId = tabs[(currentIndex - 1 + tabs.length) % tabs.length].id;
        setActiveTabId(nextTabId);
        rememberUserGraph(nextTabId);
        return;
      }
      const isTextEditingTarget = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (!isTextEditingTarget && shortcutMatches(event, shortcuts.exportBot)) {
        event.preventDefault();
        event.stopPropagation();
        handleExportBot();
        return;
      }
      if (shortcutMatches(event, shortcuts.newGraph) || shortcutMatches(event, shortcuts.newBlankGraph)) {
        event.preventDefault();
        event.stopPropagation();
        if (shortcutMatches(event, shortcuts.newBlankGraph)) handleAddBlankGraph();
        else handleAddTab();
        return;
      }
      const selectedNodeMoveLocked = nodeMoveLockState.roomKey === `${activeProjectId}:${activeTabId}`
        && Boolean(nodeMoveLockState.locks[selectedCanvasNodeId]);
      const renameShortcut = !isTextEditingTarget && !isLocked && !selectedNodeMoveLocked && selectedCanvasNodeCount === 1 && selectedCanvasNodeId
        && shortcutMatches(event, shortcuts.renameNode);
      if (renameShortcut) {
        const selectedNode = activeNodes.find((node) => node.id === selectedCanvasNodeId);
        if (selectedNode) {
          event.preventDefault();
          event.stopPropagation();
          openNodeRename(selectedNode);
          return;
        }
      }
      if (shortcutMatches(event, shortcuts.reloadStudio)) {
        event.preventDefault();
        event.stopPropagation();
        const hasUnsavedGraphs = tabs.some((graph) => graph.isDirty || !savedGraphs.some((saved) => saved.id === graph.id));
        if (hasUnsavedGraphs || hasUnsavedStudioChanges) {
          void requestConfirmation({
            title: 'Reload ARC Studio?',
            subtitle: 'Some changes have not been saved.',
            message: 'Reloading now will discard your unsaved changes.',
            confirmText: 'Reload',
            cancelText: 'Keep editing',
            variant: 'danger'
          }).then((confirmed) => {
            if (confirmed) window.location.reload();
          });
        } else {
          window.location.reload();
        }
        return;
      }
      if (shortcutMatches(event, shortcuts.toggleConsole)) {
        event.preventDefault();
        event.stopPropagation();
        setConsoleOpenRequest((request) => request + 1);
        return;
      }
      if (shortcutMatches(event, shortcuts.openSearch)) {
        event.preventDefault();
        setIsPaletteOpen(false);
        setIsCommandPaletteOpen(true);
        return;
      }
      const isEditing = target instanceof HTMLElement && (
        target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || Boolean(target.closest('.arc-dropdown'))
      );
      if (command && !event.altKey && (key === '+' || key === '=' || key === 'add')) {
        event.preventDefault();
        adjustUiScale(10);
        return;
      }
      if (command && !event.altKey && (key === '-' || key === '_' || key === 'subtract')) {
        event.preventDefault();
        adjustUiScale(-10);
        return;
      }
      if (isEditing) {
        return;
      }
      if (shortcutMatches(event, shortcuts.addNode)) {
        event.preventDefault();
        openPaletteAt();
      } else if (localDesktopWorkspace && shortcutMatches(event, shortcuts.arrangeNodes)) {
        event.preventDefault();
        handleAutoLayout();
      } else if (shortcutMatches(event, shortcuts.toggleLibrary)) {
        event.preventDefault();
        const shouldOpen = !isLibraryOpen;
        setIsLibraryOpen(shouldOpen);
        if (shouldOpen) { setIsProjectsOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(false); }
      } else if (shortcutMatches(event, shortcuts.undo)) {
        event.preventDefault();
        handleUndo();
      } else if (shortcutMatches(event, shortcuts.redo)) {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeCollabStudio, activeNodes, activeProjectId, activeStudioTabId, activeTabId, authToken, botStatus, closeGraphDialog, closeStudioWorkspaceTab, colorTheme, currentUser, desktopMode, desktopPasskeyBridgeState, discordTextStudioOpenForActiveGraph, embedStudio, embedStudioOpenForActiveGraph, handleAddBlankGraph, handleAddTab, handleAutoLayout, handleCloseTab, handleColorThemeChange, handleExportBot, handleSaveEmbedShortcut, handleSaveGraph, handleSaveTextStudio, handleRedo, handleToggleLock, handleStartBot, handleStopBot, handleUndo, hasUnsavedStudioChanges, intelMacDevDesktop, isBotSidebarOpen, isLibraryOpen, isPluginStoreOpen, isProjectsOpen, isReady, isVariablesOpen, isLocked, localDesktopWorkspace, needsProjectOnboarding, needsSetup, nodeMoveLockState, openNodeRename, openPaletteAt, rememberUserGraph, remoteWorkspaceBlocked, requestConfirmation, savedGraphs, selectedCanvasNodeCount, selectedCanvasNodeId, settings.shortcuts, shortcutPlatform, tabs, workspaceSwitchOpen]);

  const handleUpdateSettings = (next) => {
    if (safeMode) return;
    const { updateChannel: _legacyUpdateChannel, canvasRenderer: _removedRenderer, ...persistedSettings } = next;
    const rendererDebugSource = persistedSettings.rendererDebug && typeof persistedSettings.rendererDebug === 'object' && !Array.isArray(persistedSettings.rendererDebug) ? persistedSettings.rendererDebug : {};
    const { showSocketHitAreas: _legacySocketHitAreas, ...rendererDebug } = rendererDebugSource;
    const cleanSettings = { ...persistedSettings, rendererDebug };
    setSettings(cleanSettings);
    safeStorageSet('arc_editor_settings', JSON.stringify(cleanSettings));
    if (desktopMode && typeof cleanSettings.appIconTheme === 'string') {
      void emit('arc:desktop-theme-preferences', { appIconTheme: cleanSettings.appIconTheme }).catch(() => {});
    }
  };

  const handleOpenStudioUpdate = useCallback((url) => {
    if (downloadedUpdateReady?.version) {
      setInstallUpdateConfirmOpen(true);
      return;
    }
    if (appUpdate?.native) {
      setUpdateInstallPromptOpen(true);
      return;
    }
    if (!/^https:\/\/github\.com\/relentiousdragon\/arc-studio\/releases\//.test(String(url || ''))) return;
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (desktopMode && typeof invoke === 'function') invoke('open_external_url', { url }).catch(() => {});
    else window.open(url, '_blank', 'noopener,noreferrer');
  }, [appUpdate, desktopMode, downloadedUpdateReady?.version]);

  const openEditorSettings = useCallback(async (initialTab = 'canvas', aboutOnly = false, initialSettingId = '') => {
    setSettingsInitialTab(initialTab);
    setSettingsInitialSettingId(initialSettingId);
    setSettingsAboutOnly(aboutOnly);
    if (!desktopMode) { setIsSettingsOpen(true); return; }
    setIsSettingsOpen(false);
    const workspaceProject = projects.find((project) => project.id === activeProjectId);
    try {
      await showDesktopPrompt({
        kind: 'editor-settings',
        title: aboutOnly ? 'About ARC Studio' : 'Editor Settings',
        initialTab,
        initialSettingId,
        aboutOnly,
        blocking: true,
        alwaysOnTop: false,
        settings,
        theme: hasThemeChoice ? theme : (theme || 'dark'),
        themeChoice: hasThemeChoice ? theme : 'system',
        colorTheme,
        localWorkspace: workspaceMode === 'local',
        externalWorkspace: workspaceMode === 'remote',
        passkeysSupported: workspaceSupportsPasskeys,
        canResetLocalWorkspace: workspaceMode === 'local' && currentUser?.isPrimaryAdmin === true,
        canManageClientAccess: currentUser?.isPrimaryAdmin === true,
        platform: shortcutPlatform,
        appUpdate,
        serverUpdate,
        stableUpdateReady: null,
        downloadedUpdateReady,
        updateInstalling,
        checkingForUpdates: desktopUpdateChecking,
        updateCheckCooldownUntil: desktopUpdateCooldownUntil,
        releaseChannel: currentUpdateChannel,
        networkOnline,
        authToken,
        activeProjectId,
        workspaceOrigin: workspaceMode === 'remote' ? remoteWorkspaceUrl : window.location.origin,
        canManageLogRetention: Boolean(currentUser?.permissions?.includes('*')),
        canManageActivityWebhook: currentUser?.isPrimaryAdmin === true,
        idleDisconnectMinutes: workspaceProject?.idleDisconnectMinutes ?? 15,
        canManageIdleDisconnect: Boolean(currentUser?.permissions?.includes('*') || workspaceProject?.ownerId === currentUser?.id),
        clientContext: { ...(window.__ARC_STUDIO_CONFIG__ || {}), desktop: true }
      });
    } catch (error) {
      console.warn('[ARC] Native settings window is unavailable. Using in app settings.', error);
      setIsSettingsOpen(true);
    }
  }, [activeProjectId, appUpdate, authToken, colorTheme, currentUpdateChannel, currentUser, desktopMode, desktopUpdateChecking, desktopUpdateCooldownUntil, downloadedUpdateReady, hasThemeChoice, networkOnline, projects, remoteWorkspaceUrl, serverUpdate, settings, shortcutPlatform, theme, updateInstalling, workspaceMode, workspaceSupportsPasskeys]);

  const openEditorSettingsFromSearch = useCallback((initialTab, settingId) => {
    setIsCommandPaletteOpen(false);
    void openEditorSettings(initialTab, false, settingId);
  }, [openEditorSettings]);

  const openShortcutHelp = useCallback(async () => {
    if (!desktopMode) { setIsShortcutsOpen(true); return; }
    const rows = getShortcutHelpRows({ settings, desktopMode, localDesktopWorkspace, shortcutPlatform });
    try {
      await showDesktopPrompt({ kind: 'shortcuts-help', title: 'Keyboard Shortcuts', blocking: false, alwaysOnTop: true, rows });
    } catch (error) {
      console.warn('[ARC] Native keyboard help window is unavailable. Using in app help.', error);
      setIsShortcutsOpen(true);
    }
  }, [desktopMode, localDesktopWorkspace, settings, shortcutPlatform]);

  const openAppSettings = useCallback(() => setIsBotSettingsOpen(true), []);

  const handleOpenTeamAccess = useCallback(async () => {
    if (!canManageTeam) return;
    if (!desktopMode) {
      setIsUserMgmtOpen(true);
      return;
    }
    try {
      await showDesktopPrompt({
        kind: 'team-access',
        title: 'Team access',
        blocking: false,
        authToken,
        currentUsername: currentUser?.username || '',
        currentUserId: currentUser?.id || '',
        workspaceName: externalWorkspaceName,
        theme: hasThemeChoice ? theme : (theme || 'dark'),
        clientContext: { ...(window.__ARC_STUDIO_CONFIG__ || {}), desktop: true }
      });
    } catch (error) {
      console.warn('[ARC] Native Team access window is unavailable. Using the in app view.', error);
      setIsUserMgmtOpen(true);
    }
  }, [authToken, canManageTeam, currentUser?.id, currentUser?.username, desktopMode, externalWorkspaceName, hasThemeChoice, theme]);

  useEffect(() => {
    const openSettingsFromMenu = () => { void openEditorSettings(); };
    const openAboutFromMenu = () => { void openEditorSettings('about', true); };
    const openShortcutsFromMenu = () => { void openShortcutHelp(); };
    window.addEventListener('arc:open-editor-settings', openSettingsFromMenu);
    window.addEventListener('arc:open-editor-settings-about', openAboutFromMenu);
    window.addEventListener('arc:open-shortcuts-help', openShortcutsFromMenu);
    return () => {
      window.removeEventListener('arc:open-editor-settings', openSettingsFromMenu);
      window.removeEventListener('arc:open-editor-settings-about', openAboutFromMenu);
      window.removeEventListener('arc:open-shortcuts-help', openShortcutsFromMenu);
    };
  }, [openEditorSettings, openShortcutHelp]);

  const desktopWindowActionsRef = useRef({});
  desktopWindowActionsRef.current = {
    handleAutoLayout, handleCreateProjectFromTemplate, handleExportGraph, handleManualDesktopUpdateCheck,
    handleOpenStudioUpdate, handleResetLocalData, handleSetIdleDisconnectMinutes, handleThemeChange, handleColorThemeChange,
    handleUpdateSettings, handleNameDialogSubmit, traceGraphNode, setBotProfile, setCurrentUser,
    currentUserId: currentUser?.id || '',
    openCommandBrowser: () => setCommandBrowserRequest((request) => request + 1)
  };

  useEffect(() => {
    if (!desktopMode) return undefined;
    let unlisten;
    listenTauriEvent('arc:desktop-theme-preferences', (event) => {
      const change = event.payload || {};
      if (change.appearance === 'dark' || change.appearance === 'light') {
        const followsSystem = change.appearanceChoice === 'system';
        setHasThemeChoice(!followsSystem);
        setTheme(change.appearance);
        if (followsSystem) safeStorageRemove('arc_theme');
        else safeStorageSet('arc_theme', change.appearance);
      }
      if (typeof change.colorTheme === 'string') {
        const nextTheme = normalizeThemePreset(change.colorTheme);
        hasColorThemeChoiceRef.current = true;
        setHasColorThemeChoice(true);
        setColorTheme(nextTheme);
        safeStorageSet('arc_color_theme_choice', 'true');
        safeStorageSet('arc_color_theme', nextTheme);
      }
      if (typeof change.appIconTheme === 'string') {
        const nextIconTheme = ['auto', ...THEME_PRESETS.map((preset) => preset.id)].includes(change.appIconTheme) ? change.appIconTheme : 'auto';
        setSettings((current) => {
          const nextSettings = { ...current, appIconTheme: nextIconTheme };
          safeStorageSet('arc_editor_settings', JSON.stringify(nextSettings));
          return nextSettings;
        });
      }
    }).then((stop) => { unlisten = stop; }).catch(() => {});
    return () => unlisten?.();
  }, [desktopMode]);

  useEffect(() => {
    if (!desktopMode) return undefined;
    let unlisten;
    listenTauriEvent('arc:desktop-window-action', async (event) => {
      const { actionId, action, value = {}, promptLabel } = event.payload || {};
      if (typeof actionId !== 'string' || typeof promptLabel !== 'string' || !promptLabel.startsWith('arc-prompt-')) return;
      if (!isDesktopPromptActive(promptLabel)) return;
      if (['commands-deploy', 'commands-review-options', 'command-open-graph', 'command-open-node', 'plugin-confirm'].includes(action)) return;
      const actions = desktopWindowActionsRef.current;
      let result = null;
      let error = '';
      try {
        switch (action) {
          case 'settings-update': actions.handleUpdateSettings(value.settings); break;
          case 'settings-theme': result = await actions.handleThemeChange(value.choice); break;
          case 'settings-color-theme': result = actions.handleColorThemeChange(value.choice); break;
          case 'settings-auto-layout': result = actions.handleAutoLayout(); break;
          case 'settings-export-graph': result = await actions.handleExportGraph(); break;
          case 'settings-reset-local-data': result = await actions.handleResetLocalData(value.password); break;
          case 'settings-open-studio-update': result = actions.handleOpenStudioUpdate(value.url); break;
          case 'settings-check-for-updates': result = await actions.handleManualDesktopUpdateCheck(); break;
          case 'settings-idle-disconnect': result = await actions.handleSetIdleDisconnectMinutes(value.minutes); break;
          case 'projects-create-from-template': result = await actions.handleCreateProjectFromTemplate({ name: value.name, templateId: value.templateId, nameManuallyEdited: value.nameEdited === true, throwOnError: true }); break;
          case 'app-settings-profile': actions.setBotProfile(value.profile || null); break;
          case 'app-settings-view-commands': actions.openCommandBrowser(); break;
          case 'team-current-user-updated':
            if (value.id !== actions.currentUserId || typeof value.username !== 'string' || value.username.trim().length < 2 || value.username.trim().length > 32) throw new Error('The account update does not match the signed in user.');
            actions.setCurrentUser((current) => current?.id === value.id ? { ...current, username: value.username.trim() } : current);
            result = true;
            break;
          case 'graph-name-submit': result = await actions.handleNameDialogSubmit(null, value); break;
          case 'validation-open-node': result = actions.traceGraphNode(value.graphId, value.nodeId); break;
          default: throw new Error('This settings action is not supported.');
        }
      } catch (reason) {
        error = reason?.message || 'ARC Studio could not complete this settings action.';
      }
      try { await emitTo(promptLabel, 'arc:desktop-window-action-result', { actionId, result, error }); } catch (reason) { console.warn('[ARC] Could not return a native window action result.', reason); }
    }).then((stop) => { unlisten = stop; }).catch((error) => console.warn('[ARC] Could not receive native window actions.', error));
    return () => unlisten?.();
  }, [desktopMode]);

  const handleInstallStudioUpdate = useCallback(async () => {
    const update = updateRef.current;
    if (!update || updateInstalling) return;
    setUpdateInstalling(true);
    setUpdateNotice(null);
    setUpdateInstallPromptOpen(false);
    const updateVersion = update.version;
    let unlistenProgress;
    const publishProgress = (message, progress = null) => arcEvents.emit('toast:notify', {
      id: 'arc-studio-update-progress',
      title: 'Updating ARC Studio',
      message,
      type: 'info',
      loading: progress === null,
      progress,
      persistent: true,
      dismissible: false
    });
    try {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function' || !Number.isInteger(update.rid)) throw new Error('The selected update is no longer available. Check for updates again.');
      unlistenProgress = await listenTauriEvent('arc-studio-update-download-progress', (event) => {
        const payload = event.payload || {};
        const progress = Number.isInteger(payload.percent) ? Math.max(0, Math.min(99, payload.percent)) : null;
        const downloaded = Number(payload.downloadedBytes) || 0;
        const total = Number(payload.totalBytes);
        const formatBytes = (value) => value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(1)} GB` : value >= 1024 ** 2 ? `${(value / 1024 ** 2).toFixed(1)} MB` : `${Math.max(0, Math.round(value / 1024))} KB`;
        const message = progress === null
          ? `Downloading update · ${formatBytes(downloaded)}${Number.isFinite(total) && total > 0 ? ` of ${formatBytes(total)}` : ''}`
          : `Downloading update · ${progress}%`;
        publishProgress(message, progress);
      });
      publishProgress(`Downloading version ${updateVersion}…`);
      await invoke('install_channel_update', { rid: update.rid, channel: desktopReleaseChannel });
      updateRef.current = null;
      setAppUpdate(null);
      setDownloadedUpdateReady({ version: updateVersion });
      await update.close().catch(() => {});
      void notifyDesktopInBackground({
        enabled: settings.desktopNotifications,
        title: 'ARC Studio update ready',
        body: `Version ${updateVersion} is downloaded and ready to install.`
      });
      arcEvents.emit('toast:notify', {
        id: 'arc-studio-update-progress',
        title: 'ARC Studio update ready',
        message: `Version ${updateVersion} is downloaded and verified. Choose Install in the top bar when you’re ready to restart ARC Studio.`,
        type: 'success',
        progress: 100,
        persistent: true,
        dismissible: true
      });
    } catch (error) {
      const message = typeof error === 'string' ? error.trim() : typeof error?.message === 'string' ? error.message.trim() : '';
      arcEvents.emit('toast:notify', { id: 'arc-studio-update-progress', title: 'Update failed', message: message || 'ARC Studio could not download and verify the update.', type: 'error', duration: 10000, dismissible: true });
    } finally {
      unlistenProgress?.();
      setUpdateInstalling(false);
    }
  }, [desktopReleaseChannel, settings.desktopNotifications, updateInstalling]);

  useEffect(() => {
    if (!desktopMode || desktopReleaseChannel !== 'stable' || settings.autoUpdateChecks === false || !networkOnline || updateInstalling || downloadedUpdateReady?.version || !appUpdate?.native || !appUpdate.version) return;
    if (stableAutoDownloadVersionRef.current === appUpdate.version) return;
    stableAutoDownloadVersionRef.current = appUpdate.version;
    void handleInstallStudioUpdate();
  }, [appUpdate?.native, appUpdate?.version, desktopMode, desktopReleaseChannel, downloadedUpdateReady?.version, handleInstallStudioUpdate, networkOnline, settings.autoUpdateChecks, updateInstalling]);

  const handleInstallStagedUpdate = useCallback(async () => {
    if (!downloadedUpdateReady?.version || updateInstalling) return;
    setUpdateInstalling(true);
    setInstallUpdateConfirmOpen(false);
    arcEvents.emit('toast:notify', {
      id: 'arc-studio-update-progress',
      title: 'Installing ARC Studio update',
      message: `Preparing version ${downloadedUpdateReady.version}…`,
      type: 'info',
      loading: true,
      persistent: true,
      dismissible: false
    });
    try {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof invoke !== 'function') throw new Error('The desktop update installer is unavailable. Restart ARC Studio and check for updates again.');
      const installed = await invoke('install_staged_update', { channel: desktopReleaseChannel });
      if (installed !== true) {
        setDownloadedUpdateReady(null);
        arcEvents.emit('toast:notify', { id: 'arc-studio-update-progress', title: 'Update no longer available', message: 'Check for updates again to download the latest version.', type: 'error', duration: 10000, dismissible: true });
      }
    } catch (error) {
      const message = typeof error === 'string' ? error.trim() : typeof error?.message === 'string' ? error.message.trim() : '';
      if (message.startsWith('ARC_UPDATE_LOCATION_PERMISSION_REQUIRED:')) {
        setUpdatePermissionHelpOpen(true);
        arcEvents.emit('toast:notify', { id: 'arc-studio-update-progress', title: 'Update needs folder access', message: 'macOS did not allow ARC Studio to replace the app in its current location.', type: 'error', duration: 10000, dismissible: true });
        return;
      }
      const accessHelp = /permission denied|operation not permitted|access denied/i.test(message)
        ? ' Move ARC Studio.app out of Documents and the source repository, place it in ~/Applications or /Applications, then try again.'
        : '';
      arcEvents.emit('toast:notify', { id: 'arc-studio-update-progress', title: 'Update installation failed', message: `${message || 'ARC Studio could not install the staged update. Check the app location and try again.'}${accessHelp}`, type: 'error', duration: 15000, dismissible: true });
    } finally {
      setUpdateInstalling(false);
    }
  }, [desktopReleaseChannel, downloadedUpdateReady?.version, updateInstalling]);

  useEffect(() => {
    if (!autoInstallStagedUpdateOnLaunchRef.current || !downloadedUpdateReady?.version || updateInstalling) return;
    autoInstallStagedUpdateOnLaunchRef.current = false;
    void handleInstallStagedUpdate();
  }, [downloadedUpdateReady?.version, handleInstallStagedUpdate, updateInstalling]);

  const handleSidebarResize = (sidebarId, width) => {
    const next = { ...sidebarWidths, [sidebarId]: Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, Math.round(width))) };
    setSidebarWidths(next);
    safeStorageSet('arc_sidebar_widths', JSON.stringify(next));
  };

  const handlePluginsChanged = async () => {
    const pluginsResponse = await fetch(apiUrl('/api/plugins/installed'), { headers: { 'x-arc-token': authToken }, cache: 'no-store' });
    if (!pluginsResponse.ok) throw new Error(`Could not refresh installed plugins. Workspace returned HTTP ${pluginsResponse.status}.`);
    const pluginsData = await pluginsResponse.json();
    const installed = Array.isArray(pluginsData.plugins) ? pluginsData.plugins : [];
    const registryResponse = await fetch(apiUrl('/api/nodes/registry'), {
      headers: { 'x-arc-token': authToken },
      cache: 'no-store'
    });
    if (registryResponse.ok) {
      const registry = await registryResponse.json();
      const definitions = getNodeRegistryDefinitions(registry);
      if (definitions) {
        setWorkspaceNodeDefinitions(definitions, registry.categories);
        setFailedWorkspaceNodeTypes(new Set(Array.isArray(registry.failedNodeTypes) ? registry.failedNodeTypes : []));
        setSupportedWorkspaceNodeTypes(new Set(definitions.map((definition) => definition.type)));
        nodeRegistryRevisionRef.current = registry.registryRevision;
        registerPluginNodeDefinitions(installed);
      }
      else {
        setWorkspaceNodeDefinitions(null);
        setFailedWorkspaceNodeTypes(new Set());
        nodeRegistryRevisionRef.current = '';
        registerPluginNodeDefinitions(installed);
      }
    } else if (registryResponse.status === 404) {
      setWorkspaceNodeDefinitions(null);
      setFailedWorkspaceNodeTypes(new Set());
      nodeRegistryRevisionRef.current = '';
      registerPluginNodeDefinitions(installed);
    } else {
      throw new Error(`Could not refresh workspace node schemas after the plugin change. Workspace returned HTTP ${registryResponse.status}.`);
    }
    installedPluginsRef.current = installed;
    registerPluginNodeDefinitions(installed);
    setInstalledPlugins(installed);
    setPluginDefinitionsRevision((revision) => revision + 1);
    const response = await fetch(apiUrl('/api/graphs'), { headers: { 'x-arc-token': authToken } });
    const data = await response.json();
    if (response.ok) {
      const graphs = (Array.isArray(data.graphs) ? data.graphs : []).map(migrateFunctionGraphEntry);
      const graphById = new Map(graphs.map((graph) => [graph.id, graph]));
      setSavedGraphs(graphs);
      setTabs((previous) => previous.map((tab) => {
        if (!tab.pluginId) return tab;
        const updated = graphById.get(tab.id);
        return updated ? { ...updated, isDirty: false } : tab;
      }));
    }
  };

  if (desktopPasskeyBridgeState) {
    return <div className={`app-root ${macOSDesktop ? 'is-macos' : ''}`} data-theme={theme} data-color-theme={customTheme && !safeMode ? 'custom' : colorTheme} data-release-channel={currentUpdateChannel} data-app-icon-theme={settings.appIconTheme || 'auto'} data-ui-scale={uiScale} data-font-scale={fontScale} data-reduce-motion={reduceMotion ? 'true' : undefined} data-safe-mode={safeMode ? 'true' : undefined} data-high-contrast={settings.highContrast && !customTheme && !safeMode ? 'true' : undefined} style={{ '--arc-ui-scale': Number(uiScale) / 100, '--arc-font-scale': Number(fontScale) / 100 }}>
      <Suspense fallback={<main className="boot-screen"><div className="boot-mark"><img src={getThemeIconPath(colorTheme, settings.appIconTheme, currentUpdateChannel, 128, safeMode ? null : customTheme)} alt="ARC" /></div></main>}>
        <DesktopPasskeyBridge appIconPath={getThemeIconPath(colorTheme, settings.appIconTheme, currentUpdateChannel, 128, safeMode ? null : customTheme)} />
      </Suspense>
    </div>;
  }

  if (!isReady) {
    return <main id="arc-screen-boot" data-theme-scope="screen.boot" className="boot-screen" data-theme={theme} data-color-theme={customTheme && !safeMode ? 'custom' : colorTheme} data-release-channel={currentUpdateChannel}><div className="boot-mark"><img src={getThemeIconPath(colorTheme, settings.appIconTheme, currentUpdateChannel, 128, safeMode ? null : customTheme)} alt="ARC" /></div></main>;
  }

  if (workspaceSwitchOpen || needsSetup || needsProjectOnboarding || !authToken || !currentUser) {
    return (
      <div className={`app-root ${macOSDesktop ? 'is-macos' : ''}`} data-theme={theme} data-color-theme={customTheme && !safeMode ? 'custom' : colorTheme} data-release-channel={currentUpdateChannel} data-app-icon-theme={settings.appIconTheme || 'auto'} data-ui-scale={uiScale} data-font-scale={fontScale} data-compact-context={settings.compactContextMenus ? 'true' : undefined} data-reduce-motion={reduceMotion ? 'true' : undefined} data-safe-mode={safeMode ? 'true' : undefined} data-high-contrast={settings.highContrast && !customTheme && !safeMode ? 'true' : undefined} onContextMenu={(event) => { if (desktopMode) event.preventDefault(); }} style={{ '--arc-ui-scale': Number(uiScale) / 100, '--arc-font-scale': Number(fontScale) / 100 }}>
        <Suspense fallback={<LazyFeatureLoading label="Loading ARC Studio…" kind="page" isDesktop={desktopMode} />}><SplashScreen
          studioVersion={studioVersion}
          releaseChannel={currentUpdateChannel}
          needsSetup={needsSetup}
          localAccountUsername={desktopMode && workspaceMode === 'local' ? localAccountUsername : ''}
          needsProjectOnboarding={needsProjectOnboarding}
          projectStarters={projectStarters.map((starter) => ({ ...starter, Icon: PROJECT_STARTER_ICONS[starter.id] || PackageOpen }))}
          theme={theme}
          colorTheme={customTheme && !safeMode ? 'custom' : colorTheme}
          customShaderSource={!safeMode && customTheme?.splash?.profile === 'custom' ? customTheme.splash.source : ''}
          safeMode={safeMode}
          appIconPath={getThemeIconPath(colorTheme, settings.appIconTheme, currentUpdateChannel, 128, safeMode ? null : customTheme)}
          hideThemeToggle={intelMacDevDesktop}
          workspaceMode={workspaceMode}
          startOnRemoteWorkspace={desktopMode && workspaceSwitchOpen}
          remoteWorkspaceUrl={remoteWorkspaceUrl}
          workspaceName={desktopMode ? workspaceMode === 'remote' ? remoteWorkspaceName : 'Local Workspace' : remoteWorkspaceName}
          localSessionAvailable={desktopMode && workspaceSwitchOpen && Boolean(workspaceReturnRef.current?.token)}
          onBackToEditor={handleBackToWorkspaceEditor}
          networkOnline={networkOnline}
          workspaceError={workspaceError}
          workspaceCompatibilityNotice={workspaceCompatibilityNotice}
          onSelectWorkspace={handleSelectWorkspace}
          onConnectWorkspace={handleConnectWorkspace}
          onRetryWorkspace={handleRetryWorkspace}
          onCreateFirstProject={handleCreateFirstProject}
          onLocalSetupRequired={() => {
            setNeedsSetup(true);
            setAuthToken('');
            setCurrentUser(null);
            safeStorageRemove('arc_token');
            if (desktopMode && workspaceMode === 'local') {
              removeLocalDesktopSessionToken();
              localSessionRef.current = null;
            }
          }}
          onToggleTheme={toggleTheme}
          workspaceSupportsPasskeys={workspaceSupportsPasskeys}
          canResetPrimaryAdminWithMasterKey={canResetPrimaryAdminWithMasterKey}
          onAuthComplete={async (...args) => { setWorkspaceSwitchOpen(false); return handleAuthComplete(...args); }} /></Suspense>
        <ThemeCursorTrail colorTheme={colorTheme} customTheme={customTheme} enabled={!safeMode && settings.themeCursorTrail !== false} reducedMotion={reduceMotion} />
        <ToastContainer />
        <TooltipLayer />
        <SelectionContextMenu />
      </div>
    );
  }

  return (
    <div id="arc-screen-editor" data-theme-scope="screen.editor" className={`app-root ${macOSDesktop ? 'is-macos' : ''}`} data-theme={theme} data-color-theme={customTheme && !safeMode ? 'custom' : colorTheme} data-release-channel={currentUpdateChannel} data-app-icon-theme={settings.appIconTheme || 'auto'} data-ui-scale={uiScale} data-font-scale={fontScale} data-compact-context={settings.compactContextMenus ? 'true' : undefined} data-reduce-motion={reduceMotion ? 'true' : undefined} data-safe-mode={safeMode ? 'true' : undefined} data-high-contrast={settings.highContrast && !customTheme && !safeMode ? 'true' : undefined} onContextMenu={(event) => { if (desktopMode) event.preventDefault(); }} style={{ '--arc-ui-scale': Number(uiScale) / 100, '--arc-font-scale': Number(fontScale) / 100 }}>
      <ThemeCursorTrail colorTheme={colorTheme} customTheme={customTheme} enabled={!safeMode && settings.themeCursorTrail !== false} reducedMotion={reduceMotion} />
      {showLandscapePrompt && <div className="mobile-landscape-prompt" role="status">
        <span>ARC Studio works best in landscape. Rotate your phone for more canvas space.</span>
        <button type="button" onClick={async () => {
          try {
            await document.documentElement.requestFullscreen?.();
            orientationFullscreenRef.current = Boolean(document.fullscreenElement);
            await window.screen?.orientation?.lock?.('landscape');
          } catch {}
          setShowLandscapePrompt(window.matchMedia('(orientation: portrait)').matches);
        }}>Try landscape</button>
        <button type="button" aria-label="Dismiss landscape suggestion" onClick={() => setShowLandscapePrompt(false)}><X size={16} /></button>
      </div>}
      <div className="app-client-surface">
      <TopBar
        tabs={tabs}
        studioTabs={studioWorkspaceTabs}
        activeStudioTabId={activeStudioTabId}
        loadingGraphIds={loadingGraphIds}
        isWorkspaceLoading={!workspaceHydrated && Boolean(authToken) && !needsSetup}
        projectCollaborators={projectCollaboration.projectId === activeProjectId ? projectCollaboration.users : []}
        graphTabStatuses={graphTabStatuses}
        saveFeedbackGraphId={saveFeedback?.graphId}
        hideGraphSave={desktopMode || !localDesktopWorkspace || embedStudioOpenForActiveGraph || discordTextStudioOpenForActiveGraph || permissionStudioOpenForActiveGraph || slashCommandStudioOpenForActiveGraph || modalStudioOpenForActiveGraph}
        activeTabId={activeTabId}
        botStatus={botStatus}
        networkOnline={networkOnline}
        botProfile={botProfile}
        hasBotToken={projectHasBotToken}
        currentUser={currentUser}
        localWorkspace={localDesktopWorkspace}
        isLocked={activeClientLocked || Boolean(activeSharedLock?.locked) || !canWriteGraphs}
        isClientLocked={activeClientLocked}
        isSharedLocked={Boolean(activeSharedLock?.locked)}
        sharedLockUsername={activeSharedLock?.username || ''}
        lockLabel={activeCollabStudio?.lockLabel || 'canvas'}
        onToggleLock={canWriteGraphs ? handleToggleLock : undefined}
        onToggleSharedLock={!localDesktopWorkspace && canWriteGraphs && collaborationSocketStatus === 'connected' ? handleToggleSharedLock : undefined}
        onSelectTab={(graphId) => {
          if (studioWorkspaceTab && activeStudioTabId === studioWorkspaceTab.id) {
            studioDraftsRef.current.set(studioWorkspaceTab.id, { embedStudio, modalStudio, discordTextStudio });
          }
          setActiveStudioTabId(null);
          if (graphId !== activeTabId) {
            const targetGraph = tabs.find((tab) => tab.id === graphId);
            const isAlreadyWarm = warmTabIds.includes(graphId);
            if (isLowEndDevice || !isAlreadyWarm) markGraphLoading(graphId);
            if (targetGraph) {
              setActiveNodes(targetGraph.nodes || []);
              setActiveConnections(targetGraph.connections || []);
              activeNodesGraphIdRef.current = graphId;
            }
          }
          setFollowCollaboratorRequest(null);
          activeTabIdRef.current = graphId;
          setActiveTabId(graphId);
          rememberUserGraph(graphId);
        }}
        onSelectStudioTab={selectStudioWorkspaceTab}
        onCloseStudioTab={closeStudioWorkspaceTab}
        onFollowCollaborator={followCollaborator}
        onAddTab={handleAddTab}
        onAddBlankGraph={handleAddBlankGraph}
        onAddFunctionGraph={handleAddFunctionGraph}
        onNewEmbed={createEmbedAsset}
        graphTemplates={graphTemplates}
        desktopMode={desktopMode}
        shortcutPlatform={shortcutPlatform}
        shortcuts={settings.shortcuts}
        workspaceLabel={workspaceLabel}
        activeProjectName={activeProjectName}
        uploadProgress={graphUploadProgress}
        onUseTemplate={(template) => handleAddTab(template)}
        onCloseTab={handleCloseTab}
        onRenameGraph={handleRenameGraph}
        onDuplicateGraph={handleDuplicateGraph}
        onSetDefault={handleSetDefaultGraph}
        defaultGraphId={defaultGraphId}
        onSaveGraph={handleSaveGraph}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={historyAvailability.canUndo}
        canRedo={historyAvailability.canRedo}
        onValidate={handleValidateGraph}
        validationStatus={validationStatus}
        validationErrors={graphValidation.errors.length}
        validationWarnings={graphValidation.warnings.length}
        onOpenSettings={openEditorSettings}
        serverUpdateAvailable={Boolean(serverUpdate)}
        onOpenBotSettings={openAppSettings}
        canManageTeam={canManageTeam}
        onOpenUsers={handleOpenTeamAccess}
        onLogout={handleLogout}
        onSwitchWorkspace={handleSwitchWorkspace}
        appUpdate={appUpdate}
        downloadedUpdateReady={downloadedUpdateReady}
        updateInstalling={updateInstalling}
        checkingForUpdates={desktopUpdateChecking}
        updateCheckCooldownUntil={desktopUpdateCooldownUntil}
        onCheckForUpdates={handleManualDesktopUpdateCheck}
        onOpenStudioUpdate={handleOpenStudioUpdate}
        onStartBot={handleStartBot}
        onStopBot={handleStopBot}
        onEnsureGraphsSaved={ensureWorkspaceGraphsSaved}
      />

      <div className="editor-workspace">
        <aside className="workspace-rail" aria-label="Workspace tools">
          <button data-sidebar="projects" className={`rail-button rail-button-primary ${isProjectsOpen ? 'is-selected' : ''}`} onClick={() => { setProjectError(''); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(false); setIsProjectsOpen((open) => !open); }} title={`${projects.find((project) => project.id === activeProjectId)?.name || 'Projects'} · manage projects`} aria-label="Projects"><span className="rail-projects-icon"><Folder size={18} /><i><Plus size={9} strokeWidth={3} /></i></span></button>
          <div className="rail-divider" />
          <button data-sidebar="library" className={`rail-button ${isLibraryOpen ? 'is-selected' : ''}`} onClick={() => { setIsProjectsOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(false); setIsLibraryOpen((open) => !open); }} data-tooltip={libraryTooltip} aria-label="Graph library"><FolderTree size={17} /></button>
          <button data-sidebar="variables" className={`rail-button ${isVariablesOpen ? 'is-selected' : ''}`} onClick={() => { setIsProjectsOpen(false); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen((open) => !open); }} title="Graph variables" aria-label="Graph variables"><Database size={17} /></button>
          <button data-sidebar="bot" className={`rail-button ${isBotSidebarOpen ? 'is-selected' : ''}`} onClick={() => { setIsProjectsOpen(false); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsVariablesOpen(false); setIsBotSidebarOpen((open) => !open); }} title="App settings and profile" aria-label="App settings and profile"><Bot size={17} /></button>
          <button data-sidebar="plugins" className={`rail-button ${isPluginStoreOpen ? 'is-selected' : ''}`} onClick={() => { setIsProjectsOpen(false); setIsLibraryOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(false); setIsPluginStoreOpen((open) => !open); }} title="Plugin store" aria-label="Plugin store"><PackageOpen size={17} /></button>
          <button className="rail-button" data-tooltip={searchPaletteTooltip} onClick={() => { setIsPaletteOpen(false); setIsCommandPaletteOpen(true); }} aria-label="Search"><Search size={17} /></button>
          <button className="rail-button" onClick={() => openEditorSettings()} title="Editor settings" aria-label="Editor settings"><SlidersHorizontal size={17} /></button>
          {localDesktopWorkspace && <button className="rail-button" onClick={handleAutoLayout} title="Arrange nodes" aria-label="Arrange nodes"><LayoutGrid size={17} /></button>}
          <button className="rail-button" onClick={() => handleExportGraph()} disabled={anyStudioOpenForActiveGraph || !activeGraph?.nodes?.length} title={anyStudioOpenForActiveGraph ? 'Close the open studio before exporting this graph' : !activeGraph ? 'Open a graph to export it' : activeGraph.nodes?.length ? 'Export graph' : 'Add a node before exporting this graph'} aria-label="Export graph"><Braces size={17} /></button>
          <div className="rail-spacer" />
          {desktopMode
            ? <DesktopRailAccountMenu user={currentUser} onOpenSettings={openEditorSettings} onSwitchWorkspace={handleSwitchWorkspace} onLogout={handleLogout} canManageTeam={canManageTeam} onOpenUsers={handleOpenTeamAccess} />
            : <button className="rail-button" onClick={openShortcutHelp} title="Keyboard shortcuts" aria-label="Keyboard shortcuts"><CircleHelp size={17} /></button>}
        </aside>

        <main
          ref={canvasWorkspaceRef}
          className="canvas-workspace"
          style={{
            '--arc-active-sidebar-width': `${
              isLibraryOpen
                ? (sidebarWidths.library || DEFAULT_SIDEBAR_WIDTHS.library)
                : isProjectsOpen
                  ? (sidebarWidths.projects || DEFAULT_SIDEBAR_WIDTHS.projects)
                  : isVariablesOpen
                    ? (sidebarWidths.variables || DEFAULT_SIDEBAR_WIDTHS.variables)
                    : isBotSidebarOpen
                      ? (sidebarWidths.bot || DEFAULT_SIDEBAR_WIDTHS.bot)
                      : isPluginStoreOpen
                        ? (sidebarWidths.plugins || DEFAULT_SIDEBAR_WIDTHS.plugins)
                        : 0
            }px`
          }}
          aria-label="Graph editor"
        >
          <Suspense fallback={<LazyFeatureLoading label="Opening editor…" kind="editor" isDesktop={desktopMode} />}>
          {embedStudioOpenForActiveGraph && <StudioErrorGuard
            name="Embed Studio"
            onRecover={() => { setEmbedStudio(null); if (embedStudio.standaloneTab) clearStudioWorkspaceTab(embedStudio.collabId); }}
          ><EmbedStudioView
            key={embedStudio.collabId || `${embedStudio.graphId}:${embedStudio.nodeId || embedStudio.id || embedStudio.kind || 'new'}`}
            desktopMode={desktopMode}
            debugMode={settings.debugMode === true}
            readOnly={!canWriteGraphs || isClientEditorLockActive(clientEditorLocks, embedStudio.projectId, embedStudio.graphId, embedStudio.collabId) || isStudioLockActive(studioLocks, embedStudio.projectId, embedStudio.graphId, embedStudio.collabId)}
            name={embedStudio.name}
            content={embedStudio.content || ''}
            blocks={embedStudio.blocks}
            wiredFields={embedStudio.wiredFields || {}}
            hasParentNode={Boolean(embedStudio.nodeId)}
            components={embedStudio.components || []}
            componentsV2Layout={embedStudio.componentsV2Layout || []}
            componentsV2Enabled={Boolean(embedStudio.componentsV2Enabled)}
            canEnableComponentsV2={Boolean(embedStudio.canEnableComponentsV2)}
            componentsV2DisabledReason={embedStudio.componentsV2DisabledReason || ''}
            isComponentsBuilderNode={Boolean(embedStudio.isComponentsBuilderNode)}
            componentsOnly={embedStudio.mode === 'components-node'}
            assetNameEditable={['asset', 'new'].includes(embedStudio.mode)}
            isAssetMode={['asset', 'new'].includes(embedStudio.mode)}
            standaloneTab={Boolean(embedStudio.standaloneTab)}
            initialTab={embedStudio.kind === 'components-v2' ? 'components' : embedStudio.route?.tab}
            initialViewState={studioViewStatesRef.current.get(embedStudio.collabId)}
            pendingImportFile={embedStudio.pendingImportFile}
            onPendingImportFileHandled={() => setEmbedStudio((current) => current?.pendingImportFile ? { ...current, pendingImportFile: null } : current)}
            onImportResolved={handleDroppedAssetResolved}
            onOpenImportedAsset={routeStudioImportToNewTab}
            onViewStateChange={(viewState) => studioViewStatesRef.current.set(embedStudio.collabId, viewState)}
            isEmbedWired={Boolean(embedStudio.isEmbedWired)}
            isComponentsWired={Boolean(embedStudio.isComponentsWired)}
            isContentWired={Boolean(embedStudio.isContentWired)}
            contentSourceLabel={embedStudio.contentSourceLabel}
            embedSourceLabel={embedStudio.embedSourceLabel}
            componentsSourceLabel={embedStudio.componentsSourceLabel}
            appEmojis={appEmojis}
            graphVariables={embedStudio.standaloneTab ? projectVariables : availableVariables}
            templateValuePaths={embedTemplateValuePaths}
            templatePreviewValues={getTemplatePreviewInputs({ nodes: activeNodes, connections: activeConnections }, activeNodes.find((item) => item.id === embedStudio.nodeId), embedStudio.standaloneTab ? projectVariables : availableVariables)}
            templateSuggestions={embedTemplateSuggestions}
            templateFunctions={functionGraphs}
            connectedTemplateArguments={connectedTemplateArguments}
            botProfile={botProfile}
            botStatus={botStatus}
            theme={theme}
            collaborators={studioCollaborators}
            onNameChange={(name) => updateEmbedStudioDraft({ name })}
            onIssuesChange={handleEmbedStudioIssuesChange}
            onBlocksChange={(blocksOrUpdater) => updateEmbedStudioDraft(typeof blocksOrUpdater === 'function' ? (current) => ({ blocks: blocksOrUpdater(current.blocks || []) }) : { blocks: blocksOrUpdater })}
            attachments={embedStudio.attachments || []}
            mediaAssets={mediaAssets}
            onUploadMedia={uploadProjectMedia}
            onLoadMediaContent={loadProjectMediaContent}
            onAttachmentsChange={(attachments) => updateEmbedStudioDraft({ attachments })}
            onOpenTextStudio={(label, value, maxLength, applyValue, parentBlockContext) => openDiscordTextStudio(null, null, label, value, maxLength, applyValue, embedStudio.collabId, parentBlockContext)}
            onActiveTabChange={(tab) => setEmbedStudio((current) => current ? { ...current, route: { ...current.route, tab } } : current)}
            onContentChange={(content) => updateEmbedStudioDraft({ content })}
            onComponentsChange={(componentsOrUpdater) => updateEmbedStudioDraft(typeof componentsOrUpdater === 'function' ? (current) => ({ components: componentsOrUpdater(current.components || []) }) : { components: componentsOrUpdater })}
            onComponentsV2LayoutChange={(layoutOrUpdater) => updateEmbedStudioDraft(typeof layoutOrUpdater === 'function' ? (current) => ({ componentsV2Layout: layoutOrUpdater(current.componentsV2Layout || []) }) : { componentsV2Layout: layoutOrUpdater })}
            onEnableComponentsV2={() => updateEmbedStudioDraft({ componentsV2Enabled: true })}
            onSetComponentsV2Enabled={(enabled) => updateEmbedStudioDraft({ componentsV2Enabled: Boolean(enabled) })}
            onSave={handleSaveEmbedStudio}
            onSaveAs={handleSaveEmbedAsAsset}
            onSaveComponentsV2As={handleSaveComponentsV2AsAsset}
            requestConfirmation={requestConfirmation}
            onClose={() => finishStudioClose('embed', () => { setEmbedStudio(null); if (embedStudio.standaloneTab) clearStudioWorkspaceTab(embedStudio.collabId); })}
            saveLabel={['node', 'components-node'].includes(embedStudio.mode) ? 'Apply to node' : embedStudio.kind === 'components-v2' ? 'Save Components' : 'Save embed'}
            saveAsLabel="Save to library"
            showSaveAs={embedStudio.mode !== 'asset'}
            showSave={embedStudio.mode !== 'new'}
            saveDisabled={!embedStudio.isDirty}
          /></StudioErrorGuard>}

          {discordTextStudioOpenForActiveGraph && <StudioErrorGuard name="Text Studio" onRecover={() => { setDiscordTextStudio(null); if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId); }}><TextStudioView
            key={discordTextStudio.collabId}
            label={discordTextStudio.label}
            contentType={discordTextStudio.contentType || ''}
            language={discordTextStudio.language || ''}
            value={discordTextStudio.value}
            readOnly={Boolean(discordTextStudio.readOnly) || !canWriteGraphs || isClientEditorLockActive(clientEditorLocks, discordTextStudio.projectId, discordTextStudio.graphId, discordTextStudio.collabId) || isStudioLockActive(studioLocks, discordTextStudio.projectId, discordTextStudio.graphId, discordTextStudio.collabId)}
            plainText={Boolean(discordTextStudio.plainText)}
            standaloneTab={Boolean(discordTextStudio.standaloneTab)}
            initialViewState={studioViewStatesRef.current.get(discordTextStudio.collabId)}
            onViewStateChange={(viewState) => studioViewStatesRef.current.set(discordTextStudio.collabId, viewState)}
            sharedDraft={discordTextStudio.sharedDraft}
            maxLength={discordTextStudio.maxLength}
            appEmojis={appEmojis}
            graphVariables={discordTextStudio.templateVariables || availableVariables}
            templatePreviewValues={discordTextStudio.templatePreviewValues || getTemplatePreviewInputs({ nodes: activeNodes, connections: activeConnections }, activeNodes.find((item) => item.id === (discordTextStudio.nodeId || embedStudio?.nodeId)), discordTextStudio.templateVariables || availableVariables)}
            templateValuePaths={discordTextStudio.templateValuePaths || []}
            templateSuggestions={discordTextStudio.templateSuggestions || []}
            templateFunctions={functionGraphs}
            connectedTemplateArguments={connectedTemplateArguments}
            desktopMode={desktopMode}
            requestConfirmation={requestConfirmation}
            collaborators={studioCollaborators}
            remoteCursors={textStudioCursors}
            onDraftChange={(draft, caret) => {
              const collabId = discordTextStudio.collabId;
              if (!canWriteGraphs || isClientEditorLockActive(clientEditorLocks, discordTextStudio.projectId, discordTextStudio.graphId, collabId)
                || isStudioLockActive(studioLocks, discordTextStudio.projectId, discordTextStudio.graphId, collabId)) return;
              const previous = textCollaborationRef.current.get(collabId) || { baseText: String(discordTextStudio.value || ''), localText: '', caret: 0 };
              textCollaborationRef.current.set(collabId, { ...previous, localText: String(draft), caret: Number(caret) || 0 });
              setDiscordTextStudio((current) => current?.collabId === collabId ? { ...current, localDraft: String(draft) } : current);
              sendCollaborationAction({ kind: 'studio-draft', studioId: collabId, studioType: 'text', draft: { text: draft, caret } });
            }}
            onCursorChange={(caret) => sendCollaborationAction({ kind: 'studio-cursor', studioId: discordTextStudio.collabId, caret })}
            onApply={applyDiscordTextStudio}
            loading={Boolean(discordTextStudio.loading)}
            loadError={discordTextStudio.loadError || ''}
            onClose={() => {
              if (mediaTextLoadRef.current?.collabId === discordTextStudio.collabId) {
                mediaTextLoadRef.current.controller.abort();
                mediaTextLoadRef.current = null;
              }
              finishStudioClose('text', () => { setDiscordTextStudio(null); if (discordTextStudio.standaloneTab) clearStudioWorkspaceTab(discordTextStudio.collabId); });
            }}
          /></StudioErrorGuard>}

          {permissionStudioOpenForActiveGraph && <StudioErrorGuard name="Permission Studio" onRecover={() => setPermissionStudio(null)}><PermissionStudioView
            key={`${permissionStudio.graphId}:${permissionStudio.nodeId}`}
            mode={permissionStudio.mode}
            nodeName={permissionStudio.nodeName}
            data={permissionStudio.data}
            connectedTargetIds={permissionStudio.connectedTargetIds}
            permissionsConnected={permissionStudio.permissionsConnected}
            variables={availableVariables}
            desktopMode={desktopMode}
            requestConfirmation={requestConfirmation}
            onApply={applyPermissionStudio}
            onClose={() => finishStudioClose('permission', () => setPermissionStudio(null))}
          /></StudioErrorGuard>}

          {slashCommandStudioOpenForActiveGraph && <StudioErrorGuard name="Command Studio" onRecover={() => setSlashCommandStudio(null)}><SlashCommandStudioView
            key={slashCommandStudio.collabId}
            commandName={slashCommandStudio.commandName}
            options={slashCommandStudio.options}
            readOnly={!canWriteGraphs || isClientEditorLockActive(clientEditorLocks, slashCommandStudio.projectId, slashCommandStudio.graphId, slashCommandStudio.collabId) || isStudioLockActive(studioLocks, slashCommandStudio.projectId, slashCommandStudio.graphId, slashCommandStudio.collabId)}
            collaborators={studioCollaborators}
            canUndo={historyAvailability.canUndo}
            canRedo={historyAvailability.canRedo}
            desktopMode={desktopMode}
            requestConfirmation={requestConfirmation}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onDraftChange={updateSlashCommandStudioDraft}
            onApply={applySlashCommandStudio}
            onClose={() => finishStudioClose('arguments', () => setSlashCommandStudio(null))}
          /></StudioErrorGuard>}

          {modalStudioOpenForActiveGraph && <StudioErrorGuard name="Popup Studio" onRecover={() => { setModalStudio(null); if (modalStudio.standaloneTab) clearStudioWorkspaceTab(modalStudio.collabId); }}><PopupModalStudioView
            key={modalStudio.collabId || `${modalStudio.projectId}:${modalStudio.graphId}:${modalStudio.nodeId || modalStudio.id || 'new'}`}
            mode={modalStudio.mode || 'node'}
            readOnly={!canWriteGraphs || isClientEditorLockActive(clientEditorLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId) || isStudioLockActive(studioLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId)}
            standaloneTab={Boolean(modalStudio.standaloneTab)}
            initialViewState={studioViewStatesRef.current.get(modalStudio.collabId)}
            pendingImportFile={modalStudio.pendingImportFile}
            onPendingImportFileHandled={() => setModalStudio((current) => current?.pendingImportFile ? { ...current, pendingImportFile: null } : current)}
            onImportResolved={handleDroppedAssetResolved}
            onOpenImportedAsset={routeStudioImportToNewTab}
            onViewStateChange={(viewState) => studioViewStatesRef.current.set(modalStudio.collabId, viewState)}
            assetName={modalStudio.name || ''}
            onNameChange={(name) => { if (isClientEditorLockActive(clientEditorLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId) || isStudioLockActive(studioLocks, modalStudio.projectId, modalStudio.graphId, modalStudio.collabId)) return; setModalStudio((current) => { if (!current) return current; const next = { ...current, name, isDirty: true }; const draft = { name, modal: next.modal || {} }; if (current.collabId) sendCollaborationAction({ kind: 'studio-draft', studioId: current.collabId, studioType: 'popup-modal', draft }); return next; }); if (modalStudio.standaloneTab) { const label = name || 'Untitled modal'; setStudioWorkspaceTab((tab) => tab?.id === modalStudio.collabId ? { ...tab, label } : tab); setStudioWorkspaceTabs((tabs) => tabs.map((tab) => tab.id === modalStudio.collabId ? { ...tab, label } : tab)); } }}
            onSaveAsset={persistModalAsset}
            graphName={activeGraph?.name || 'Untitled graph'}
            nodeName={modalStudio.nodeName}
            theme={theme}
            desktopMode={desktopMode}
            requestConfirmation={requestConfirmation}
            modal={modalStudio.modal}
            mediaAssets={mediaAssets}
            onLoadMediaContent={loadProjectMediaContent}
            onUploadMedia={uploadProjectMedia}
            graphVariables={modalStudio.standaloneTab ? projectVariables : availableVariables}
            templateValuePaths={getTemplateValuePaths(activeGraph, activeGraph?.nodes?.find((node) => node.id === modalStudio.nodeId), modalStudio.standaloneTab ? projectVariables : availableVariables, mediaAssets, callableGraphs)}
            onDraftChange={updateModalStudioDraft}
            onApply={modalStudio.mode === 'asset' || modalStudio.mode === 'new' ? () => persistModalAsset(modalStudio.name, modalStudio.modal) : applyModalStudio}
            onClose={() => finishStudioClose('popup-modal', () => { setModalStudio(null); if (modalStudio.standaloneTab) clearStudioWorkspaceTab(modalStudio.collabId); })}
          /></StudioErrorGuard>}
          </Suspense>

          <div className="canvas-viewport-host" style={anyStudioOpenForActiveGraph ? { display: 'none' } : { width: '100%', height: '100%', position: 'absolute', inset: 0 }}>
          <div className="canvas-connection-guard" inert={remoteWorkspaceBlocked || anyStudioOpenForActiveGraph ? '' : undefined}>
            {warmTabIds.map((tabId) => {
              const isTabActive = tabId === activeTabId;
              const tabGraph = tabs.find((t) => t.id === tabId);
              if (!tabGraph && !isTabActive) return null;
              const hasMatchingActiveNodes = isTabActive && activeNodesGraphIdRef.current === tabId;
              const tabNodes = hasMatchingActiveNodes ? activeNodes : (tabGraph?.nodes || []);
              const tabConnections = hasMatchingActiveNodes ? activeConnections : (tabGraph?.connections || []);
              const tabName = isTabActive ? (activeGraph?.name || 'Untitled graph') : (tabGraph?.name || 'Untitled graph');
              const tabCanvasClientLocked = isClientEditorLockActive(clientEditorLocks, activeProjectId, tabId, 'canvas');
              const tabCanvasSharedLocked = Boolean(studioLocks[studioLockKey(activeProjectId, tabId, 'canvas')]?.locked);
              const tabCanvasLocked = tabCanvasClientLocked || tabCanvasSharedLocked;

              return (
                <NodeCanvas
                  key={`${activeProjectId}:${tabId}`}
                  viewportGraphKey={`arc_viewport:${activeProjectId}:${tabId}`}
                  graphId={tabId}
                  projectId={activeProjectId}
                  projectName={activeProjectName}
                  isActive={isTabActive}
                  isStudioOpen={isTabActive && anyStudioOpenForActiveGraph}
                  focusRequest={isTabActive ? nodeFocusRequest : null}
                  followRequest={isTabActive ? followCollaboratorRequest : null}
                  onFollowComplete={isTabActive ? completeFollowCollaborator : () => {}}
                  nodes={tabNodes}
                  connections={tabConnections}
                  authToken={authToken}
                  graphName={tabName}
                  onSelectedNodeChange={isTabActive ? handleCanvasNodeSelect : () => {}}
                  onSelectedNodeCountChange={isTabActive ? setSelectedCanvasNodeCount : () => {}}
                  activePulseNodeIds={isTabActive && activePulseGraphId === tabId ? activePulseNodeIds : []}
                  debugStep={isTabActive ? activeDebugStep : null}
                  simulationOverlay={isTabActive && activeSimulationOverlay?.tabId === tabId ? activeSimulationOverlay : null}
                  onClearSimulationOverlay={isTabActive ? () => setActiveSimulationOverlay(null) : () => {}}
                  onDebugAction={isTabActive ? (action) => { if (action === 'continue') { setActiveDebugStep(null); setActivePulseNodeIds([]); } arcEvents.emit('simulation:debug-action-request', action); } : () => {}}
                  graphVariables={availableVariables}
                  validationWarningItems={isTabActive ? graphValidation.issueItems.filter((item) => item.kind === 'warning' && item.nodeId) : []}
                  ignoredWarningItems={isTabActive ? graphValidation.ignoredIssueItems : []}
                  onSetGraphWarningIgnored={isTabActive ? setGraphWarningIgnored : () => {}}
                  eventTemplatePaths={eventTemplatePaths}
                  functionGraphs={functionGraphs}
                  callableGraphs={callableGraphs}
                  appEmojis={appEmojis}
                  mediaAssets={mediaAssets}
                  onUploadMedia={uploadProjectMedia}
                  onLoadMediaContent={loadProjectMediaContent}
                  nodeDefinitions={availableNodeDefinitions}
                  nodeDefinitionsReady={supportedWorkspaceNodeTypes !== null || failedWorkspaceNodeTypes.size > 0}
                  settings={settings}
                  isLocked={tabCanvasLocked || !canWriteGraphs || tabGraph?.enabled === false}
                  canvasLocked={tabCanvasLocked}
                  canWriteGraphs={canWriteGraphs}
                  desktopMode={desktopMode}
                  shortcutPlatform={shortcutPlatform}
                  onNodesChange={isTabActive ? handleNodesChange : () => {}}
                  tagGroups={isTabActive ? (activeGraph?.tagGroups || []) : (tabGraph?.tagGroups || [])}
                  notes={isTabActive ? (activeGraph?.notes || []) : (tabGraph?.notes || [])}
                  arrows={isTabActive ? (activeGraph?.arrows || []) : (tabGraph?.arrows || [])}
                  transientArrows={isTabActive ? transientCanvasArrows.filter((arrow) => arrow.projectId === activeProjectId && arrow.graphId === tabId) : []}
                  currentUser={currentUser}
                  projectOwnerId={projects.find((project) => project.id === activeProjectId)?.ownerId || ''}
                  onNotesChange={isTabActive ? handleGraphNotesChange : () => {}}
                  onArrowsChange={isTabActive ? handleGraphArrowsChange : () => {}}
                  onCanvasArrowAction={isTabActive ? sendCanvasArrowAction : () => {}}
                  noteEditLocks={isTabActive && noteEditLockState.roomKey === `${activeProjectId}:${tabId}` ? noteEditLockState.locks : {}}
                  collaborationOnline={Boolean(authToken)}
                  collaborationReady={isTabActive && collaborationSocketStatus === 'connected' && liveGraphReadyRef.current.has(`${activeProjectId}:${tabId}`)}
                  collaborationMotionSupported={transientCanvasMotionSupported}
                  collaborationClientId={collaborationClientIdRef.current}
                  onRequestNoteEditLock={isTabActive ? requestNoteEditLock : () => {}}
                  onReleaseNoteEditLock={isTabActive ? releaseNoteEditLock : () => {}}
                  nodeMoveLocks={isTabActive && nodeMoveLockState.roomKey === `${activeProjectId}:${tabId}` ? nodeMoveLockState.locks : {}}
                  onRequestNodeMoveLock={isTabActive ? requestNodeMoveLock : () => Promise.resolve(false)}
                  onReleaseNodeMoveLock={isTabActive ? releaseNodeMoveLock : () => {}}
                  onTagGroupsChange={isTabActive ? handleTagGroupsChange : () => {}}
                  onRequestCreateTagGroup={isTabActive ? ((nodeIds, noteIds) => openTagGroupDialog(nodeIds, null, noteIds)) : () => {}}
                  onRequestEditTagGroup={isTabActive ? ((group) => openTagGroupDialog(null, group)) : () => {}}
                  onRenameNode={isTabActive ? openNodeRename : () => {}}
                  onConnectionsChange={isTabActive ? handleConnectionsChange : () => {}}
                  onOpenPalette={isTabActive ? openPaletteAt : () => {}}
                  onViewportCenterChange={isTabActive ? ((position) => { viewportCenterRef.current = position; }) : () => {}}
                  onOpenLibrary={() => { setIsProjectsOpen(false); setIsPluginStoreOpen(false); setIsLibraryOpen(true); }}
                  onOpenVariables={() => { setRequestedVariableView('variables'); setIsProjectsOpen(false); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(true); }}
                  onHistoryGroupStart={isTabActive ? handleHistoryGroupStart : () => {}}
                  onHistoryGroupEnd={isTabActive ? handleHistoryGroupEnd : () => {}}
                  onNodeDrop={isTabActive ? handleDropNode : () => {}}
                  onSaveNodePrefab={isTabActive ? handleRequestSaveNodePrefab : () => {}}
                  onOpenEmbedStudio={isTabActive ? openEmbedStudioForNode : () => {}}
                  onOpenTextStudio={isTabActive ? openDiscordTextStudio : () => {}}
                  onOpenPermissionStudio={isTabActive ? openPermissionStudio : () => {}}
                  onOpenSlashCommandStudio={isTabActive ? openSlashCommandStudio : () => {}}
                  onOpenModalStudio={isTabActive ? openModalStudioForNode : () => {}}
                  onOpenFunctionGraph={handleOpenGraph}
                  remoteActions={isTabActive ? remoteCollaborationActions : []}
                  onCollaborationAction={isTabActive ? sendCollaborationAction : () => {}}
                  onNodeMoveCommit={isTabActive ? commitNodePositions : () => {}}
                  graphChatEnabled={isTabActive && !localDesktopWorkspace && Boolean(activeGraph) && !activeGraphIsLocalRecovery}
                  graphChatBubbles={isTabActive ? graphChatBubbles : []}
                  graphChatHistory={isTabActive ? graphChatHistory : []}
                  onSendGraphChat={isTabActive ? sendGraphChatMessage : () => {}}
                  onMoveGraphChatBubble={isTabActive ? moveGraphChatBubble : () => {}}
                />
              );
            })}
            {(!desktopMode || !localDesktopWorkspace) && collaborationSocketStatus !== 'connected' && <div className="canvas-connection-dim-overlay" aria-hidden="true" />}
            {(loadingGraphIds.includes(activeTabId) || (!workspaceHydrated && Boolean(authToken) && !needsSetup)) && (
              <div className="canvas-graph-loading-overlay" role="status" aria-live="polite">
                <span className="canvas-graph-loading-text">Loading {activeGraph?.name || 'graph'}...</span>
              </div>
            )}
            {!loadingGraphIds.includes(activeTabId) && workspaceHydrated && !activeTabId && !needsSetup && (
              <div className="canvas-empty-workspace">
                <div className="canvas-empty-hint">
                  <span className="empty-hint-glyph"><Plus size={17} /></span>
                  <span>No graph open</span>
                  <button onClick={() => handleAddTab()}>New graph <span className="context-shortcut" aria-label={shortcutPlatform === 'mac' ? 'Command plus T' : 'Ctrl plus T'}><kbd>{shortcutPlatform === 'mac' ? '⌘' : 'Ctrl'}</kbd><kbd>T</kbd></span></button>
                </div>
              </div>
            )}
          </div>
          <div className={`canvas-context-label ${!activeGraph ? 'is-no-graph' : graphValidation.errors.length ? 'has-validation-errors' : graphValidation.warnings.length ? 'has-validation-warnings' : 'is-validation-ready'}`}>
            {settings.showWorkspaceLatencyInStatusBar !== false && externalCollaborativeWorkspace && collaborationSocketStatus === 'connected' && Number.isFinite(collaborationLatencyMs) && <span className={`collaboration-connection is-latency latency-${collaborationLatencyMs < 100 ? 'good' : collaborationLatencyMs < 250 ? 'moderate' : collaborationLatencyMs < 500 ? 'high' : 'poor'}`} role="status" aria-label={`Workspace round trip ${collaborationLatencyMs} ms`} title="Round trip to workspace">{collaborationLatencyMs} ms</span>}
            <span className="canvas-context-summary">{activeGraph ? <>
              {activeNodes.length} nodes <span className="context-separator">·</span> {activeConnections.length} connections
              {activeGraph.enabled === false && <><span className="context-separator">·</span><span className="canvas-disabled-status" role="status">Disabled</span></>}
              {(graphValidation.errors.length || graphValidation.warnings.length) > 0 && <><span className="context-separator">·</span><button type="button" className="canvas-context-validation" onClick={handleValidateGraph} aria-label={`Open graph review with ${graphValidation.errors.length ? `${graphValidation.errors.length} issues` : `${graphValidation.warnings.length} warnings`}`}>{graphValidation.errors.length ? `${graphValidation.errors.length} issues` : 'Review'}</button></>}
            </> : 'Open a graph to run checks.'}</span>
            {(!desktopMode || !localDesktopWorkspace) && collaborationSocketStatus !== 'connected' && <span className={`collaboration-connection is-reconnecting ${collaborationSocketStatus === 'blocked' ? 'is-blocked' : ''}`} role="status" aria-live="polite">{collaborationSocketStatus === 'incompatible' ? `Update ARC Studio to ${minimumRequiredClientVersion} or newer to connect.` : collaborationSocketStatus === 'blocked' ? 'This client is not allowed by the workspace owner.' : 'Connecting…'}</span>}
            {activeGraph && (!desktopMode || !localDesktopWorkspace) && collaborationSocketStatus === 'connected' && collaborationConnectionFlaky && <span className="collaboration-connection is-flaky" role="status" aria-live="polite">Flaky connection</span>}
            {activeGraph && collaborators.length > 0 && <span className="canvas-collaborators" title={collaborators.slice(0, 8).map((person) => person.username).concat(collaborators.length > 8 ? [`…and ${collaborators.length - 8} more`] : []).join('\n')}><span className="context-separator">·</span> {collaborators.slice(0, 2).map((person) => person.username).join(', ')}{collaborators.length > 2 ? ` …and ${collaborators.length - 2} more` : ''}</span>}
            {(isAutoSavingActiveGraph || savingGraphIds.includes(activeTabId)) && <span className="canvas-saving-status" role="status" aria-live="polite">Saving…</span>}
          </div>
          {isLocked && <div className={`canvas-lock-state${activeCanvasSharedLocked ? ' is-shared' : ''}`}>
            {activeCanvasSharedLocked ? <Users size={13} /> : <LockKeyhole size={13} />}
            {activeCanvasSharedLocked ? `Locked for everyone${studioLocks[studioLockKey(activeProjectId, activeTabId, 'canvas')]?.username ? ` by ${studioLocks[studioLockKey(activeProjectId, activeTabId, 'canvas')].username}` : ''}` : 'Locked for me'}
          </div>}
          </div>
          {isLibraryOpen && <Suspense fallback={<LazyFeatureLoading label="Opening Library…" kind="sidebar" isDesktop={desktopMode} width={sidebarWidths.library} />}><GraphLibraryPanel definitions={availableNodeDefinitions} newNodesUserKey={newNodesUserKey} graphActivity={projectCollaboration.projectId === activeProjectId ? projectCollaboration.graphActivity || [] : []} sidebarWidth={sidebarWidths.library} onSidebarResize={(width) => handleSidebarResize('library', width)} activeSection={librarySection} onActiveSectionChange={setLibrarySection} usageScope={activeProjectId} desktopMode={desktopMode} dockOpen={isControlDockOpen} showFrequentlyUsed={settings.showFrequentlyUsedLibraryItems !== false} shortcuts={settings.shortcuts} shortcutPlatform={shortcutPlatform} canImportGraph={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'))} canEditGraphs={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'))} unsavedGraphIds={tabs.filter((tab) => tab.isDirty || !savedGraphs.some((saved) => saved.id === tab.id)).map((tab) => tab.id)} onSetGraphEnabled={setGraphEnabled} onImportGraph={handleImportGraph} graphs={savedGraphs} graphValidationReports={graphValidationReportsMap} templates={graphTemplates} snapshots={graphSnapshots} nodePrefabs={nodePrefabs} embedAssets={embedAssets} mediaAssets={mediaAssets} regressionTests={regressionTests} graphVariables={availableVariables} defaultGraphId={defaultGraphId} activeGraph={activeGraph} openGraphIds={tabs.map((tab) => tab.id)} activeTabId={activeTabId} onClose={() => setIsLibraryOpen(false)} onOpenGraph={handleOpenGraph} onOpenGraphReview={handleOpenGraphReview} onUseTemplate={(template) => handleAddTab(template)} onCreateGraph={handleAddBlankGraph} onCreateFunction={handleAddFunctionGraph} onDeleteGraph={handleDeleteSavedGraph} onDeleteGraphs={handleDeleteSavedGraphs} onDuplicateGraph={handleDuplicateGraph} onRenameGraph={handleRenameGraph} onSaveGraph={handleSaveGraph} onSaveTemplate={handleSaveGraphTemplate} onDeleteTemplate={handleDeleteGraphTemplate} onSetDefault={handleSetDefaultGraph} onExportGraph={handleExportGraph} onExportBot={handleExportBot} exportInProgress={exportInProgress} onAddNode={handlePlaceNode} onAddPrefab={(prefab) => handleDropNode({ type: 'prefab', prefabId: prefab.id })} onDeletePrefab={handleDeleteNodePrefab} onCreateEmbed={createEmbedAsset} onCreateComponentsV2={createComponentsV2Asset} onCreateModal={createModalAsset} onOpenEmbed={openEmbedAsset} onOpenModal={openModalAsset} onDeleteEmbed={handleDeleteEmbedAsset} onManageVariables={(variable) => { const scope = variable?.scope === 'graph' ? 'graph' : 'project'; setRequestedVariableView('variables'); setRequestedVariableFocus(variable ? { id: variable.id, scope, requestId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}` } : null); setVariableScope(scope); setIsProjectsOpen(false); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(true); }} onManageMedia={() => { setRequestedVariableView('media'); setIsProjectsOpen(false); setIsLibraryOpen(false); setIsPluginStoreOpen(false); setIsBotSidebarOpen(false); setIsVariablesOpen(true); }} onCreateSnapshot={async (graph, name) => {
            await ensureWorkspaceGraphsSaved();
            const response = await fetch(apiUrl(`/api/graphs/${encodeURIComponent(graph.id)}/snapshots`), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken }, body: JSON.stringify({ graph, name }) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not create graph snapshot.');
            setGraphSnapshots(data.snapshots || []);
            arcEvents.emit('toast:notify', { title: 'Snapshot saved', message: data.snapshot.name, type: 'success' });
          }} onDeleteSnapshot={async (snapshot) => {
            const response = await fetch(apiUrl(`/api/graphs/snapshots/${encodeURIComponent(snapshot.id)}`), { method: 'DELETE', headers: { 'x-arc-token': authToken } });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not delete snapshot.');
            setGraphSnapshots(data.snapshots || []);
          }} onRestoreSnapshot={(snapshot) => {
            const restored = { ...structuredClone(snapshot.graph), id: activeGraph.id, name: activeGraph.name, isDirty: true };
            recordHistory(activeGraph.id);
            setActiveNodes(restored.nodes || []);
            setActiveConnections(restored.connections || []);
            setTabs((previous) => previous.map((tab) => tab.id === activeGraph.id ? restored : tab));
            arcEvents.emit('toast:notify', { title: 'Snapshot restored', message: `${snapshot.name} · save to keep these changes`, type: 'success' });
          }} /></Suspense>}
          {isProjectsOpen && <aside className="project-sidebar" aria-label="Projects" style={{ '--arc-sidebar-width': `${sidebarWidths.projects}px` }}>
            <SidebarResizeHandle width={sidebarWidths.projects} defaultWidth={DEFAULT_SIDEBAR_WIDTHS.projects} onResize={(width) => handleSidebarResize('projects', width)} />
            <header className="graph-library-header">
              <span><Folder size={14} />Projects <small>{projects.length}</small></span>
              <button className="icon-button compact" type="button" aria-label="Close projects" onClick={() => { if (!projectBusy) setIsProjectsOpen(false); }} disabled={projectBusy}><X size={14} /></button>
            </header>
            {!localDesktopWorkspace && collaborationSocketStatus !== 'connected' && <div className={`project-sidebar-connection${['blocked', 'incompatible'].includes(collaborationSocketStatus) ? ' is-blocked' : ''}`} role="status" aria-live="polite">
              {!['blocked', 'incompatible'].includes(collaborationSocketStatus) ? <><LoaderCircle size={13} className="is-spinning" aria-hidden="true" /><span>Connecting…</span></> : <span>{collaborationSocketStatus === 'incompatible' ? `Update ARC Studio to ${minimumRequiredClientVersion} or newer to connect.` : 'This client is not allowed by the workspace owner.'}</span>}
            </div>}
            {projects.length > 10 && <label className="project-sidebar-search"><Search size={14} /><input type="search" value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} placeholder="Search projects" aria-label="Search projects" /></label>}
            <div className={`project-switcher-list ${projects.length ? '' : 'is-empty'}`}>
              {filteredProjects.map((project) => <div key={project.id} className={`project-switcher-row ${project.id === activeProjectId ? 'is-active' : ''} ${projectMenu?.project?.id === project.id ? 'is-context-menu-open' : ''}`} onContextMenu={(event) => openProjectMenu(event, project)}>
                <button
                  type="button"
                  className="project-switcher-item"
                  title={projectUsers[project.id]?.length ? `Online: ${projectUsers[project.id].map((user) => user.username).join(', ')}` : projectLastSeen[project.id]?.username ? `Last here: ${projectLastSeen[project.id].username} · ${formatCompactLastSeen(projectLastSeen[project.id].updatedAt)}` : 'No recent activity'}
                  onClick={() => handleActivateProject(project.id)}
                  disabled={projectActionsDisabled || project.id === activeProjectId}
                  aria-current={project.id === activeProjectId ? 'page' : undefined}
                >
                  <span className="project-switcher-copy"><strong>{project.name}</strong>{projectUsers[project.id]?.length > 0 && <small className="project-online-users">Online · {projectUsers[project.id].map((user) => user.username).join(', ')}</small>}{projectLastSeen[project.id]?.username && <small className="project-last-seen">Last here · {projectLastSeen[project.id].username} · {formatCompactLastSeen(projectLastSeen[project.id].updatedAt)}</small>}{!projectUsers[project.id]?.length && !projectLastSeen[project.id]?.username && <small className="project-last-seen">No recent activity</small>}</span>
                  {project.id === activeProjectId && <span className="project-active-mark">Current</span>}
                </button>
                <button type="button" className="project-more-button" aria-label={`More actions for ${project.name}`} title="Project options" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  openProjectMenu(event, project, { x: rect.right, y: rect.bottom });
                }} disabled={projectActionsDisabled}><MoreHorizontal size={15} /></button>
              </div>)}
              {!projects.length && <div className="project-switcher-empty">
                <FolderTree size={19} aria-hidden="true" />
                <strong>No projects yet</strong>
                <span>Create a project below to start building a bot.</span>
              </div>}
              {projects.length > 0 && !filteredProjects.length && <div className="project-switcher-empty">
                <Search size={19} aria-hidden="true" />
                <strong>No projects found</strong>
                <span>Try a different search.</span>
              </div>}
            </div>
            <div className="project-create-form">
              <div className="project-create-actions">
                <Button type="button" icon={Plus} onClick={() => { void openCreateProjectFromTemplate(); }} disabled={projectActionsDisabled || maxProjects !== null && projects.length >= maxProjects} loading={projectBusy}>Create project</Button>
                <button className="project-import-button" type="button" disabled={projectActionsDisabled || maxProjects !== null && projects.length >= maxProjects} onClick={() => { document.getElementById('project-import-file')?.click(); }}><FileUp size={14} />Import project file</button>
              </div>
              <input id="project-import-file" type="file" accept=".arcproject,application/zip" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) { setProjectImportFile(file); setProjectImportTrusted(false); setProjectImportError(''); setProjectImportSharingWarning(null); setProjectImportSharingApproved(false); setProjectImportCompatibility(null); setProjectImportOldVersionApproved(false); } event.target.value = ''; }} />
              {!localDesktopWorkspace && currentUser?.role === 'admin' && <div className="project-limit-disclosure">
                <button type="button" className="project-limit-toggle" aria-expanded={projectLimitExpanded} aria-controls="project-limit-panel" onClick={() => setProjectLimitExpanded((expanded) => !expanded)} disabled={projectActionsDisabled}><ChevronDown size={12} aria-hidden="true" />{projectLimitExpanded ? 'Show less' : 'Show more'}</button>
                <div id="project-limit-panel" className={`project-limit-panel${projectLimitExpanded ? ' is-expanded' : ''}`} aria-hidden={!projectLimitExpanded} inert={!projectLimitExpanded ? '' : undefined}>
                  <div className="project-limit-panel-inner">
                    <label className="project-limit-control"><span>Project limit</span><div><input aria-label="Maximum projects" type="number" min="1" step="1" value={maxProjects ?? ''} placeholder="Unlimited" disabled={projectActionsDisabled} onChange={(event) => { const next = event.target.value; if (next === '') setMaxProjects(null); else if (/^\d+$/.test(next)) setMaxProjects(Number(next)); }} onBlur={(event) => handleSetProjectLimit(event.target.value === '' ? 'unlimited' : Number(event.target.value))} /><button type="button" onClick={() => handleSetProjectLimit('unlimited')} disabled={projectActionsDisabled}>Unlimited</button></div></label>
                  </div>
                </div>
              </div>}
            </div>
          </aside>}
          {projectMenu && <div className="project-context-menu" role="menu" style={{ left: projectMenu.x, top: projectMenu.y }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="context-menu-heading" data-native-submenu>Export</div>
            <button type="button" role="menuitem" className="project-context-export" disabled={projectActionsDisabled} onClick={() => { const project = projectMenu.project; setProjectMenu(null); handleExportProject(project); }}><Download size={14} />Export project</button>
            <button type="button" role="menuitem" className="project-context-export" disabled={exportInProgress || projectActionsDisabled} onClick={() => {
              const projectId = projectMenu.project.id;
              setProjectMenu(null);
              handleExportBot(projectId);
            }}><PackageOpen size={14} />Export bot {(settings.shortcuts?.exportBot ?? DEFAULT_SHORTCUTS.exportBot) && <span className="context-shortcut" data-shortcut={settings.shortcuts?.exportBot ?? DEFAULT_SHORTCUTS.exportBot} aria-label={formatShortcut(settings.shortcuts?.exportBot ?? DEFAULT_SHORTCUTS.exportBot, shortcutPlatform)}>{getContextShortcutTokens(formatShortcut(settings.shortcuts?.exportBot ?? DEFAULT_SHORTCUTS.exportBot, shortcutPlatform), shortcutPlatform).map((key, index) => <kbd key={`${key}-${index}`}>{key}</kbd>)}</span>}</button>
            <div className="context-menu-separator" data-native-submenu-end role="separator" />
            {canManageProjects && <button type="button" role="menuitem" className="project-context-export" disabled={projectActionsDisabled} onClick={() => {
              const project = projectMenu.project;
              setProjectMenu(null);
              if (desktopMode) {
                void (async () => {
                  const proposedName = await requestPrompt({
                    title: 'Rename project',
                    subtitle: project.name,
                    label: 'Project name',
                    defaultValue: project.name,
                    placeholder: 'Project name',
                    confirmText: 'Rename project',
                    cancelText: 'Cancel',
                    maxLength: 64
                  });
                  if (proposedName !== null) await handleRenameProject(null, project, proposedName);
                })();
                return;
              }
              setProjectRename(project);
              setProjectRenameName(project.name);
              setProjectRenameError('');
            }}><Pencil size={14} />Rename project</button>}
            {desktopMode && localDesktopWorkspace && <button type="button" role="menuitem" className="project-context-export" disabled={projectActionsDisabled} onClick={() => { const project = projectMenu.project; setProjectMenu(null); void handleOpenProjectInNewWindow(project); }}><AppWindow size={14} />Open in new window</button>}
            {desktopMode && localDesktopWorkspace && <button type="button" role="menuitem" className="project-context-export" disabled={projectActionsDisabled} onClick={async () => {
              const project = projectMenu.project;
              setProjectMenu(null);
              try {
                const { invoke } = await import('@tauri-apps/api/core');
                const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}/location`), { headers: { 'x-arc-token': authToken } });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not locate the project folder.');
                await invoke('reveal_local_project', { projectId: project.id, projectPath: data.directory || null });
              } catch (error) {
                const message = typeof error === 'string' ? error : error?.message || String(error || 'The project folder could not be opened.');
                arcEvents.emit('toast:notify', { title: 'Could not open project folder', message, type: 'error' });
              }
            }}><Folder size={14} />Show in file manager</button>}
            {desktopMode && localDesktopWorkspace && <button type="button" role="menuitem" className="project-context-export" disabled={projectActionsDisabled} onClick={async () => {
              const project = projectMenu.project;
              setProjectMenu(null);
              try {
                const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}/properties`), { headers: { 'x-arc-token': authToken } });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not read project properties.');
                const { invoke } = await import('@tauri-apps/api/core');
                await invoke('open_project_properties_window', { projectId: project.id, apiBaseUrl: window.__ARC_STUDIO_CONFIG__?.apiBaseUrl || window.location.origin, properties: { ...data, theme, colorTheme } });
              } catch (error) { arcEvents.emit('toast:notify', { title: 'Could not open project properties', message: error.message || 'Project properties could not be loaded.', type: 'error' }); }
            }}><Database size={14} />Properties</button>}
            <button type="button" role="menuitem" className="project-context-delete" disabled={projects.length <= 1 || projectActionsDisabled} onClick={() => {
              const project = projectMenu.project;
              setProjectMenu(null);
              if (desktopMode) {
                void (async () => {
                  const confirmedName = await requestPrompt({
                    kind: 'text-confirm',
                    title: 'Delete project?',
                    subtitle: 'This permanently removes the project and its saved data.',
                    message: `Type “${project.name}” exactly to confirm deletion.`,
                    label: 'Project name',
                    placeholder: project.name,
                    confirmText: 'Delete project',
                    cancelText: 'Cancel',
                    expectedValue: project.name,
                    maxLength: 64,
                    variant: 'danger'
                  });
                  if (confirmedName === project.name) await handleDeleteProject(project, confirmedName);
                })();
                return;
              }
              setProjectDelete(project);
              setProjectDeletePromptError('');
              setProjectDeleteError('');
              setProjectDeleteFieldShake(false);
              setProjectDeleteName('');
              setProjectDeleteError('');
            }}><Trash2 size={14} />Delete project</button>
          </div>}
          <LazyMountedFeature Component={BotSettingsModal} isOpen={isBotSidebarOpen} loadingLabel="Opening app settings…" loadingKind="sidebar" isDesktop={desktopMode} presentation="sidebar" sidebarWidth={sidebarWidths.bot} onSidebarResize={(width) => handleSidebarResize('bot', width)} onClose={() => setIsBotSidebarOpen(false)} onViewCommands={() => setCommandBrowserRequest((request) => request + 1)} authToken={authToken} profile={botProfile} onProfileChange={setBotProfile} />
          <LazyMountedFeature Component={PluginStoreModal} isOpen={isPluginStoreOpen} loadingLabel="Opening Plugin Store…" loadingKind="sidebar" isDesktop={desktopMode} sidebarWidth={sidebarWidths.plugins} onSidebarResize={(width) => handleSidebarResize('plugins', width)} onClose={() => setIsPluginStoreOpen(false)} authToken={authToken} canInstall={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'))} canImportLocal={Boolean(currentUser?.permissions?.includes('*') || (currentUser?.permissions?.includes('graphs:write') && currentUser?.permissions?.includes('plugins:import-local')))} canManageSource={currentUser?.permissions?.includes('*')} onInstalled={handlePluginsChanged} />
          <LazyMountedFeature Component={GraphVariablesModal} isOpen={isVariablesOpen} requestedView={requestedVariableView} requestedVariableFocus={requestedVariableFocus} loadingLabel="Opening variables…" loadingKind="sidebar" isDesktop={desktopMode} presentation="sidebar" sidebarWidth={sidebarWidths.variables} activeScope={variableScope} onScopeChange={setVariableScope} onSidebarResize={(width) => handleSidebarResize('variables', width)} onClose={() => setIsVariablesOpen(false)} variables={graphVariables.filter((variable) => !variable.nodeOwned)} projectVariables={projectVariables} mediaAssets={mediaAssets} hasBotToken={projectHasBotToken} onUploadMedia={uploadProjectMedia} onDownloadMedia={downloadProjectMedia} onDeleteMedia={deleteProjectMedia} onLoadMediaContent={loadProjectMediaContent} onOpenTextAsset={openProjectMediaText} canEdit={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'))} canEditGraph={Boolean(activeGraph && (currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write')))} canEditProject={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('graphs:write'))} onChange={handleVariablesChange} onProjectChange={handleProjectVariablesChange} onRequestConfirmation={requestConfirmation} onOpenTextEditor={openVariableTextEditor} onRestoreSystemVariable={handleRestoreSystemVariable} isSaving={savingProjectVariables || savingGraphIds.includes(activeTabId)} />
        </main>
      </div>

      <ControlDock
        logs={logs}
        botStatus={botStatus}
        discordAuthWarning={discordAuthWarning}
        networkOnline={networkOnline}
        botMetrics={botMetrics}
        botProfile={botProfile}
        hasBotToken={projectHasBotToken}
        cachedAppEmojis={appEmojis}
        onEmojisChange={handleAppEmojisChange}
        activeTabId={activeTabId}
        activeProjectId={activeProjectId}
        graphs={[...graphLookup.values()]}
        emojiCacheScope={`${workspaceMode}:${activeProjectId}:${workspaceRevision}`}
        graphLookup={graphLookup}
        graphValidationReports={graphValidationReportsList}
        graphNodes={activeNodes}
        nodeDefinitions={availableNodeDefinitions}
        compactContextMenus={settings.compactContextMenus}
        debugMode={settings.debugMode === true}
        colorTheme={colorTheme}
        customTheme={customTheme}
        onCustomThemeChange={handleCustomThemeChange}
        appearanceMode={theme}
        safeMode={safeMode}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        autoResizeDockOnScroll={settings.autoResizeDockOnScroll !== false}
        authToken={authToken}
        isLocked={isLocked}
        canControlBot={Boolean(currentUser?.permissions?.includes('*') || currentUser?.permissions?.includes('bot:control'))}
        desktopMode={desktopMode}
        consoleOpenRequest={consoleOpenRequest}
        testsOpenRequest={testsOpenRequest}
        gatewayStartedRequest={gatewayStartedRequest}
        commandBrowserRequest={commandBrowserRequest}
        onClearLogs={handleClearLogs}
        onStartBot={handleStartBot}
        onStopBot={handleStopBot}
        onIntentSummaryChange={handleIntentSummaryChange}
        onOpenGraph={handleOpenGraph}
        onTraceLog={traceGraphNode}
        onTraceIssue={traceGraphNode}
        onOpenTextStudio={(label, value, maxLength, applyValue, standaloneTab = false, language = '', plainText = false) => openDiscordTextStudio(null, null, label, value, maxLength, applyValue, '', null, null, standaloneTab, language, plainText)}
        onRegressionTestsChange={(tests, projectId) => { if (projectId === activeProjectId) setRegressionTests(tests); }}
        onOpenChange={setIsControlDockOpen}
      />

      <LazyMountedFeature Component={NodePalette} isOpen={isPaletteOpen} loadingLabel="Opening node palette…" isDesktop={desktopMode} newNodesUserKey={newNodesUserKey} onClose={() => { setIsPaletteOpen(false); setPaletteNodePosition(null); }} onSelectNode={handlePlaceNode} pluginDefinitionsRevision={pluginDefinitionsRevision} definitions={availableNodeDefinitions} />
      <LazyMountedFeature Component={CommandPalette} isOpen={isCommandPaletteOpen} loadingLabel="Opening search…" isDesktop={desktopMode}
        graphs={[...graphLookup.values()]}
        definitions={availableNodeDefinitions}
        plugins={installedPlugins}
        desktopMode={desktopMode}
        localWorkspace={localDesktopWorkspace}
        externalWorkspace={!desktopMode || workspaceMode === 'remote'}
        passkeysSupported={workspaceSupportsPasskeys}
        customTheme={Boolean(customTheme)}
        cursorTrailAvailable={Boolean(getThemeVisualEffects(colorTheme, customTheme)?.cursorTrail)}
        onClose={() => setIsCommandPaletteOpen(false)}
        onAddNode={handlePlaceNode}
        onOpenGraph={handleOpenGraph}
        onOpenPlugin={() => { setIsCommandPaletteOpen(false); setIsLibraryOpen(false); setIsProjectsOpen(false); setIsPluginStoreOpen(true); }}
        onOpenSettings={openEditorSettingsFromSearch}
        onGoToNode={traceGraphNode}
      />
      <EmojiPickerOverlay appEmojis={appEmojis} shortcut={settings.shortcuts?.emojiPicker || DEFAULT_SHORTCUTS.emojiPicker} desktopMode={desktopMode} />
      <LazyMountedFeature Component={EditorSettingsModal} isOpen={isSettingsOpen} loadingLabel="Opening settings…" isDesktop={desktopMode}
        onClose={() => setIsSettingsOpen(false)}
        initialTab={settingsInitialTab}
        initialSettingId={settingsInitialSettingId}
        aboutOnly={settingsAboutOnly}
        settings={settings}
        safeMode={safeMode}
        onSafeModeChange={handleSafeModeChange}
        onUpdateSettings={handleUpdateSettings}
        appUpdate={appUpdate}
        serverUpdate={serverUpdate}
        downloadedUpdateReady={downloadedUpdateReady}
        updateInstalling={updateInstalling}
        releaseChannel={currentUpdateChannel}
        networkOnline={networkOnline}
        onOpenStudioUpdate={handleOpenStudioUpdate}
        onAutoLayout={handleAutoLayout}
        onExportGraph={handleExportGraph}
        onResetLocalData={handleResetLocalData}
        desktopMode={desktopMode}
        localWorkspace={workspaceMode === 'local'}
        externalWorkspace={!desktopMode || workspaceMode === 'remote'}
        passkeysSupported={workspaceSupportsPasskeys}
        canManageClientAccess={currentUser?.isPrimaryAdmin === true}
        canResetLocalWorkspace={desktopMode && workspaceMode === 'local' && currentUser?.isPrimaryAdmin === true}
        platform={shortcutPlatform}
        themeChoice={hasThemeChoice ? theme : 'system'}
        appearanceMode={theme}
        onThemeChange={handleThemeChange}
        colorTheme={colorTheme}
        onColorThemeChange={handleColorThemeChange}
        customTheme={customTheme}
        onCustomThemeChange={handleCustomThemeChange}
        onReviewTheme={setThemeReviewCandidate}
        authToken={authToken}
        activeProjectId={activeProjectId}
        workspaceOrigin={workspaceMode === 'remote' ? remoteWorkspaceUrl : window.location.origin}
        canManageLogRetention={currentUser?.permissions?.includes('*')}
        canManageActivityWebhook={currentUser?.isPrimaryAdmin === true}
        idleDisconnectMinutes={projects.find((project) => project.id === activeProjectId)?.idleDisconnectMinutes ?? 15}
        canManageIdleDisconnect={Boolean(currentUser?.permissions?.includes('*') || projects.find((project) => project.id === activeProjectId)?.ownerId === currentUser?.id)}
        onSetIdleDisconnectMinutes={handleSetIdleDisconnectMinutes}
      />
      <ThemeReviewModal theme={themeReviewCandidate?.theme} warnings={themeReviewCandidate?.warnings} onClose={() => setThemeReviewCandidate(null)} onApply={(candidate) => { handleCustomThemeChange(candidate); setThemeReviewCandidate(null); }} />
      {isShortcutsOpen && <Modal isOpen onClose={() => setIsShortcutsOpen(false)} title="Keyboard shortcuts" subtitle="ARC Studio editor" icon={CircleHelp} footer={!desktopMode && <button type="button" className="keyboard-shortcut-customize" onClick={() => { setIsShortcutsOpen(false); void openEditorSettings('shortcuts'); }}>Customize / view more</button>}>
        <div className="keyboard-shortcut-list">
          {getShortcutHelpRows({ settings, desktopMode, localDesktopWorkspace, shortcutPlatform }).map(([label, keys]) => <div className="keyboard-shortcut-row" key={label}><span>{label}</span><span className="keyboard-shortcut-keys" aria-label={keys}>{getShortcutDisplayTokens(keys).map((key, index, tokens) => {
            if (key === 'Unassigned') return <span className="keyboard-shortcut-unassigned" key={`${key}-${index}`}>{key}</span>;
            const isSeparator = key === '/' || (key === '+' && tokens[index - 1] !== '+');
            if (isSeparator) return <span className="keyboard-shortcut-separator" key={`${key}-${index}`} aria-hidden="true">{key}</span>;
            const isModifier = ['⌘', '⇧', '⌥', 'Ctrl', 'Shift', 'Alt'].includes(key);
            const isSymbol = ['⌘', '⇧', '⌥'].includes(key);
            return <kbd className={`${isModifier ? 'is-modifier ' : ''}${isSymbol ? 'is-symbol' : ''}`.trim()} key={`${key}-${index}`} aria-hidden="true">{key}</kbd>;
          })}</span></div>)}
        </div>
      </Modal>}
      <LazyMountedFeature Component={BotSettingsModal} isOpen={isBotSettingsOpen} loadingLabel="Opening app settings…" isDesktop={desktopMode} onClose={() => setIsBotSettingsOpen(false)} authToken={authToken} profile={botProfile} onProfileChange={setBotProfile} />
      <Modal
        isOpen={Boolean(exportReview)}
        onClose={() => setExportReview(null)}
        title="Export Bot"
        subtitle={`${exportReview?.issues.length || 0} finding${exportReview?.issues.length === 1 ? '' : 's'} · review the package and runtime requirements before building.`}
        icon={PackageOpen}
        maxWidth="max-w-2xl"
        footer={<><Button variant="secondary" onClick={() => setExportReview(null)}>Cancel</Button><Button disabled={exportInProgress || exportReview?.issues.some((issue) => issue.kind === 'error')} onClick={() => { const review = exportReview; setExportReview(null); if (review) handleExportBot(review.projectId, true, { includeCryptoSecret: review.includeCryptoSecret, includeBotToken: review.includeBotToken }); }}>Build bot ZIP</Button></>}
      >
        {exportReview?.summary && <div className="export-preflight-summary">
          <div className="export-preflight-stats"><span><strong>{exportReview.summary.graphCount}</strong> graphs</span><span><strong>{exportReview.summary.nodeCount}</strong> nodes</span><span><strong>{exportReview.summary.variableCount}</strong> variables</span></div>
          <div className="export-preflight-disclosures">
            <ExportReviewDisclosure title="Included in the archive" summary={`${exportReview.summary.included.length} files and folders`} expanded={Boolean(exportReviewSections.included)} onToggle={() => setExportReviewSections((current) => ({ ...current, included: !current.included }))}>
              {exportReview.summary.included.map((item) => <span key={item}>{item}</span>)}
            </ExportReviewDisclosure>
            {exportReview.summary.graphNames.length > 0 && <ExportReviewDisclosure title="Graphs" summary={`${exportReview.summary.graphNames.length} included`} expanded={Boolean(exportReviewSections.graphs)} onToggle={() => setExportReviewSections((current) => ({ ...current, graphs: !current.graphs }))}>
              <span>{exportReview.summary.graphNames.join(' · ')}</span>
            </ExportReviewDisclosure>}
            <ExportReviewDisclosure title="Gateway intents and permissions" summary={`${exportReview.summary.requiredIntents.length || 1} intents · ${exportReview.summary.requiredPermissions.length} permissions`} expanded={Boolean(exportReviewSections.requirements)} onToggle={() => setExportReviewSections((current) => ({ ...current, requirements: !current.requirements }))}>
              <div className="export-preflight-columns">
                <div className="export-preflight-section"><strong>Gateway intents</strong><span>{exportReview.summary.requiredIntents.length ? exportReview.summary.requiredIntents.join(', ') : 'Guilds (required)'}</span></div>
                <div className="export-preflight-section"><strong>Permissions used by nodes</strong><span>{exportReview.summary.requiredPermissions.length ? exportReview.summary.requiredPermissions.join(', ') : 'No additional permissions inferred'}</span><span>Inferred from node types; verify the bot role has these in each server.</span></div>
              </div>
            </ExportReviewDisclosure>
            <ExportReviewDisclosure title="Runtime and configuration" summary={exportReview.summary.runtime} expanded={Boolean(exportReviewSections.runtime)} onToggle={() => setExportReviewSections((current) => ({ ...current, runtime: !current.runtime }))}>
              {exportReview.summary.configuration.map((item) => <span key={item}>{item}</span>)}
            </ExportReviewDisclosure>
          </div>
          <div className="export-secret-options">
            {exportReview.summary.usesCryptoNodes && <label className="export-secret-option">
              <input type="checkbox" checked={Boolean(exportReview.includeCryptoSecret)} onChange={(event) => setExportReview((current) => current ? { ...current, includeCryptoSecret: event.target.checked } : current)} />
              <span><strong>Include generated crypto secret in .env</strong><small>{exportReview.includeCryptoSecret ? 'Used by AES nodes with no passphrase. Keep it private and reuse it when replacing an export that has stored ciphertext.' : 'Without a saved secret, ciphertext made with the default key cannot be decrypted after the bot restarts.'}</small></span>
            </label>}
            {exportReview.summary.showBotTokenOption && <label className={`export-secret-option${exportReview.summary.hasBotToken && exportReview.summary.isActiveProject ? '' : ' is-disabled'}`}>
              <input
                type="checkbox"
                checked={Boolean(exportReview.includeBotToken)}
                disabled={!exportReview.summary.canIncludeBotToken || !exportReview.summary.hasBotToken || !exportReview.summary.isActiveProject}
                onChange={(event) => setExportReview((current) => current ? { ...current, includeBotToken: event.target.checked } : current)}
              />
              <span><strong>Include bot token in .env</strong><small>{!exportReview.summary.isActiveProject ? 'Switch to this project before including its bot token.' : !exportReview.summary.hasBotToken ? 'No bot token is configured for this project.' : 'Off by default. Anyone with this ZIP can use the token.'}</small></span>
            </label>}
          </div>
          {exportReview.summary.unsupportedNodeCount > 0 && <div className="export-preflight-runtime-warning" role="alert">{exportReview.summary.unsupportedNodeCount} node type{exportReview.summary.unsupportedNodeCount === 1 ? ' is' : 's are'} not supported by the bundled runtime.</div>}
        </div>}
        <div className="validation-list">
          {exportReview?.issues.map((issue, index) => {
            const content = <><AlertCircle size={14} /><span>{issue.graphName && <strong>{issue.graphName}: </strong>}{issue.message}</span></>;
            return issue.nodeId
              ? <button key={`${issue.kind}-${issue.graphName}-${index}`} type="button" className={`validation-item is-${issue.kind} is-clickable`} title="Open graph and highlight node" onClick={() => { setExportReview(null); traceGraphNode(issue.graphId, issue.nodeId); }}>{content}</button>
              : <div key={`${issue.kind}-${issue.graphName}-${index}`} className={`validation-item is-${issue.kind}`}>{content}</div>;
          })}
        </div>
      </Modal>
      <LazyMountedFeature Component={GraphValidationModal} isOpen={Boolean(validationResult)} loadingLabel="Opening validation results…" isDesktop={desktopMode} onClose={() => setValidationResult(null)} graphName={validationResult?.graphName || activeGraph?.name} result={validationResult} onTraceIssue={traceGraphNode} />
      <Modal
        isOpen={gatewayIntentConfirm.length > 0}
        onClose={() => setGatewayIntentConfirm([])}
        title="Connect with limited gateway access?"
        subtitle="Discord currently reports these privileged intents as disabled."
        icon={AlertCircle}
        footer={<><Button variant="secondary" onClick={() => setGatewayIntentConfirm([])}>Cancel</Button><Button onClick={() => { setGatewayIntentConfirm([]); handleStartBot(true); }}>Connect anyway</Button></>}
      >
        <p className="close-graph-copy">ARC Studio can still connect the gateway, but graphs that need {gatewayIntentConfirm.map((intent) => intent.label).join(' and ')} may not receive the required events or data. Enable them in the Discord Developer Portal for full functionality.</p>
      </Modal>
      <Modal
        isOpen={Boolean(nameDialog)}
        initialFocusRef={graphNameInputRef}
        onClose={() => { setNameDialog(null); setNameDialogError(''); }}
        onConfirm={handleNameDialogSubmit}
        title={nameDialog?.mode === 'save' || nameDialog?.mode === 'save-close' ? 'Save graph' : 'Rename graph'}
        subtitle={nameDialog?.mode === 'save' || nameDialog?.mode === 'save-close' ? 'Choose a name for this graph.' : 'Update the graph name.'}
        icon={FileCode2}
        footer={<><Button variant="secondary" onClick={() => { setNameDialog(null); setNameDialogError(''); }}>Cancel</Button><Button onClick={handleNameDialogSubmit}>{nameDialog?.mode === 'save' || nameDialog?.mode === 'save-close' ? 'Save graph' : 'Rename graph'}</Button></>}
      >
        <form onSubmit={handleNameDialogSubmit}>
          <TextInput inputRef={graphNameInputRef} label="Graph name" placeholder="Untitled graph" value={nameDialog?.value || ''} maxLength={80} autoFocus error={nameDialogError} onChange={(event) => { setNameDialog((current) => current ? { ...current, value: event.target.value } : current); setNameDialogError(''); }} />
          <button type="submit" style={{ display: 'none' }} tabIndex={-1} aria-hidden="true" />
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(closeGraphDialog)}
        onClose={() => setCloseGraphDialog(null)}
        title="Save changes?"
        subtitle={`“${closeGraphDialog?.name || 'Untitled graph'}” has unsaved changes.`}
        icon={Save}
        footer={<><Button variant="secondary" onClick={() => setCloseGraphDialog(null)}>Cancel</Button><Button variant="danger" onClick={handleDiscardAndCloseGraph}>Discard</Button><Button icon={Save} onClick={handleSaveAndCloseGraph}>Save and close</Button></>}
      >
        <p className="close-graph-copy">Save this graph to your Library before closing?</p>
      </Modal>
      <Modal isOpen={Boolean(nodePrefabDialog)} onClose={() => setNodePrefabDialog(null)} title="Save node prefab" subtitle="Add this configured node to Saved nodes." icon={FileCode2} footer={<><Button variant="secondary" onClick={() => setNodePrefabDialog(null)}>Cancel</Button><Button onClick={handleSaveNodePrefab}>Save node</Button></>}>
        <form onSubmit={handleSaveNodePrefab}><TextInput label="Node name" placeholder="My node" value={nodePrefabDialog?.name || ''} maxLength={80} autoFocus error={nodePrefabError} onChange={(event) => { setNodePrefabDialog((current) => current ? { ...current, name: event.target.value } : current); setNodePrefabError(''); }} /></form>
      </Modal>
      <Modal isOpen={Boolean(nodeRenameDialog)} onClose={() => setNodeRenameDialog(null)} title="Rename node" subtitle="This name is saved with this graph." icon={FileCode2} footer={<><Button variant="secondary" onClick={() => setNodeRenameDialog(null)}>Cancel</Button><Button onClick={saveNodeRename}>Rename</Button></>}>
        <form onSubmit={saveNodeRename}><TextInput label="Node name" placeholder={nodeRenameDialog?.fallback || 'Node'} value={nodeRenameValue} maxLength={64} autoFocus onChange={(event) => setNodeRenameValue(Array.from(event.target.value).slice(0, 64).join(''))} /></form>
      </Modal>
      <Modal isOpen={Boolean(tagGroupDialog)} onClose={() => { if (!tagGroupDialog?.id) reportTagGroupCreation(false); setTagGroupDialog(null); }} title={tagGroupDialog?.id ? 'Edit canvas section' : 'Create canvas section'} subtitle="Group related nodes with a colored frame." icon={FolderTree} footer={<><Button variant="secondary" onClick={() => { if (!tagGroupDialog?.id) reportTagGroupCreation(false); setTagGroupDialog(null); }}>Cancel</Button><Button onClick={saveTagGroup}>{tagGroupDialog?.id ? 'Save section' : 'Create section'}</Button></>}>
        <form className="canvas-tag-group-form" onSubmit={saveTagGroup}>
          <TextInput label="Section name" placeholder="e.g. Ticket creation" value={tagGroupName} maxLength={48} autoFocus error={tagGroupError} onChange={(event) => { setTagGroupName(event.target.value); setTagGroupError(''); }} />
          <span className="field-label">Color</span>
          <div className="canvas-tag-group-colors">{TAG_GROUP_COLORS.map((color) => <button key={color.id} type="button" className={`canvas-tag-group-color${tagGroupColor === color.value ? ' is-selected' : ''}`} style={{ '--tag-group-color': color.value }} aria-label={`${color.label} section color`} aria-pressed={tagGroupColor === color.value} onClick={() => setTagGroupColor(color.value)} />)}</div>
          {(activeGraph?.notes || []).length > 0 && <><span className="field-label">Notes in section</span>{activeGraph.notes.length > 12 && <TextInput label="Search notes" placeholder="Filter by note text" value={tagGroupSearch} onChange={(event) => setTagGroupSearch(event.target.value)} />}<div className="canvas-tag-group-members">{activeGraph.notes.filter((note) => !tagGroupSearch.trim() || `${note.text || ''} ${note.createdBy || ''}`.toLowerCase().includes(tagGroupSearch.trim().toLowerCase())).map((note, index) => <label key={note.id}><input type="checkbox" checked={tagGroupNoteIds.includes(note.id)} onChange={(event) => setTagGroupNoteIds((current) => event.target.checked ? [...current, note.id] : current.filter((id) => id !== note.id))} /><span>{String(note.text || `Note ${index + 1}`).split('\n')[0].slice(0, 48)}</span><small>{note.createdBy || 'Unknown'}</small></label>)}</div></>}
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(projectRename)}
        onClose={() => { if (!projectBusy) { setProjectRename(null); setProjectRenameName(''); setProjectRenameError(''); } }}
        title="Rename project"
        subtitle={projectRename?.name || ''}
        icon={Pencil}
        footer={<><Button variant="secondary" disabled={projectBusy} onClick={() => { setProjectRename(null); setProjectRenameName(''); setProjectRenameError(''); }}>Cancel</Button><Button icon={Pencil} loading={projectBusy} disabled={projectActionsDisabled || !canManageProjects || !projectRenameName.trim() || projectRenameName.trim() === projectRename?.name} onClick={handleRenameProject}>Rename project</Button></>}
      >
        <form onSubmit={handleRenameProject}>
          <TextInput label="Project name" placeholder="Project name" value={projectRenameName} maxLength={64} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus error={projectRenameError} onChange={(event) => { let value = event.target.value.slice(0, 64); if (/[\uD800-\uDBFF]$/.test(value)) value = value.slice(0, -1); setProjectRenameName(value); setProjectRenameError(''); }} />
        </form>
      </Modal>
      <Modal
        isOpen={Boolean(projectDelete)}
        onClose={() => { if (!projectBusy) { setProjectDelete(null); setProjectDeleteName(''); setProjectDeleteError(''); setProjectDeletePromptError(''); setProjectDeleteFieldShake(false); } }}
        onConfirm={attemptDeleteProject}
        title="Delete project?"
        subtitle="This permanently removes the project and its saved data."
        icon={Trash2}
        footer={<><Button variant="secondary" disabled={projectBusy} onClick={() => { setProjectDelete(null); setProjectDeleteName(''); setProjectDeleteError(''); setProjectDeletePromptError(''); }}>Cancel</Button><Button variant="danger" loading={projectBusy} disabled={projectActionsDisabled || projectDeleteName.trim() !== projectDelete?.name} onClick={handleDeleteProject}>Delete project</Button></>}
      >
        <p className="project-delete-copy">Type <strong>{projectDelete?.name}</strong> to confirm.</p>
        <TextInput inputRef={projectDeleteInputRef} label="Project name" placeholder={projectDelete?.name || ''} value={projectDeleteName} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus error={projectDeleteError} wrapperClassName={projectDeleteFieldShake ? 'field-shake project-delete-entry-flash' : ''} onChange={(event) => { setProjectDeleteName(event.target.value); setProjectDeleteError(''); setProjectDeletePromptError(''); }} />
        {projectDeletePromptError && <p className="field-error" role="alert">{projectDeletePromptError}</p>}
      </Modal>
      <Modal
        isOpen={Boolean(projectImportFile)}
        onClose={() => { if (!projectBusy || projectImportActiveRef.current) cancelProjectImport(); }}
        title="Import project file?"
        subtitle={projectImportFile?.name || ''}
        icon={ShieldCheck}
        footer={<><Button variant="secondary" disabled={projectBusy && !projectImportActiveRef.current} onClick={cancelProjectImport}>{projectImportProgress?.phase === 'uploading' ? 'Cancel upload' : projectImportActiveRef.current ? 'Cancel import' : 'Cancel'}</Button><Button icon={FileUp} loading={projectBusy} disabled={!projectWorkspaceConnected || projectImportAnalysisStatus === 'checking' || !projectImportTrusted || projectBusy || projectImportRenameRequired && !projectImportName.trim() || projectImportSharingWarning && !projectImportSharingApproved || projectImportPlugins.length > 0 && !projectImportPluginsApproved || !projectImportCompatibility && projectImportEncrypted && projectImportPassword.length < 12 || projectImportCompatibility?.code === 'PROJECT_REQUIRES_NEWER_ARC' || projectImportCompatibility?.code === 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED' && !projectImportOldVersionApproved} onClick={handleImportProject}>{projectImportAnalysisStatus === 'checking' ? 'Checking file…' : projectImportCompatibility?.code === 'PROJECT_REQUIRES_NEWER_ARC' ? 'Newer ARC Studio required' : projectImportCompatibility?.code === 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED' ? 'Import older project' : projectImportRenameRequired ? 'Import with new name' : projectImportPlugins.length > 0 && projectImportPluginsApproved ? 'Import with plugins' : projectImportPlugins.length > 0 ? 'Review plugin requirements' : projectImportSharingWarning ? 'Import project' : projectImportTrusted ? 'Import project' : 'Trust and continue'}</Button></>}
      >
        <div className="project-import-warning">
          <strong>Only import a project from someone you trust.</strong>
          <p>Project files contain graphs, settings, and assets. Importing adds the project to this workspace and marks it trusted here.</p>
          {projectImportAnalysisStatus === 'checking' && <div className="project-import-analysis-status" role="status" aria-live="polite">Checking project file…</div>}
          {projectImportProgress?.phase === 'uploading' && <div className="project-import-analysis-status" role="status" aria-live="polite">Uploading project{projectImportProgress.total > 0 ? ` · ${Math.min(100, Math.floor(projectImportProgress.loaded / projectImportProgress.total * 100))}%` : '…'}{projectImportProgress.total > 0 && <progress max={projectImportProgress.total} value={Math.min(projectImportProgress.loaded, projectImportProgress.total)} />}</div>}
          {projectImportProgress?.phase === 'processing' && <div className="project-import-analysis-status" role="status" aria-live="polite">Processing project archive. Large files can take a while…</div>}
          {projectImportAnalysisStatus === 'error' && <div className="project-import-analysis-status" role="alert">Could not verify this project file.</div>}
          {projectImportError && <p className="field-error" role="alert">{projectImportError}</p>}
          {!projectImportCompatibility && <label className="project-import-checkbox-label"><input type="checkbox" checked={projectImportTrusted} onChange={(event) => setProjectImportTrusted(event.target.checked)} /><span>I trust the source of this project file.</span></label>}
          {projectImportRenameRequired && <div className="project-import-compatibility-warning project-import-rename-warning" role="group" aria-label="Choose a name for the imported project"><strong>A project with this name already exists</strong><p>Choose a different name for this imported copy. The existing project will not be changed.</p><label htmlFor="project-import-new-name">New project name</label><input id="project-import-new-name" className="studio-field" value={projectImportName} maxLength={64} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => { setProjectImportName(event.target.value); setProjectImportError(''); }} /></div>}
          {projectImportTrusted && projectImportSharingWarning && <div className="project-import-compatibility-warning" role="alert">
            <strong>Workspace members may access imported text</strong>
            <p>This project contains text or request fields. Importing it into “{projectImportSharingWarning.workspaceName}” makes that content visible to members with graph read permission and editable by members with graph write permission.</p>
            <label><input type="checkbox" checked={projectImportSharingApproved} onChange={(event) => setProjectImportSharingApproved(event.target.checked)} /><span>I understand who can access this content.</span></label>
          </div>}
          {projectImportTrusted && projectImportPlugins.length > 0 && <div className="project-import-compatibility-warning" role="group" aria-label="Project plugin requirements">
            <strong>Plugins required by this project</strong>
            <ul>{projectImportPlugins.map((plugin) => <li key={`${plugin.id}-${plugin.version}`}><strong>{plugin.name}</strong> v{plugin.version || 'unknown'} · {plugin.source} · {plugin.available ? 'already installed' : plugin.installable ? 'available to install' : plugin.sourceType === 'local' && !plugin.includedLocal ? 'local import unavailable' : 'not available from a trusted source'}</li>)}</ul>
            <label><input type="checkbox" checked={projectImportPluginsApproved} onChange={(event) => setProjectImportPluginsApproved(event.target.checked)} /><span>{projectImportPlugins.some((plugin) => plugin.includedLocal) ? 'Import included local plugin files and install eligible plugins from these sources.' : projectImportPlugins.some((plugin) => plugin.sourceType === 'local') ? 'Install eligible plugins from these sources. Local plugin files require the Import local plugins permission.' : 'Install eligible plugins from these sources.'}</span></label>
          </div>}
          {projectImportTrusted && !projectImportCompatibility && (
            <>
              {projectImportEncrypted && (
                <div className="project-import-password-card">
                  <PasswordInput
                    label="Export password"
                    placeholder="Enter password used to encrypt this file"
                    value={projectImportPassword}
                    autoComplete="one-time-code"
                    name="arc_project_decryption_passphrase"
                    id="arc-project-decryption-passphrase"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    onChange={(event) => {
                      setProjectImportPassword(event.target.value);
                      setProjectImportError('');
                    }}
                  />
                </div>
              )}
            </>
          )}
          {projectImportCompatibility?.code === 'PROJECT_OLD_VERSION_CONFIRMATION_REQUIRED' && <div className="project-import-compatibility-warning" role="alert"><strong>Older project version</strong><p>{projectImportCompatibility.unknownProjectVersion ? 'This file does not record an ARC Studio version.' : `Created with ARC Studio ${projectImportCompatibility.projectVersion}; this is at least 10 releases older than ${projectImportCompatibility.currentVersion}.`} Its graphs or settings may behave differently. Review it before using it.</p><label><input type="checkbox" checked={projectImportOldVersionApproved} onChange={(event) => setProjectImportOldVersionApproved(event.target.checked)} /><span>I understand and want to import this older project.</span></label></div>}
          {projectImportCompatibility?.code === 'PROJECT_REQUIRES_NEWER_ARC' && <div className="project-import-compatibility-warning" role="alert"><strong>Update ARC Studio to import this project</strong><p>Created with ARC Studio {projectImportCompatibility.projectVersion}. This workspace runs {projectImportCompatibility.currentVersion || 'an older version'}; open it with ARC Studio {projectImportCompatibility.projectVersion} or newer.</p></div>}
        </div>
      </Modal>
      <Modal isOpen={projectTemplateDialog} onClose={() => { if (!projectBusy) { setProjectTemplateDialog(false); setProjectError(''); } }} title="Create from template" subtitle="Choose a starter and name your project." footer={<><Button variant="secondary" disabled={projectBusy} onClick={() => setProjectTemplateDialog(false)}>Cancel</Button><Button icon={Plus} loading={projectBusy} disabled={!newProjectName.trim() || projectActionsDisabled || maxProjects !== null && projects.length >= maxProjects} onClick={() => handleCreateProjectFromTemplate()}>Create project</Button></>}>
        <div className="project-template-dialog-form">
          <TextInput label="Project name" placeholder="Project name" value={newProjectName} maxLength={64} autoFocus onChange={(event) => { setNewProjectName(event.target.value); setProjectNameManuallyEdited(true); setProjectError(''); }} />
          <span className="field-label">Choose a starting point</span>
          <div className="splash-project-templates project-template-cards">
            {projectStarters.map((starter) => { const Icon = PROJECT_STARTER_ICONS[starter.id] || PackageOpen; return <button key={starter.id} type="button" className={`splash-project-template ${newProjectTemplate === starter.id ? 'is-selected' : ''}`} aria-pressed={newProjectTemplate === starter.id} onClick={() => { setNewProjectTemplate(starter.id); if (!projectNameManuallyEdited) setNewProjectName(starter.id === 'blank' ? '' : suggestAvailableProjectName(starter.name, projects.map((project) => project.name))); setProjectError(''); }}><Icon size={16} /><span><strong>{starter.name}</strong><small>{starter.description}</small></span></button>; })}
          </div>
          {projectError && <p className="field-error" role="alert">{projectError}</p>}
        </div>
      </Modal>
      <Modal
        isOpen={Boolean(updateNotice)}
        onClose={() => setUpdateNotice(null)}
        title={updateNotice?.title || `ARC Studio ${updateNotice?.version || ''}`}
        subtitle="Update available · release notes"
        icon={Sparkles}
        maxWidth="max-w-2xl"
        footer={<>
          <a className="studio-button studio-button-secondary" href={updateNotice?.url} target="_blank" rel="noreferrer">View release</a>
          {updateNotice?.kind === 'install'
            ? <><Button variant="secondary" disabled={updateInstalling} onClick={() => setUpdateNotice(null)}>Later</Button><Button icon={Download} loading={updateInstalling} disabled={updateInstalling} onClick={handleInstallStudioUpdate}>Download update</Button></>
            : <Button onClick={() => setUpdateNotice(null)}>Got it</Button>}
        </>}
      >
        <ReleaseNotes>{updateNotice?.notes}</ReleaseNotes>
      </Modal>
      <Modal
        isOpen={updateInstallPromptOpen}
        onClose={() => !updateInstalling && setUpdateInstallPromptOpen(false)}
        title={`Update ARC Studio to ${appUpdate?.version || 'the latest version'}?`}
        subtitle={`Signed ${desktopReleaseChannel} update · download it, then install when you’re ready.`}
        icon={Download}
        footer={<><Button variant="secondary" disabled={updateInstalling} onClick={() => setUpdateInstallPromptOpen(false)}>Later</Button><Button icon={Download} loading={updateInstalling} disabled={updateInstalling} onClick={handleInstallStudioUpdate}>Download update</Button></>}
      >
        <p className="close-graph-copy">Your graphs and settings are saved in your workspace. Download and verify the update now, then install it from the top bar when you’re ready to restart ARC Studio.</p>
        {appUpdate?.notes && <ReleaseNotes>{appUpdate.notes}</ReleaseNotes>}
      </Modal>
      <Modal
        isOpen={installUpdateConfirmOpen}
        onClose={() => !updateInstalling && setInstallUpdateConfirmOpen(false)}
        title={`Install ARC Studio ${downloadedUpdateReady?.version || 'update'}?`}
        subtitle="ARC Studio will restart to finish installing."
        icon={Download}
        footer={<><Button variant="secondary" disabled={updateInstalling} onClick={() => setInstallUpdateConfirmOpen(false)}>Cancel</Button><Button icon={Download} loading={updateInstalling} disabled={updateInstalling} onClick={handleInstallStagedUpdate}>Install and restart</Button></>}
      >
        <p className="close-graph-copy">Any unsaved changes in the editor will be lost when ARC Studio closes. Save your open graphs before installing.</p>
      </Modal>
      <Modal
        isOpen={updatePermissionHelpOpen}
        onClose={() => setUpdatePermissionHelpOpen(false)}
        title="ARC Studio needs folder access"
        subtitle="The update could not replace the app in its current location."
        icon={AlertCircle}
        footer={<><Button variant="secondary" onClick={() => setUpdatePermissionHelpOpen(false)}>OK</Button><Button icon={SlidersHorizontal} onClick={() => {
          const invoke = window.__TAURI_INTERNALS__?.invoke;
          invoke?.('open_macos_files_folders_settings').catch((error) => arcEvents.emit('toast:notify', { title: 'Could not open System Settings', message: String(error?.message || error), type: 'error', duration: 8000 }));
          setUpdatePermissionHelpOpen(false);
        }}>Open System Settings</Button></>}
      >
        <p className="close-graph-copy">Allow ARC Studio to access its current folder in System Settings under Privacy &amp; Security, then try the update again. If ARC Studio is in a system owned Applications folder, move it to your user Applications folder or approve the macOS administrator prompt.</p>
      </Modal>
      <Modal
        isOpen={Boolean(releaseNotesNotice) && !updateNotice && !appUpdate && !downloadedUpdateReady && !updateInstallPromptOpen}
        onClose={dismissReleaseNotes}
        title={releaseNotesNotice?.title || `What’s new in ARC Studio ${studioVersion}`}
        subtitle="Release notes"
        icon={Sparkles}
        maxWidth="max-w-2xl"
        footer={<><a className="studio-button studio-button-secondary" href={releaseNotesNotice?.url} target="_blank" rel="noreferrer">View release</a><Button onClick={dismissReleaseNotes}>Got it</Button></>}
      >
        <ReleaseNotes>{releaseNotesNotice?.notes}</ReleaseNotes>
      </Modal>
      <Modal
        isOpen={Boolean(projectExportDialog)}
        onClose={() => { if (!projectExportDialog?.isSubmitting) setProjectExportDialog(null); }}
        title="Export project"
        subtitle={projectExportDialog ? `${projectExportDialog.project.name || 'Project'} (.arcproject)` : ''}
        icon={Download}
        footer={<>
          <Button
            variant="secondary"
            disabled={projectExportDialog?.isSubmitting}
            onClick={() => setProjectExportDialog(null)}
          >
            Cancel
          </Button>
          <Button
            icon={projectExportDialog?.passwordProtect ? LockKeyhole : Download}
            loading={projectExportDialog?.isSubmitting}
            disabled={projectExportDialog?.isSubmitting || (projectExportDialog?.passwordProtect && !isProjectExportPasswordValid(projectExportDialog.password, projectExportDialog.confirmPassword))}
            onClick={() => handleExecuteProjectExport(projectExportDialog?.passwordProtect)}
          >
            Export bot
          </Button>
        </>}
      >
        {projectExportDialog && (
          <div className="project-export-body">
            <p className="project-export-summary">
              Export this project including its graphs, settings, and assets. The connected gateway token is not included.
            </p>

            {projectExportDialog.omittedFields > 0 && (
              <div className="project-export-option-card">
                <label className="project-export-checkbox-label">
                  <input
                    type="checkbox"
                    checked={projectExportDialog.includeSecrets}
                    onChange={(e) => setProjectExportDialog((cur) => cur ? { ...cur, includeSecrets: e.target.checked } : null)}
                  />
                  <div>
                    <strong>Include sensitive secrets</strong>
                    <p>
                      This project contains {projectExportDialog.omittedFields} sensitive field{projectExportDialog.omittedFields === 1 ? '' : 's'}.
                      Eligible sensitive fields are omitted by default for safety.
                    </p>
                  </div>
                </label>
              </div>
            )}

            <div className={`project-export-option-card ${projectExportDialog.passwordProtect ? 'is-active' : ''}`}>
              <label className="project-export-checkbox-label">
                <input
                  type="checkbox"
                  checked={projectExportDialog.passwordProtect}
                  onChange={(e) => setProjectExportDialog((cur) => cur ? { ...cur, passwordProtect: e.target.checked, error: '' } : null)}
                />
                <div>
                  <strong>Password protect file</strong>
                  <p>Encrypt this file with a password. The password will be required when importing.</p>
                </div>
              </label>

              {projectExportDialog.passwordProtect && (
                <div className="project-export-passwords">
                  <PasswordInput
                    label="Export password"
                    placeholder="At least 12 characters"
                    value={projectExportDialog.password}
                    autoComplete="one-time-code"
                    name="arc_export_encryption_key"
                    id="arc-export-encryption-key"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    maxLength={1024}
                    onChange={(e) => setProjectExportDialog((cur) => cur ? { ...cur, password: e.target.value, error: '' } : null)}
                  />
                  <PasswordInput
                    label="Confirm password"
                    placeholder="Re-enter password"
                    value={projectExportDialog.confirmPassword}
                    autoComplete="one-time-code"
                    name="arc_export_encryption_key_confirm"
                    id="arc-export-encryption-key-confirm"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    maxLength={1024}
                    onChange={(e) => setProjectExportDialog((cur) => cur ? { ...cur, confirmPassword: e.target.value, error: '' } : null)}
                  />
                  {getProjectExportPasswordIssue(projectExportDialog.password, projectExportDialog.confirmPassword) && <p className="project-export-password-hint" role="status">{getProjectExportPasswordIssue(projectExportDialog.password, projectExportDialog.confirmPassword)}</p>}
                </div>
              )}
            </div>

            {projectExportDialog.error && (
              <p className="field-error" role="alert">{projectExportDialog.error}</p>
            )}
          </div>
        )}
      </Modal>
      <Modal
        isOpen={Boolean(confirmDialog)}
        onClose={() => confirmDialog?.resolve?.(false)}
        title={confirmDialog?.title || 'Confirm action'}
        subtitle={confirmDialog?.subtitle}
        icon={confirmDialog?.icon || AlertCircle}
        footer={<>
          <Button
            variant="secondary"
            onClick={() => confirmDialog?.resolve?.(false)}
          >
            {confirmDialog?.cancelText || 'Cancel'}
          </Button>
          <Button
            variant={confirmDialog?.variant || 'danger'}
            onClick={() => confirmDialog?.resolve?.(true)}
          >
            {confirmDialog?.confirmText || 'Confirm'}
          </Button>
        </>}
      >
        {confirmDialog && (
          <p className="modal-dialog-message">{confirmDialog.message}</p>
        )}
      </Modal>
      <Modal
        isOpen={Boolean(promptDialog)}
        onClose={() => promptDialog?.resolve?.(null)}
        title={promptDialog?.title || 'Enter value'}
        subtitle={promptDialog?.subtitle}
        icon={promptDialog?.icon || FileCode2}
        footer={<>
          <Button
            variant="secondary"
            onClick={() => promptDialog?.resolve?.(null)}
          >
            {promptDialog?.cancelText || 'Cancel'}
          </Button>
          <Button
            variant={promptDialog?.variant === 'danger' ? 'danger' : 'primary'}
            disabled={!promptDialog?.value?.trim() || promptDialog?.expectedValue !== undefined && promptDialog.value.trim() !== promptDialog.expectedValue}
            onClick={() => promptDialog?.resolve?.(promptDialog.kind === 'text-confirm' ? promptDialog.value.trim() : promptDialog.value)}
          >
            {promptDialog?.confirmText || 'Save'}
          </Button>
        </>}
      >
        {promptDialog && (
          <>
            {promptDialog.message && <p className="modal-dialog-message">{promptDialog.message}</p>}
            <form
              className="modal-prompt-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!promptDialog.value?.trim()) return;
                if (promptDialog.expectedValue !== undefined && promptDialog.value.trim() !== promptDialog.expectedValue) return;
                promptDialog.resolve(promptDialog.kind === 'text-confirm' ? promptDialog.value.trim() : promptDialog.value);
              }}
            >
              <TextInput
                autoFocus
                label={promptDialog.label || 'Value'}
                placeholder={promptDialog.placeholder || ''}
                maxLength={promptDialog.maxLength}
                value={promptDialog.value}
                onChange={(e) => setPromptDialog((cur) => cur ? { ...cur, value: e.target.value } : null)}
              />
            </form>
          </>
        )}
      </Modal>
      <LazyMountedFeature Component={UserManagementModal} isOpen={isUserMgmtOpen} loadingLabel="Opening Team access…" isDesktop={desktopMode} onClose={() => setIsUserMgmtOpen(false)} authToken={authToken} currentUsername={currentUser?.username} currentUserId={currentUser?.id} onCurrentUserChange={setCurrentUser} />
      {fileDropCanvasBounds && document.querySelector('.canvas-workspace') && createPortal(
        <div className="global-file-drop-overlay" style={fileDropCanvasBounds} aria-label="Drop an ARC graph, project, or theme file to import">
          Drop .arcgraph, .arcproject, or .theme.arc here to import
        </div>,
        document.querySelector('.canvas-workspace')
      )}
      </div>
      <ToastContainer />
      <TooltipLayer />
      <SelectionContextMenu />
    </div>
  );
}

function snapshotGraph(graph, { includeSecretDrafts = false } = {}) {
  const savedData = { ...graph };
  delete savedData.isDirty;
  delete savedData.localRecoveryOnly;
  if (!includeSecretDrafts && Array.isArray(savedData.variables)) {
    savedData.variables = savedData.variables.map((variable) => {
      if (!variable?.secret) return variable;
      const safe = { ...variable, initialValue: '••••••' };
      delete safe.secretValue;
      return safe;
    });
  }
  return JSON.parse(JSON.stringify(savedData));
}

function mergeGraphState(base, local, remote) {
  const merged = mergeCollaborativeValue(base, local, remote);
  return { ...merged, id: remote.id, isDirty: Boolean(local?.isDirty) };
}

function scrubStoredSecretDrafts(graph, authoritativeGraph) {
  if (!graph || !Array.isArray(graph.variables) || !Array.isArray(authoritativeGraph?.variables)) return graph;
  const storedSecretIds = new Set(authoritativeGraph.variables.filter((variable) => variable?.secret && variable?.secretStored).map((variable) => variable.id));
  if (!storedSecretIds.size) return graph;
  let changed = false;
  const variables = graph.variables.map((variable) => {
    if (!storedSecretIds.has(variable?.id)) return variable;
    if (variable.initialValue === '••••••' && variable.secretStored && !Object.hasOwn(variable, 'secretValue')) return variable;
    changed = true;
    const safe = { ...variable, secret: true, secretStored: true, initialValue: '••••••' };
    delete safe.secretValue;
    return safe;
  });
  return changed ? { ...graph, variables } : graph;
}

function scrubRejectedSecretDrafts(graph) {
  if (!graph || !Array.isArray(graph.variables)) return graph;
  let changed = false;
  const variables = graph.variables.map((variable) => {
    if (!variable?.secret) return variable;
    changed = true;
    const safe = { ...variable, initialValue: '••••••' };
    delete safe.secretValue;
    return safe;
  });
  return changed ? { ...graph, variables } : graph;
}

function sameGraphContent(left, right) {
  if (!left || !right) return false;
  const serialize = (graph) => JSON.stringify({
    graphType: graph.graphType || null,
    enabled: graph.enabled !== false,
    name: graph.name,
    variables: graph.variables || [],
    nodes: graph.nodes || [],
    connections: graph.connections || [],
    tagGroups: graph.tagGroups || [],
    notes: graph.notes || [],
    arrows: (graph.arrows || []).filter((arrow) => arrow.locked)
  });
  return serialize(left) === serialize(right);
}

function sameGraphContentExceptEnabled(left, right) {
  if (!left || !right) return false;
  const { enabled: _leftEnabled, ...leftContent } = left;
  const { enabled: _rightEnabled, ...rightContent } = right;
  return sameGraphContent(leftContent, rightContent);
}

function mergeGraphEnabled(graph, source) {
  if (!graph) return graph;
  const merged = { ...graph };
  if (source?.enabled === false) merged.enabled = false;
  else delete merged.enabled;
  return merged;
}

function escapeRegExp(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function semanticStringPin(pinId, pin = null) {
  const declared = String(pin?.semanticType || '').toLowerCase();
  if (declared) {
    const declaredId = declared.endsWith('_id') ? declared.slice(0, -3) : declared;
    const labels = {
      channel: ['channel-id', 'a channel ID'], parent: ['channel-id', 'a channel ID'], thread: ['channel-id', 'a thread ID'],
      guild: ['guild-id', 'a server ID'], server: ['guild-id', 'a server ID'], user: ['user-id', 'a user ID'],
      author: ['user-id', 'a user ID'], member: ['user-id', 'a user ID'], role: ['role-id', 'a role ID'],
      message: ['message-id', 'a message ID'], interaction: ['interaction-id', 'an interaction ID'],
      application: ['application-id', 'an application ID'], interaction_token: ['interaction-token', 'an interaction token'],
      component_custom: ['component-custom-id', 'a component Custom ID']
    };
    const match = labels[declaredId] || labels[declared];
    if (match) return { key: match[0], label: match[1], explicit: true };
  }
  const id = String(pinId || '').toLowerCase();
  if (id === 'custom_id' || id === 'component_id') return { key: 'component-custom-id', label: 'a component Custom ID', explicit: false };
  if (['channel_id', 'parent_id', 'thread_id'].includes(id)) return { key: 'channel-id', label: 'a channel ID', explicit: false };
  if (['guild_id', 'server_id'].includes(id)) return { key: 'guild-id', label: 'a server ID', explicit: false };
  if (['user_id', 'author_id', 'member_id', 'reply_author_id'].includes(id)) return { key: 'user-id', label: 'a user ID', explicit: false };
  if (id === 'role_id') return { key: 'role-id', label: 'a role ID', explicit: false };
  if (id === 'message_id' || id === 'referenced_message_id') return { key: 'message-id', label: 'a message ID', explicit: false };
  if (id === 'interaction_id') return { key: 'interaction-id', label: 'an interaction ID', explicit: false };
  if (id === 'interaction_token') return { key: 'interaction-token', label: 'an interaction token', explicit: false };
  if (id === 'application_id') return { key: 'application-id', label: 'an application ID', explicit: false };
  return null;
}

function validateGraph(graph, graphLookup = null, intentSummary = null, projectVariables = []) {
  const errors = [];
  const warnings = [];
  const issueItems = [];
  if (!graph) return { errors, warnings, issueItems };
  const addError = (message, nodeOrId = null) => {
    const nodeId = typeof nodeOrId === 'string' ? nodeOrId : nodeOrId?.id || null;
    errors.push(message);
    issueItems.push({ kind: 'error', message, nodeId, graphId: graph.id });
  };
  const addWarning = (message, nodeOrId = null) => {
    const nodeId = typeof nodeOrId === 'string' ? nodeOrId : nodeOrId?.id || null;
    warnings.push(message);
    issueItems.push({ kind: 'warning', message, nodeId, graphId: graph.id });
  };
  const checkWebResponseHeaders = (value, label, node) => {
    let headers;
    try { headers = JSON.parse(String(value || '{}')); }
    catch { addError(`${label}: response headers must contain valid JSON.`, node.id); return; }
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
      addError(`${label}: response headers must be a JSON object.`, node.id);
      return;
    }
    const restricted = new Set(['connection', 'content-length', 'content-type', 'host', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'x-content-type-options']);
    for (const [name, headerValue] of Object.entries(headers)) {
      const lower = name.toLowerCase();
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || restricted.has(lower) || lower.startsWith('proxy-') || /[\r\n]/.test(String(headerValue))) {
        addError(`${label}: response header ${name} is restricted or invalid.`, node.id);
      }
    }
  };
  const nodes = Array.isArray(graph.nodes) ? graph.nodes.filter((node) => node && typeof node === 'object') : [];
  const connections = Array.isArray(graph.connections) ? graph.connections.filter((connection) => connection && typeof connection === 'object') : [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const isFunction = graph.graphType === 'function' || nodes.some((node) => isFunctionGraphNodeType(node.type));
  const functionInputs = nodes.filter((node) => node.type === 'function_input');
  const functionArguments = getFunctionGraphArguments(graph);
  const declaredGraphVariables = Array.isArray(graph.variables) ? graph.variables : [];
  const declaredVariableNames = new Set(declaredGraphVariables.map((variable) => String(variable?.name || '').toLowerCase()).filter(Boolean));
  const nodeCreatedVariables = nodes.filter((node) => node.type === 'variable_create').flatMap((node) => {
    const name = String(node.data?.name || '').trim();
    if (!/^(?=.{1,64}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(name) || declaredVariableNames.has(name.toLowerCase())) return [];
    const type = ['string', 'number', 'boolean', 'array', 'object'].includes(node.data?.valueType) ? node.data.valueType : 'string';
    return [{ id: `nodevar_${node.id}`, name, type, initialValue: node.data?.value ?? (type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? {} : ''), persist: node.data?.persist !== false, nodeOwned: true, sourceNodeId: node.id }];
  });
  const graphVariables = [...declaredGraphVariables, ...nodeCreatedVariables.filter((variable) => !declaredGraphVariables.some((item) => item.id === variable.id))];
  graphVariables.push(...slashAttachmentVariables(nodes, graphVariables));
  const variableById = new Map([...graphVariables, ...projectVariables].map((variable) => [variable.id, variable]));
  const variableNames = new Map();
  for (const variable of graphVariables) {
    const name = String(variable?.name || '');
    if (!/^(?=.{1,64}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(name)) errors.push(`Variable “${name || 'unnamed'}” must start and end with a letter or number, with letters, numbers, hyphens, or underscores inside.`);
    const normalizedName = name.toLowerCase();
    if (normalizedName && variableNames.has(normalizedName)) errors.push(`Variable name “${name}” is used more than once.`);
    else if (normalizedName) variableNames.set(normalizedName, variable.id);
  }
  const initialVariableValue = (variable) => variable?.initialValue ?? (variable?.valueType === 'number' || variable?.type === 'number' ? 0 : variable?.valueType === 'boolean' || variable?.type === 'boolean' ? false : variable?.type === 'array' ? [] : variable?.type === 'object' ? {} : '');
  const findInputWire = (nodeId, pinId) => connections.find((wire) => wire.targetNodeId === nodeId && wire.targetPinId === pinId);
  const hasUpstreamExecPath = (targetId, sourceId) => {
    const pending = [targetId];
    const visited = new Set();
    while (pending.length) {
      const currentId = pending.pop();
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      for (const wire of connections) {
        if (wire.targetNodeId !== currentId || wire.targetPinId !== 'exec' || wire.sourcePinId !== 'exec') continue;
        if (wire.sourceNodeId === sourceId) return true;
        pending.push(wire.sourceNodeId);
      }
    }
    return false;
  };
  const findUpstreamDeferNode = (targetNodeId) => {
    const pending = [targetNodeId];
    const visited = new Set();
    while (pending.length) {
      const currentId = pending.pop();
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      for (const wire of connections) {
        if (wire.targetNodeId !== currentId || wire.targetPinId !== 'exec' || wire.sourcePinId !== 'exec') continue;
        const source = nodeById.get(wire.sourceNodeId);
        if (['action_defer_reply', 'action_defer_update'].includes(source?.type)) return source;
        if (source) pending.push(source.id);
      }
    }
    return null;
  };
  const hasUpstreamDefer = (targetNodeId) => Boolean(findUpstreamDeferNode(targetNodeId));
  const resolveKnownStringOutput = (nodeId, pinId, seen = new Set()) => {
    const source = nodeById.get(nodeId);
    const key = `${nodeId}:${pinId}`;
    if (!source || seen.has(key)) return undefined;
    const nextSeen = new Set(seen).add(key);
    if (source.type === 'variable_get' && pinId === 'value') return initialVariableValue(variableById.get(source.data?.variableId));
    if (source.type === 'variable_create' && pinId === 'value') return initialVariableValue(variableById.get(`nodevar_${source.id}`));
    if (source.type === 'function_input') {
      const argument = getFunctionInputArguments(source).find((item) => item.legacy ? pinId === 'value' : functionArgumentPinId(item) === pinId);
      if (argument) return argument.defaultValue ?? '';
    }
    if (['value_text', 'value_number', 'value_boolean'].includes(source.type) && pinId === 'value') {
      const fallback = source.data?.value ?? (source.type === 'value_text' ? 'Hello World' : source.type === 'value_boolean');
      const wire = findInputWire(source.id, 'value');
      return wire ? resolveKnownStringOutput(wire.sourceNodeId, wire.sourcePinId, nextSeen) : fallback;
    }
    if (source.type === 'format_text' && pinId === 'text') {
      return renderTextTemplate(source.data?.template, (name) => {
        const variable = graphVariables.find((item) => item.name?.toLowerCase() === name.toLowerCase()) || projectVariables.find((item) => item.name?.toLowerCase() === name.toLowerCase());
        if (variable) return initialVariableValue(variable);
        const slotWire = findInputWire(source.id, `slot_${name}`);
        const linked = slotWire ? resolveKnownStringOutput(slotWire.sourceNodeId, slotWire.sourcePinId, nextSeen) : undefined;
        if (linked !== undefined) return linked;
        return undefined;
      }, []);
    }
    return undefined;
  };
  const resolveKnownStringInput = (target, pinId, fallback = '') => {
    const wire = findInputWire(target.id, pinId);
    if (!wire) return String(fallback ?? '');
    const value = resolveKnownStringOutput(wire.sourceNodeId, wire.sourcePinId);
    return value === undefined ? undefined : String(value ?? '');
  };
  const validateComponentsV2Layout = (layout, label, targetNode = null) => {
    const errorIssues = [];
    const warningIssues = [];
    let componentCount = 0;
    let textLength = 0;
    const visit = (items, parent = 'message') => {
      for (const [index, item] of (Array.isArray(items) ? items : []).entries()) {
        componentCount += 1;
        const location = `${parent} block ${index + 1}`;
        if (item?.type === 'text_display') {
          const text = String(item.content || '');
          textLength += text.length;
          if (!text.trim()) errorIssues.push(`${location} needs text.`);
          if (!/\{\{([^{}]*)\}\}/.test(text) && text.length > 4000) warningIssues.push(`${location} exceeds 4,000 characters.`);
        } else if (item?.type === 'section') {
          const texts = Array.isArray(item.texts) ? item.texts : [];
          componentCount += texts.length + (item.accessory ? 1 : 0);
          textLength += texts.reduce((total, text) => total + String(text || '').length, 0);
          if (texts.length < 1 || texts.length > 3 || texts.some((text) => !String(text || '').trim())) errorIssues.push(`${location} needs 1 to 3 nonempty text blocks.`);
          if (!['button', 'thumbnail'].includes(item.accessory?.type)) errorIssues.push(`${location} needs a button or thumbnail accessory.`);
          if (item.accessory?.type === 'thumbnail' && !String(item.accessory.url || '').trim()) errorIssues.push(`${location} thumbnail needs an image URL.`);
          if (item.accessory?.type === 'thumbnail' && !/\{\{([^{}]*)\}\}/.test(String(item.accessory.description || '')) && String(item.accessory.description || '').length > 1024) warningIssues.push(`${location} thumbnail alt text exceeds 1,024 characters.`);
          if (item.accessory?.type === 'thumbnail' && String(item.accessory.url || '').length > 2048) errorIssues.push(`${location} thumbnail URL exceeds 2,048 characters.`);
          if (item.accessory?.type === 'button' && item.accessory.style === 'link' && !/^https?:\/\//i.test(String(item.accessory.url || ''))) errorIssues.push(`${location} link button needs an HTTP or HTTPS URL.`);
          if (item.accessory?.type === 'button' && item.accessory.style !== 'link' && !String(item.accessory.customId || '').trim()) errorIssues.push(`${location} button needs a custom ID.`);
          if (item.accessory?.type === 'button' && !/\{\{([^{}]*)\}\}/.test(String(item.accessory.label || '')) && String(item.accessory.label || '').length > 80) warningIssues.push(`${location} button label exceeds 80 characters.`);
        } else if (item?.type === 'media_gallery') {
          if (!Array.isArray(item.items) || item.items.length < 1 || item.items.length > 10 || item.items.some((media) => !String(media.url || '').trim())) errorIssues.push(`${location} needs 1 to 10 media URLs.`);
          if ((item.items || []).some((media) => !/\{\{([^{}]*)\}\}/.test(String(media.description || '')) && String(media.description || '').length > 1024)) warningIssues.push(`${location} media descriptions must be 1,024 characters or fewer.`);
          if ((item.items || []).some((media) => String(media.url || '').length > 2048)) errorIssues.push(`${location} media URLs must be 2,048 characters or fewer.`);
        } else if (item?.type === 'file') {
          if (!/^attachment:\/\/[^\s?#]{1,100}$/i.test(String(item.url || ''))) errorIssues.push(`${location} needs an attachment URL.`);
          if (String(item.url || '').length > 2048) errorIssues.push(`${location} attachment URL exceeds 2,048 characters.`);
        } else if (item?.type === 'action_row') {
          const controls = Array.isArray(item.components) ? item.components : [];
          componentCount += controls.length;
          const hasSelect = controls.some((control) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(control.type));
          if (!controls.length || controls.length > 5 || hasSelect && controls.length !== 1) errorIssues.push(`${location} must contain up to 5 buttons or one select menu.`);
          if (controls.some((control) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(control.type) ? !String(control.customId || '').trim() : !String(control.label || '').trim() || (control.style === 'link' ? !/^https?:\/\//i.test(String(control.url || '')) : !String(control.customId || '').trim()))) errorIssues.push(`${location} controls need valid labels, custom IDs, or link URLs.`);
        } else if (item?.type === 'container') {
          if (!Array.isArray(item.children) || !item.children.length || item.children.length > 10) errorIssues.push(`${location} needs 1 to 10 child blocks.`);
          visit(item.children, location);
        } else if (item?.type !== 'separator') errorIssues.push(`${location} has an unsupported block type.`);
      }
    };
    if (!Array.isArray(layout) || !layout.length) errorIssues.push('Add at least one Components V2 block.');
    visit(layout);
    if (componentCount > 40) errorIssues.push('Components V2 messages support up to 40 components.');
    const hasAnyV2Template = JSON.stringify(layout || '').includes('{{');
    if (!hasAnyV2Template && textLength > 4000) warningIssues.push('Text Display content across the message exceeds 4,000 characters.');
    for (const issue of [...new Set(errorIssues)]) addError(`${label}: ${issue}`, targetNode?.id);
    for (const issue of [...new Set(warningIssues)]) addWarning(`${label}: ${issue}`, targetNode?.id);
  };
  const definitions = new Map(BuiltInNodeDefinitions.map((definition) => [definition.type, definition]));
  const isEventTrigger = (node) => String(node?.type || '').startsWith('event_') || Boolean(definitions.get(node?.type)?.gatewayEvent);
  const execEdges = connections.filter((wire) => {
    const source = nodeById.get(wire.sourceNodeId);
    const target = nodeById.get(wire.targetNodeId);
    return source && target
      && graphPin(source, 'outputs', wire.sourcePinId, variableById, graphLookup, connections)?.type === 'exec'
      && graphPin(target, 'inputs', wire.targetPinId, variableById, graphLookup, connections)?.type === 'exec';
  });
  const execTargets = new Map();
  for (const wire of execEdges) {
    if (!execTargets.has(wire.sourceNodeId)) execTargets.set(wire.sourceNodeId, []);
    execTargets.get(wire.sourceNodeId).push(wire.targetNodeId);
  }
  const walkExec = (startIds, visit = () => {}) => {
    const pending = [...startIds];
    const visited = new Set();
    while (pending.length) {
      const id = pending.pop();
      if (visited.has(id)) continue;
      visited.add(id);
      visit(id);
      pending.push(...(execTargets.get(id) || []));
    }
    return visited;
  };
  if (!isFunction) {
    const eventNodes = nodes.filter((node) => String(node.type).startsWith('event_'));
    const reachableFromEvents = walkExec(eventNodes.map((node) => node.id));
    for (const finding of inspectWebServerResponsePaths(graph, definitions)) addWarning(finding.message, finding.nodeId);
    for (const node of nodes) {
      const definition = definitions.get(node.type);
      if (definition?.inputs?.some((pin) => pin.type === 'exec') && !isEventTrigger(node) && !reachableFromEvents.has(node.id)) {
        warnings.push(`${node.label || definition.label || node.type}: unreachable from every event node.`);
      }
    }

    for (const node of nodes.filter((item) => item.type === 'repeat_while')) {
      const conditionConnected = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'condition');
      if (!conditionConnected && node.data?.condition !== false) warnings.push(`${node.label || 'Repeat While'}: the condition is always true, so this loop has no clear exit.`);
    }

    let sccIndex = 0;
    const sccStack = [];
    const sccIndices = new Map();
    const sccLowLinks = new Map();
    const sccOnStack = new Set();
    const inspectExecScc = (id) => {
      sccIndices.set(id, sccIndex);
      sccLowLinks.set(id, sccIndex++);
      sccStack.push(id);
      sccOnStack.add(id);
      for (const next of execTargets.get(id) || []) {
        if (!sccIndices.has(next)) {
          inspectExecScc(next);
          sccLowLinks.set(id, Math.min(sccLowLinks.get(id), sccLowLinks.get(next)));
        } else if (sccOnStack.has(next)) sccLowLinks.set(id, Math.min(sccLowLinks.get(id), sccIndices.get(next)));
      }
      if (sccLowLinks.get(id) !== sccIndices.get(id)) return;
      const component = new Set();
      let member;
      do {
        member = sccStack.pop();
        sccOnStack.delete(member);
        component.add(member);
      } while (member !== id);
      const cyclic = component.size > 1 || (execTargets.get(id) || []).includes(id);
      if (!cyclic) return;
      const hasExit = [...component].some((nodeId) => {
        const node = nodeById.get(nodeId);
        if (['repeat_while', 'loop_count'].includes(node?.type)) return true;
        const outputIds = node?.type === 'branch_if' ? ['true_exec', 'false_exec']
          : node?.type === 'wait_until_condition' ? ['ready_exec', 'timeout_exec'] : [];
        if (!outputIds.length) return false;
        const wires = connections.filter((wire) => wire.sourceNodeId === nodeId && outputIds.includes(wire.sourcePinId));
        return wires.some((wire) => component.has(wire.targetNodeId))
          && (wires.some((wire) => !component.has(wire.targetNodeId)) || wires.length < outputIds.length);
      });
      if (!hasExit) {
        const node = nodeById.get(id);
        warnings.push(`${node?.label || definitions.get(node?.type)?.label || 'Execution graph'}: this execution cycle has no clear exit branch; the runtime safety limit will stop it.`);
      }
    };
    for (const node of nodes) if (!sccIndices.has(node.id)) inspectExecScc(node.id);

    const ackTypes = new Set(['action_defer_reply', 'action_defer_update', 'action_reply_interaction']);
    const ackNodes = nodes.filter((node) => ackTypes.has(node.type));
    for (const source of ackNodes) {
      const reachable = walkExec(execTargets.get(source.id) || []);
      for (const target of ackNodes) {
        if (source.id === target.id || !reachable.has(target.id)) continue;
        if (['action_defer_reply', 'action_defer_update'].includes(source.type) && target.type === 'action_reply_interaction') continue;
        warnings.push(`${target.label || definitions.get(target.type)?.label || 'Interaction action'}: may acknowledge the same interaction more than once along one execution path.`);
      }
    }

    const reachableJoins = (startNodeId) => [...walkExec([startNodeId])].filter((id) => nodeById.get(id)?.type === 'parallel_join');
    for (const node of nodes.filter((item) => item.type === 'parallel')) {
      const branchReachability = ['branch_a_exec', 'branch_b_exec'].map((pinId) => {
        const branchWire = connections.find((wire) => wire.sourceNodeId === node.id && wire.sourcePinId === pinId);
        return branchWire ? reachableJoins(branchWire.targetNodeId) : [];
      });
      if (branchReachability.every((joins) => joins.length) && !branchReachability[0].some((joinId) => branchReachability[1].includes(joinId))) {
        warnings.push(`${node.label || 'Parallel'}: its two branches do not reach a common Join node.`);
      } else if (branchReachability.some((joins) => !joins.length) && ['branch_a_exec', 'branch_b_exec'].every((pinId) => connections.some((wire) => wire.sourceNodeId === node.id && wire.sourcePinId === pinId))) {
        warnings.push(`${node.label || 'Parallel'}: at least one branch cannot reach a Join node.`);
      }
      const branchAcknowledgements = ['branch_a_exec', 'branch_b_exec'].map((pinId) => {
        const branchWire = connections.find((wire) => wire.sourceNodeId === node.id && wire.sourcePinId === pinId);
        return branchWire ? [...walkExec([branchWire.targetNodeId])].filter((id) => ackTypes.has(nodeById.get(id)?.type)) : [];
      });
      if (branchAcknowledgements.every((acknowledgements) => acknowledgements.length)) {
        warnings.push(`${node.label || 'Parallel'}: both concurrent branches may acknowledge the same interaction. Acknowledge once, then edit the deferred response after Join.`);
      }
    }
  } else {
    const entryNode = functionInputs[0];
    const reachableFromEntry = entryNode ? walkExec([entryNode.id]) : new Set();
    for (const node of nodes) {
      if (String(node.type).startsWith('action_') && !reachableFromEntry.has(node.id)) {
        warnings.push(`${node.label || definitions.get(node.type)?.label || node.type}: unreachable from the Function Input execution entry.`);
      }
    }
  }
  if (nodeIds.size !== nodes.length) errors.push('Node IDs must be unique.');
  const hasActionNode = nodes.some((node) => String(node.type).startsWith('action_'));
  if (isFunction && !functionInputs.length) errors.push('Add one Function Input node to provide this function’s entry point.');
  if (isFunction && functionInputs.length > 1) errors.push('A function graph can have only one Function Input node. Add arguments to that node instead.');
  const functionReturns = nodes.filter((node) => node.type === 'function_return');
  if (isFunction && functionReturns.length > 1) errors.push('A function graph can have only one Return Value node. Add multiple outputs to that node instead.');
  if (isFunction && functionReturns.length === 1) {
    const returnValues = getFunctionReturnValues(functionReturns[0]);
    const returnNames = new Set();
    const returnIds = new Set();
    if (!returnValues.length) errors.push('Return Value must have at least one output.');
    if (returnValues.length > 50) errors.push('Return Value can have at most 50 outputs.');
    for (const returned of returnValues) {
      const name = String(returned.name || '');
      if (!name) errors.push('Function return outputs must have a name.');
      else if (returnNames.has(name.trim().toLowerCase())) errors.push(`Function return output “${name}” is duplicated. Output names must be unique.`);
      else if (['func.success', 'func.error'].includes(name.trim().toLowerCase())) errors.push(`Function return output “${name}” is reserved for the RETURN node.`);
      else if (!/^(?=.{1,32}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(name)) errors.push(`Function return output “${name}” must use 1–32 letters, numbers, underscores, or hyphens, and cannot contain spaces.`);
      returnNames.add(name.trim().toLowerCase());
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(returned.returnId) || returnIds.has(returned.returnId)) errors.push(`Function return output “${name || 'Output'}” has an invalid or duplicate ID.`);
      returnIds.add(returned.returnId);
      if (!FUNCTION_ARGUMENT_VALUE_TYPES.includes(returned.valueType)) errors.push(`Function return output “${name || 'Output'}” has an unsupported value type.`);
    }
  }
  const hasFunctionEffect = nodes.some((node) => String(node.type).startsWith('action_'))
    || nodes.some((node) => node.type === 'function_call' && functionGraphHasEffects(graphLookup?.get(node.data?.graphId), graphLookup));
  const hasExecFunctionReturn = nodes.some((node) => node.type === 'function_return_exec');
  if (isFunction && !nodes.some((node) => node.type === 'function_return') && !hasExecFunctionReturn && !hasFunctionEffect) errors.push('Add a Return Value node, a RETURN node, or a Discord action to give this function a result or an effect.');
  if (isFunction && hasExecFunctionReturn) {
    const returnsFrom = (nodeId, visited = new Set()) => {
      if (visited.has(nodeId)) return new Set();
      const node = nodeById.get(nodeId);
      if (!node) return new Set();
      if (node.type === 'function_return_exec') return new Set([node.id]);
      const nextVisited = new Set(visited).add(nodeId);
      const execPins = (definitions.get(node.type)?.outputs || []).filter((pin) => pin.type === 'exec');
      let best = new Set();
      for (const pin of execPins) {
        const found = new Set();
        for (const wire of connections.filter((item) => item.sourceNodeId === nodeId && item.sourcePinId === pin.id)) {
          for (const id of returnsFrom(wire.targetNodeId, nextVisited)) found.add(id);
        }
        if (found.size > best.size) best = found;
      }
      return best;
    };
    for (const source of nodes) {
      const execPins = (definitions.get(source.type)?.outputs || []).filter((pin) => pin.type === 'exec');
      for (const pin of execPins) {
        const wires = connections.filter((wire) => wire.sourceNodeId === source.id && wire.sourcePinId === pin.id);
        if (wires.length < 2) continue;
        const reachable = new Set(wires.flatMap((wire) => [...returnsFrom(wire.targetNodeId)]));
        if (reachable.size > 1) addWarning(`${source.label || definitions.get(source.type)?.label || source.type}: this execution output can reach multiple RETURN nodes, so the returned result may depend on execution order.`, source.id);
      }
    }
  }
  if (isFunction) {
    const inputNames = new Set();
    const inputIds = new Set();
    for (const parameter of functionArguments) {
      const name = String(parameter.name || '').trim();
      if (!name) errors.push(`${parameter.label || 'Function Input'}: give this input a name.`);
      else if (inputNames.has(name.toLowerCase())) errors.push(`Function input “${name}” is duplicated. Input names must be unique.`);
      inputNames.add(name.toLowerCase());
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(parameter.paramId) || inputIds.has(parameter.paramId)) errors.push(`Function input “${name || 'Input'}” has an invalid or duplicate argument ID.`);
      inputIds.add(parameter.paramId);
      if (!FUNCTION_ARGUMENT_VALUE_TYPES.includes(parameter.valueType)) errors.push(`Function input “${name || 'Input'}” has an unsupported value type.`);
    }
  }
  if (isFunction && nodes.some(isEventTrigger)) errors.push('Function graphs cannot contain event trigger nodes.');
    if (graphLookup && hasFunctionCycle(graph, graphLookup)) errors.push('Graphs cannot call themselves, directly or indirectly.');
  const hasEventNode = nodes.some(isEventTrigger);
  if (!isFunction && !hasEventNode && hasActionNode) warnings.push('This graph has Discord actions but no event node to run them.');
  if (!isFunction && hasEventNode && !hasActionNode) warnings.push('This graph has no action nodes.');
  const privilegedEventIntents = new Set(nodes.flatMap((node) => definitions.get(node.type)?.gatewayIntents || [])
    .map(normalizeGatewayIntentName)
    .filter((intent) => GatewayIntentCatalog[intent]?.privileged));
  const disabledPrivilegedIntents = [...privilegedEventIntents].filter((intent) => intentSummary?.some((item) => item.key === intent && item.portalEnabled === false));
  if (disabledPrivilegedIntents.length) warnings.push(`Enable ${disabledPrivilegedIntents.map((intent) => GatewayIntentCatalog[intent]?.label || intent).join(' and ')} intent${disabledPrivilegedIntents.length > 1 ? 's' : ''} in the Discord Developer Portal, then reconnect the gateway.`);

  const hasConfiguredEmbed = (node) => {
    const blocks = Array.isArray(node.data?.blocks) ? node.data.blocks : null;
    const hasValue = (block, key) => Boolean(String(block?.[key] ?? '').trim())
      || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === `block_${block?.id}_${key}`);
    if (blocks) return blocks.some((block) => {
      if (block?.type === 'title' || block?.type === 'description') return hasValue(block, 'value');
      if (block?.type === 'field') return hasValue(block, 'name') && hasValue(block, 'value');
      if (block?.type === 'image' || block?.type === 'thumbnail') return hasValue(block, 'url');
      if (block?.type === 'author') return hasValue(block, 'name');
      if (block?.type === 'footer') return hasValue(block, 'text');
      return false;
    });
    return Boolean(node.data?.title || node.data?.description || node.data?.image_url || node.data?.thumbnail_url
      || node.data?.author_name || node.data?.footer_text
      || (Array.isArray(node.data?.fields) && node.data.fields.some((field) => field?.name && field?.value)));
  };

  const slashCommandNames = new Set();
  const contextCommandKeys = new Set();
  const webServerPorts = new Map();
  const webServerRouteKeys = new Map();
  const webServerRoutePaths = [];
  const webServerFilePaths = [];
  const canonicalWebRoutePath = (routePath) => routePath.split('/').map((segment) => segment.startsWith(':') ? ':' : segment).join('/');
  const webRouteMatchesPath = (routePattern, concretePath) => {
    const patternSegments = routePattern.split('/');
    const pathSegments = concretePath.split('/');
    return patternSegments.length === pathSegments.length && patternSegments.every((segment, index) => segment.startsWith(':') || segment === pathSegments[index]);
  };
  for (const node of nodes) {
    if (node.data && typeof node.data === 'object') {
      for (const [key, value] of Object.entries(node.data)) {
        if (typeof value === 'string' && value.includes('{{')) {
          const syntaxError = validateTemplateSyntax(value);
          if (syntaxError) {
            addWarning(`${node.label || definitions.get(node.type)?.label || node.type}: ${syntaxError}`, node.id);
          }
          for (const match of value.matchAll(/\{\{\s*env:([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/gi)) {
            if (!isTemplateEnvironmentNameAllowed(match[1])) addWarning(`${node.label || definitions.get(node.type)?.label || node.type}: ${match[1]} is a reserved workspace variable and is not available to templates.`, node.id);
          }
        }
      }
    }
    if (!definitions.has(node.type)) addError(`${node.label || node.type}: node type is unavailable.`, node.id);
    if (node.type === 'data_regex') {
      const patternConnected = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'pattern');
      const flagsConnected = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'flags');
      if (!patternConnected) {
        const pattern = String(node.data?.pattern ?? '');
        if (!pattern) addWarning(`${node.label || 'Regular Expression'}: enter a pattern. An empty pattern matches every position.`, node.id);
        else {
          const issue = validateRegexConfiguration(pattern, '');
          if (issue) addWarning(`${node.label || 'Regular Expression'}: ${issue}`, node.id);
          else {
            const risk = regexRiskWarning(pattern);
            if (risk) addWarning(`${node.label || 'Regular Expression'}: ${risk}`, node.id);
          }
        }
      }
      if (!flagsConnected) {
        const flagsIssue = validateRegexConfiguration('', node.data?.flags);
        if (flagsIssue) addWarning(`${node.label || 'Regular Expression'}: ${flagsIssue}`, node.id);
      }
    }
    if (node.type === 'action_web_server_start') {
      const port = Number(node.data?.port ?? 3001);
      const host = String(node.data?.host ?? '127.0.0.1').trim() || '127.0.0.1';
      const routePath = String(node.data?.path ?? '/');
      const method = String(node.data?.method ?? 'GET').toUpperCase();
      const status = Number(node.data?.status ?? 200);
      const contentType = String(node.data?.content_type ?? 'text/html; charset=utf-8');
      if (!Number.isInteger(port) || port < 0 || port > 65535) addError('Start Web Server: port must be an integer from 0 to 65535.', node.id);
      else if (port === 0) addWarning('Start Web Server: port 0 selects an automatic port. Use the Active Port output when sharing the address.', node.id);
      else if (port < 1024) addWarning('Start Web Server: ports below 1024 may require elevated permissions.', node.id);
      if (!routePath.startsWith('/') || routePath.includes('?') || routePath.includes('#') || routePath.length > 512) addError('Start Web Server: route path must start with / and cannot include a query or fragment.', node.id);
      if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) addError('Start Web Server: choose GET, HEAD, POST, PUT, PATCH, DELETE, or OPTIONS.', node.id);
      if (!Number.isInteger(status) || status < 200 || status > 599) addError('Start Web Server: response status must be an integer from 200 to 599.', node.id);
      if (!contentType || contentType.length > 128 || /[\r\n]/.test(contentType)) addError('Start Web Server: content type is invalid.', node.id);
      const serverHostIsLoopback = /^(?:localhost|127(?:\.\d{1,3}){3}|::1)$/i.test(host.trim());
      if (!serverHostIsLoopback) addWarning('Start Web Server: this non-loopback host may accept connections from other devices reachable on the network.', node.id);
      if (port > 0 && Number.isInteger(port)) {
        const key = `${host}:${port}`;
        if (webServerPorts.has(key)) addWarning(`Start Web Server: another server node in this graph also uses ${key}; only one can claim the port.`, node.id);
        else webServerPorts.set(key, node.id);
      }
      const template = String(node.data?.template ?? '');
      const checkEjs = (source, location) => {
        if (/<%(?![=#-]|%)/.test(source)) addError(`Start Web Server: ${location} contains an executable EJS tag. Use <%= value %> for data lookups.`, node.id);
        if (/<%-/.test(source)) addError(`Start Web Server: ${location} uses unescaped EJS output, which is disabled. Use <%= value %> for escaped output.`, node.id);
        if (/<%[=-]\s*(?:process|global|globalThis|require|module|constructor|prototype|__proto__|env)(?:\b|\s*\.)/i.test(source)) addError(`Start Web Server: ${location} refers to a blocked runtime property.`, node.id);
      };
      checkEjs(template, 'the response template');
      try {
        const routes = JSON.parse(String(node.data?.routes_json || '[]'));
        if (!Array.isArray(routes) || routes.length > 100) addError('Start Web Server: Routes must be a JSON array with no more than 100 entries.', node.id);
        else {
          const routeKeys = new Set();
          for (const [index, route] of routes.entries()) {
          if (!route || typeof route !== 'object' || Array.isArray(route)) addError(`Start Web Server: route ${index + 1} must be a JSON object.`, node.id);
          else {
            if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(String(route.method || 'GET').toUpperCase())) addError(`Start Web Server: route ${index + 1} uses an unsupported method.`, node.id);
            const routePath = String(route.path || '/');
            if (!routePath.startsWith('/') || routePath.length > 512 || routePath.includes('?') || routePath.includes('#') || routePath.includes('\\') || /[\u0000-\u0020\u007f]/.test(routePath) || routePath.split('/').some((part) => part === '.' || part === '..')) addError(`Start Web Server: route ${index + 1} has an invalid path.`, node.id);
            const routeMethod = String(route.method || 'GET').toUpperCase();
            const key = `${routeMethod}:${canonicalWebRoutePath(routePath)}`;
            if (routeKeys.has(key)) addError(`Start Web Server: route ${key} is defined more than once.`, node.id);
            routeKeys.add(key);
            webServerRoutePaths.push({ serverId: node.id, method: routeMethod, path: routePath, nodeId: node.id });
            const routeStatus = Number(route.status ?? 200);
            if (!Number.isInteger(routeStatus) || routeStatus < 200 || routeStatus > 599) addError(`Start Web Server: route ${index + 1} has an invalid response status.`, node.id);
            if (route.ejs === true || route.template === true || routePath.toLowerCase().endsWith('.ejs') || /<%/.test(JSON.stringify(route.body ?? ''))) checkEjs(JSON.stringify(route.body ?? ''), `route ${index + 1}`);
          }
          }
        }
      } catch { addError('Start Web Server: Routes must contain valid JSON.', node.id); }
      try {
        const files = JSON.parse(String(node.data?.files_json || '{}'));
        if (!files || typeof files !== 'object' || Array.isArray(files) || Object.keys(files).length > 100) addError('Start Web Server: Static Files must be a JSON object with no more than 100 entries.', node.id);
        else for (const [filePath, file] of Object.entries(files)) {
          if (!filePath.startsWith('/') || filePath.length > 512 || filePath.includes('?') || filePath.includes('#') || filePath.includes('\\') || /[\u0000-\u0020\u007f]/.test(filePath) || filePath.split('/').some((part) => part === '.' || part === '..')) addError(`Start Web Server: static file path ${filePath} is invalid.`, node.id);
          if (webServerRoutePaths.some((route) => route.serverId === node.id && ['GET', 'HEAD'].includes(route.method) && webRouteMatchesPath(route.path, filePath))) addError(`Start Web Server: static file path ${filePath} is shadowed by a route.`, node.id);
          webServerFilePaths.push({ serverId: node.id, path: filePath, nodeId: node.id });
          const descriptor = typeof file === 'string' ? { body: file } : file;
          if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) addError(`Start Web Server: static file ${filePath} must be text or a JSON object.`, node.id);
          else {
            if (descriptor.asset !== undefined && (typeof descriptor.asset !== 'string' || !descriptor.asset.trim())) addError(`Start Web Server: static file ${filePath} needs a project media filename in asset.`, node.id);
            if (descriptor.asset && (descriptor.body !== undefined || descriptor.content !== undefined)) addError(`Start Web Server: static file ${filePath} cannot set both asset and body content.`, node.id);
            const fileStatus = Number(descriptor.status ?? 200);
            if (!Number.isInteger(fileStatus) || fileStatus < 200 || fileStatus > 599) addError(`Start Web Server: static file ${filePath} has an invalid response status.`, node.id);
            if (descriptor.ejs === true || filePath.toLowerCase().endsWith('.ejs')) checkEjs(JSON.stringify(descriptor.body ?? descriptor.content ?? ''), `static file ${filePath}`);
          }
        }
      } catch { addError('Start Web Server: Static Files must contain valid JSON.', node.id); }
    }
    if (['action_web_server_route', 'action_web_server_response', 'action_web_server_static_file', 'action_web_server_stop_one', 'event_web_server_request'].includes(node.type)) {
      const requestIdWire = node.type === 'action_web_server_response'
        ? connections.find((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'request_id')
        : null;
      const requestEventNode = requestIdWire && nodes.find((item) => item.id === requestIdWire.sourceNodeId && item.type === 'event_web_server_request');
      const serverWire = requestEventNode
        ? connections.find((connection) => connection.targetNodeId === requestEventNode.id && connection.targetPinId === 'web_server_id')
        : connections.find((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'web_server_id');
      const serverSource = serverWire && nodes.find((item) => item.id === serverWire.sourceNodeId);
      const serverId = serverWire && serverSource?.type === 'action_web_server_start' && serverWire.sourcePinId === 'web_server_id'
        ? serverSource.id
        : String(node.data?.web_server_id || '').trim();
      const serverNode = nodes.find((item) => item.id === serverId && item.type === 'action_web_server_start');
      const serverHostValue = String(serverNode?.data?.host || '127.0.0.1');
      const serverHostIsDynamic = serverNode && (connections.some((connection) => connection.targetNodeId === serverNode.id && connection.targetPinId === 'host') || serverHostValue.includes('{{'));
      const serverMayBePublic = serverHostIsDynamic || !/^(?:localhost|127(?:\.\d{1,3}){3}|::1)$/i.test(serverHostValue.trim());
      if (!serverId) addError(`${definitions.get(node.type)?.label || 'Web Server'}: connect or select a Start Web Server node.`, node.id);
      else if (!serverNode) addWarning(`${definitions.get(node.type)?.label || 'Web Server'}: the selected server is not in this graph.`, node.id);
      if (serverWire && (!serverSource || serverSource.type !== 'action_web_server_start' || serverWire.sourcePinId !== 'web_server_id')) {
        addError(`${definitions.get(node.type)?.label || 'Web Server'}: Server ID must come from a Start Web Server node.`, node.id);
      }
      if (serverNode && ['action_web_server_route', 'action_web_server_static_file'].includes(node.type) && !hasUpstreamExecPath(node.id, serverNode.id)) {
        addWarning(`${definitions.get(node.type)?.label || 'Web Server'}: connect Exec after the selected Start Web Server so this route is registered when it starts.`, node.id);
      }
      if (node.type === 'action_web_server_route') {
        const method = String(node.data?.method || 'GET').toUpperCase();
        const routePath = String(node.data?.path || '/');
        const status = Number(node.data?.status ?? 200);
        const contentType = String(node.data?.content_type || 'application/json; charset=utf-8');
        const authToken = String(node.data?.auth_token || '').trim();
        const hasAuthTokenConnection = connections.some((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'auth_token');
        if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) addError('Add Web Route: choose GET, HEAD, POST, PUT, PATCH, DELETE, or OPTIONS.', node.id);
        if (!routePath.startsWith('/') || routePath.length > 512 || routePath.includes('?') || routePath.includes('#') || routePath.includes('\\') || /[\u0000-\u0020\u007f]/.test(routePath) || routePath.split('/').some((part) => part === '.' || part === '..' || part.includes(':') && !/^:[A-Za-z_][A-Za-z0-9_]*$/.test(part))) addError('Add Web Route: path must start with / and use valid named parameters such as /users/:userId.', node.id);
        if (!Number.isInteger(status) || status < 200 || status > 599) addError('Add Web Route: response status must be an integer from 200 to 599.', node.id);
        if (!contentType || contentType.length > 128 || /[\r\n]/.test(contentType)) addError('Add Web Route: response content type is invalid.', node.id);
        checkWebResponseHeaders(node.data?.headers_json, 'Add Web Route', node);
        const responseTemplate = String(node.data?.response || '');
        if (/<%(?![=#-]|%)/.test(responseTemplate)) addError('Add Web Route: executable EJS is disabled. Use <%= value %> for data lookups.', node.id);
        if (/<%-/.test(responseTemplate)) addError('Add Web Route: unescaped EJS output is disabled. Use <%= value %> for escaped output.', node.id);
        if (new TextEncoder().encode(responseTemplate).length > 256 * 1024) addError('Add Web Route: response template exceeds 256 KB.', node.id);
        if (!authToken && !hasAuthTokenConnection && serverMayBePublic) addWarning('Add Web Route: this unauthenticated route may be reachable from the network. Add a Bearer Token or bind to 127.0.0.1.', node.id);
        if (serverId && routePath.startsWith('/')) {
          const key = `${serverId}:${method}:${canonicalWebRoutePath(routePath)}`;
          const shadowsFile = ['GET', 'HEAD'].includes(method) && webServerFilePaths.some((file) => file.serverId === serverId && webRouteMatchesPath(routePath, file.path));
          const duplicatePattern = webServerRoutePaths.some((route) => route.serverId === serverId && route.method === method && canonicalWebRoutePath(route.path) === canonicalWebRoutePath(routePath));
          if (shadowsFile) addError(`Add Web Route: ${method} ${routePath} shadows a static file on this server.`, node.id);
          else if (webServerRouteKeys.has(key) || duplicatePattern) addError(`Add Web Route: ${method} ${routePath} is already registered on this server.`, node.id);
          else {
            webServerRouteKeys.set(key, node.id);
            webServerRoutePaths.push({ serverId, method, path: routePath, nodeId: node.id });
          }
        }
      } else if (node.type === 'event_web_server_request') {
        const method = String(node.data?.method || 'GET').toUpperCase();
        const routePath = String(node.data?.path || '/');
        const authToken = String(node.data?.auth_token || '').trim();
        if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) addError('On Web Request: choose GET, HEAD, POST, PUT, PATCH, DELETE, or OPTIONS.', node.id);
        if (!routePath.startsWith('/') || routePath.length > 512 || routePath.includes('?') || routePath.includes('#') || routePath.includes('\\') || /[\u0000-\u0020\u007f]/.test(routePath) || routePath.split('/').some((part) => part === '.' || part === '..' || part.includes(':') && !/^:[A-Za-z_][A-Za-z0-9_]*$/.test(part))) addError('On Web Request: path must start with / and use valid named parameters such as /items/:itemId.', node.id);
        const parameterNames = routePath.split('/').filter((part) => part.startsWith(':'));
        if (new Set(parameterNames).size !== parameterNames.length) addError('On Web Request: parameter names must be unique within the path.', node.id);
        const hasAuthTokenConnection = connections.some((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'auth_token');
        if (!authToken && !hasAuthTokenConnection && serverMayBePublic) addWarning('On Web Request: this unauthenticated route may be reachable from the network. Add a Bearer Token or bind to 127.0.0.1.', node.id);
        if (serverId && routePath.startsWith('/')) {
          const key = `${serverId}:${method}:${canonicalWebRoutePath(routePath)}`;
          const shadowsFile = ['GET', 'HEAD'].includes(method) && webServerFilePaths.some((file) => file.serverId === serverId && webRouteMatchesPath(routePath, file.path));
          const duplicatePattern = webServerRoutePaths.some((route) => route.serverId === serverId && route.method === method && canonicalWebRoutePath(route.path) === canonicalWebRoutePath(routePath));
          if (shadowsFile) addError(`On Web Request: ${method} ${routePath} shadows a static file on this server.`, node.id);
          else if (webServerRouteKeys.has(key) || duplicatePattern) addError(`On Web Request: ${method} ${routePath} is already registered on this server.`, node.id);
          else {
            webServerRouteKeys.set(key, node.id);
            webServerRoutePaths.push({ serverId, method, path: routePath, nodeId: node.id });
          }
        }
      } else if (node.type === 'action_web_server_response') {
        const requestWire = connections.find((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'request_id');
        const requestSource = requestWire && nodes.find((item) => item.id === requestWire.sourceNodeId);
        if (!requestSource || requestSource.type !== 'event_web_server_request' || requestWire.sourcePinId !== 'request_id') addError('Respond to Web Request: connect Request ID from On Web Request.', node.id);
        const status = Number(node.data?.status ?? 200);
        const contentType = String(node.data?.content_type || 'application/json; charset=utf-8');
        if (!Number.isInteger(status) || status < 200 || status > 599) addError('Respond to Web Request: status must be an integer from 200 to 599.', node.id);
        if (!contentType || contentType.length > 128 || /[\r\n]/.test(contentType)) addError('Respond to Web Request: content type is invalid.', node.id);
        if (node.data?.body && typeof node.data.body === 'object' && !/^application\/(?:[a-z0-9.+-]+\+)?json(?:\s*;|$)/i.test(contentType.trim())) addError('Respond to Web Request: object bodies must use an application/json content type.', node.id);
        checkWebResponseHeaders(node.data?.headers_json, 'Respond to Web Request', node);
        if (typeof node.data?.body === 'string' && new TextEncoder().encode(node.data.body).length > 20 * 1024 * 1024) addError('Respond to Web Request: body exceeds 20 MB.', node.id);
      } else if (node.type === 'action_web_server_static_file') {
        const routePath = String(node.data?.path || '/');
        const asset = String(node.data?.asset || '').trim();
        const hasAssetConnection = connections.some((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'asset');
        const authToken = String(node.data?.auth_token || '').trim();
        const hasAuthTokenConnection = connections.some((connection) => connection.targetNodeId === node.id && connection.targetPinId === 'auth_token');
        const status = Number(node.data?.status ?? 200);
        if (!routePath.startsWith('/') || routePath.length > 512 || routePath.includes('?') || routePath.includes('#') || routePath.includes('\\') || /[\u0000-\u0020\u007f]/.test(routePath) || routePath.split('/').some((part) => part === '.' || part === '..')) addError('Serve Web File: URL path is invalid.', node.id);
        if (!asset && !hasAssetConnection) addError('Serve Web File: choose an uploaded project media file.', node.id);
        if (!Number.isInteger(status) || status < 200 || status > 599) addError('Serve Web File: response status must be an integer from 200 to 599.', node.id);
        const contentType = String(node.data?.content_type || '').trim();
        if (contentType.length > 128 || /[\r\n]/.test(contentType)) addError('Serve Web File: content type override is invalid.', node.id);
        checkWebResponseHeaders(node.data?.headers_json, 'Serve Web File', node);
        if (!authToken && !hasAuthTokenConnection && serverMayBePublic) addWarning('Serve Web File: this unauthenticated file may be reachable from the network. Add a Bearer Token or bind to 127.0.0.1.', node.id);
        if (serverId && routePath.startsWith('/')) {
          const shadowsRoute = webServerRoutePaths.some((route) => route.serverId === serverId && ['GET', 'HEAD'].includes(route.method) && webRouteMatchesPath(route.path, routePath));
          if (shadowsRoute) addError(`Serve Web File: ${routePath} is shadowed by a route on this server.`, node.id);
          else webServerFilePaths.push({ serverId, path: routePath, nodeId: node.id });
          for (const method of ['GET', 'HEAD']) {
            const key = `${serverId}:${method}:${routePath}`;
            if (webServerRouteKeys.has(key)) addError(`Serve Web File: ${routePath} conflicts with another route on this server.`, node.id);
            else webServerRouteKeys.set(key, node.id);
          }
        }
      }
    }
    if (node.type === 'parallel') {
      const branchPins = (definitions.get(node.type)?.outputs || []).filter((pin) => pin.id.startsWith('branch_'));
      const activeBranchPins = new Set(branchPins.map((p) => p.id));
      for (const wire of connections.filter((w) => w.sourceNodeId === node.id && w.sourcePinId.startsWith('branch_'))) {
        activeBranchPins.add(wire.sourcePinId);
      }
      for (const pinId of activeBranchPins) {
        const count = connections.filter((wire) => wire.sourceNodeId === node.id && wire.sourcePinId === pinId).length;
        if (count !== 1) addError(`${node.label || 'Parallel'}: connect exactly one execution wire to ${pinId === 'branch_a_exec' ? 'Branch 1' : pinId === 'branch_b_exec' ? 'Branch 2' : pinId}.`, node.id);
      }
    }
    if (node.type === 'parallel_join') {
      const incoming = connections.filter((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'exec');
      const count = incoming.length;
      if (count < 2) addError(`${node.label || 'Join'}: connect all parallel branches to this node.`, node.id);
      else if (incoming.some((wire) => nodeById.get(wire.sourceNodeId)?.type === 'branch_if')) addError(`${node.label || 'Join'}: Join is only for Parallel branches. Connect If/Else paths directly to the same action node instead.`, node.id);
    }
    if (node.type === 'event_slash_command') {
      const name = String(node.data?.commandName ?? '');
      const description = String(node.data?.description ?? '').trim();
      if (!/^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u.test(name)) addError(`${node.label || 'Slash Command'}: use a valid 1–32 character Discord command name without /.`, node.id);
      else if (name !== name.toLowerCase()) addError(`${node.label || 'Slash Command'}: Discord command names must be lowercase.`, node.id);
      if (!description || Array.from(description).length > 100) addError(`${node.label || 'Slash Command'}: description must be 1–100 characters.`, node.id);
      const normalizedName = name.toLowerCase();
      const duplicateInGraph = name && slashCommandNames.has(normalizedName);
      const conflictingGraph = graphLookup && Array.from(graphLookup.values()).find((candidate) => candidate.id !== graph.id
        && (candidate.nodes || []).some((item) => item.type === 'event_slash_command' && String(item.data?.commandName || '').toLowerCase() === normalizedName));
      if (name && (duplicateInGraph || conflictingGraph)) addError(`Slash command /${name} is defined more than once. Names must be unique.`, node.id);
      if (name) slashCommandNames.add(normalizedName);
      for (const issue of validateSlashCommandOptions(node.data?.options || [], normalizedName)) addError(`${node.label || 'Slash Command'}: ${issue}`, node.id);
      for (const { option, path } of flattenSlashParameters(node.data?.options)) {
        if (option.autocomplete && option.dynamicAutocomplete && (!nodes.some((item) => item.type === 'event_slash_autocomplete') || !nodes.some((item) => item.type === 'action_respond_autocomplete'))) {
          addWarning(`/${normalizedName} · ${path.join(' / ')}: add On Command Autocomplete and Respond to Autocomplete to provide graph-generated suggestions.`, node.id);
        }
      }
    }
    if (['event_user_command', 'event_message_command'].includes(node.type)) {
      const isUser = node.type === 'event_user_command';
      const kind = isUser ? 'User command' : 'Message command';
      const commandType = isUser ? 2 : 3;
      const rawName = String(node.data?.commandName ?? '').trim();
      if (!rawName || Array.from(rawName).length > 32) {
        addError(`${node.label || kind}: use a valid 1 to 32 character name for this command.`, node.id);
      }
      const normalizedKey = `${commandType}:${rawName.toLowerCase()}`;
      const duplicateInGraph = rawName && contextCommandKeys.has(normalizedKey);
      const conflictingGraph = graphLookup && Array.from(graphLookup.values()).find((candidate) => candidate.id !== graph.id
        && (candidate.nodes || []).some((item) => item.type === node.type && String(item.data?.commandName || '').trim().toLowerCase() === rawName.toLowerCase()));
      if (rawName && (duplicateInGraph || conflictingGraph)) {
        addError(`${kind} "${rawName}" is defined more than once. Command names of the same type must be unique.`, node.id);
      }
      if (rawName) contextCommandKeys.add(normalizedKey);
    }
    if (node.type === 'action_respond_autocomplete') {
      const hasChoices = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'choices')
        || Array.isArray(node.data?.choices) && node.data.choices.length > 0;
      if (!hasChoices) addWarning(`${node.label || 'Respond to Autocomplete'}: connect an array of suggestion objects with name and value fields.`, node.id);
    }
    if (['variable_get', 'variable_set'].includes(node.type) && !variableById.has(node.data?.variableId)
      && !connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'variable')) addError(`${node.label || node.type}: select a graph variable or connect a Variable socket.`, node.id);
    if (node.type === 'variable_set' && variableById.get(node.data?.variableId)?.readOnly) addError(`${node.label || 'Set Variable'}: attachment variables are read only.`, node.id);
    if (node.type === 'variable_create') {
      const rawName = String(node.data?.name || '').trim();
      const nameWired = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'name');
      if (!rawName && !nameWired) addError(`${node.label || 'Create Variable'}: enter a variable name or connect the Name socket.`, node.id);
      else if (rawName && !rawName.includes('{{') && isReservedTemplateVariableName(rawName)) addError(`${node.label || 'Create Variable'}: names starting with “chezcord” are reserved for the system template namespace.`, node.id);
      else if (rawName && !rawName.includes('{{') && !/^(?=.{1,64}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(rawName)) addError(`${node.label || 'Create Variable'}: variable names must start and end with a letter or number, with letters, numbers, hyphens, or underscores inside.`, node.id);
    }
    if (node.type === 'function_call') {
      const called = graphLookup?.get(node.data?.graphId);
      if (!called) addError(`${node.label || 'Call Graph'}: select a saved graph.`, node.id);
      else {
        if (!called.nodes?.some((item) => ['function_return', 'function_return_exec'].includes(item.type)) && !functionGraphHasEffects(called, graphLookup)) addWarning(`${node.label || 'Call Graph'}: the target graph has no return node, so this node produces no result.`, node.id);
        for (const parameter of getFunctionGraphArguments(called).filter((item) => item.optional === false)) {
          const connected = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === functionArgumentPinId(parameter));
          if (!connected) addError(`${node.label || 'Call Graph'}: connect the required “${parameter.name || 'Input'}” input.`, node.id);
        }
      }
    }
    if (['math_divide', 'math_modulo'].includes(node.type) && !connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'b') && Number(node.data?.b ?? 0) === 0) {
      addWarning(`${node.label || 'Math node'}: B is zero, so the result will be 0 until a non-zero value is connected.`, node.id);
    }
    if (['action_send_message', 'action_edit_message'].includes(node.type)) {
      const isEdit = node.type === 'action_edit_message';
      const label = node.label || (isEdit ? 'Edit Message' : 'Send Message');
      const hasChannel = Boolean(String(node.data?.channel_id ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && (wire.targetPinId === 'channel_id' || wire.targetPinId === 'thread_id'));
      const hasThread = !isEdit && (Boolean(String(node.data?.thread_id ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && (wire.targetPinId === 'thread_id' || wire.sourcePinId === 'thread_id')));
      const hasMessageId = Boolean(String(node.data?.message_id ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'message_id');
      const hasContentWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'content');
      const hasEmbedWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'embed');
      const componentsWire = findInputWire(node.id, 'components');
      const componentsSource = componentsWire && nodeById.get(componentsWire.sourceNodeId);
      const componentsV2 = Boolean(node.data?.componentsV2Enabled || ['build_components', 'modify_components_v2'].includes(componentsSource?.type));
      const hasContent = hasContentWire || (!componentsV2 && Boolean(String(node.data?.content ?? '').trim()));
      const hasEmbed = hasEmbedWire || (!componentsV2 && hasConfiguredEmbed(node));
      const hasComponents = (Array.isArray(node.data?.components) && node.data.components.some((row) => row.components?.length)) || componentsWire || componentsV2 && Array.isArray(node.data?.componentsV2Layout) && node.data.componentsV2Layout.length > 0;
      if (!hasChannel && !hasThread) addError(`${label}: connect a channel ID or thread ID.`, node.id);
      if (isEdit && !hasMessageId) addError(`${label}: connect a message ID.`, node.id);
      if (!hasContent && !hasEmbed && !hasComponents && !isEdit) addError(`${label}: add message content, an embed, or components.`, node.id);
      if (componentsV2) {
        if (hasContent || hasEmbed) addError(`${label}: Components V2 cannot be combined with message content or embeds.`, node.id);
        if (node.data?.componentsV2Enabled) validateComponentsV2Layout(node.data?.componentsV2Layout, label, node);
      }
      const rawContent = String(node.data?.content || '');
      if ((!componentsV2 && !hasContentWire) && !/\{\{([^{}]*)\}\}/.test(rawContent) && rawContent.length > 2000) {
        addWarning(`${label}: content exceeds 2,000 characters.`, node.id);
      }
    }
    if (['action_create_thread', 'action_start_thread_from_message'].includes(node.type)) {
      const label = node.label || definitions.get(node.type)?.label || 'Create Thread';
      const hasInput = (id) => Boolean(String(node.data?.[id] ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === id);
      if (!hasInput('channel_id')) addError(`${label}: connect a parent channel ID.`, node.id);
      if (!hasInput('name')) addError(`${label}: enter a thread name.`, node.id);
      if (node.type === 'action_start_thread_from_message' && !hasInput('message_id')) addError(`${label}: connect a message ID.`, node.id);
      if (node.type === 'action_create_thread' && ![11, '11', 12, '12', 'public', 'private'].includes(node.data?.thread_type ?? 11)
        && !connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'thread_type')) addError(`${label}: choose public or private thread type.`, node.id);
    }
    if (['action_reply_interaction', 'action_defer_reply', 'action_defer_update'].includes(node.type)) {
      const label = node.label || definitions.get(node.type)?.label || 'Interaction Action';
      const hasToken = Boolean(String(node.data?.interaction_token ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'interaction_token');
      if (!hasToken) addError(`${label}: connect an interaction token.`, node.id);
      if (['action_defer_reply', 'action_defer_update'].includes(node.type)) {
        const hasInteractionId = Boolean(String(node.data?.interaction_id ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'interaction_id');
        if (!hasInteractionId) addWarning(`${label}: connect an Interaction ID. Discord needs it to acknowledge the interaction.`, node.id);
      }
    }
    if (node.type === 'action_reply_interaction') {
      const label = node.label || definitions.get(node.type)?.label || 'Reply to Interaction';
      const hasInteractionId = Boolean(String(node.data?.interaction_id ?? '').trim()) || connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'interaction_id');
      if (!hasInteractionId && !hasUpstreamDefer(node.id)) addWarning(`${label}: connect an Interaction ID.`, node.id);
      const upstreamDeferNode = findUpstreamDeferNode(node.id);
      if (upstreamDeferNode && upstreamDeferNode.type === 'action_defer_reply') {
        const upstreamEphemeralWire = connections.find((wire) => wire.targetNodeId === upstreamDeferNode.id && wire.targetPinId === 'ephemeral');
        const upstreamSourceNode = upstreamEphemeralWire && nodeById.get(upstreamEphemeralWire.sourceNodeId);
        const upstreamEphemeral = upstreamEphemeralWire
          ? Boolean(upstreamSourceNode?.type === 'value_boolean' ? upstreamSourceNode.data?.value : true)
          : Boolean(upstreamDeferNode.data?.ephemeral);
        const downstreamEphemeralWire = connections.find((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'ephemeral');
        const downstreamSourceNode = downstreamEphemeralWire && nodeById.get(downstreamEphemeralWire.sourceNodeId);
        const downstreamEphemeral = downstreamEphemeralWire
          ? Boolean(downstreamSourceNode?.type === 'value_boolean' ? downstreamSourceNode.data?.value : true)
          : Boolean(node.data?.ephemeral);
        if (downstreamEphemeralWire || node.data?.ephemeral !== undefined) {
          if (upstreamEphemeral !== downstreamEphemeral) {
            addWarning(`${label}: this interaction was deferred as ${upstreamEphemeral ? 'ephemeral' : 'public'}. Once an interaction is acknowledged, its visibility cannot be switched between ephemeral and public.`, node.id);
          }
        }
      }
      const hasContentWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'content');
      const hasEmbedWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'embed');
      const componentsWire = findInputWire(node.id, 'components');
      const componentsSource = componentsWire && nodeById.get(componentsWire.sourceNodeId);
      const componentsV2 = Boolean(node.data?.componentsV2Enabled || ['build_components', 'modify_components_v2'].includes(componentsSource?.type));
      const hasContent = hasContentWire || (!componentsV2 && Boolean(String(node.data?.content ?? '').trim()));
      const hasEmbed = hasEmbedWire || (!componentsV2 && hasConfiguredEmbed(node));
      const hasComponents = (Array.isArray(node.data?.components) && node.data.components.some((row) => row.components?.length)) || componentsWire || componentsV2 && Array.isArray(node.data?.componentsV2Layout) && node.data.componentsV2Layout.length > 0;
      if (!hasContent && !hasEmbed && !hasComponents) addError(`${label}: add reply content, an embed, or components.`, node.id);
      if (componentsV2) {
        if (hasContent || hasEmbed) addError(`${label}: Components V2 cannot be combined with message content or embeds.`, node.id);
        if (node.data?.componentsV2Enabled) validateComponentsV2Layout(node.data?.componentsV2Layout, label, node);
      }
      const rawReplyContent = String(node.data?.content || '');
      if ((!componentsV2 && !hasContentWire) && !/\{\{([^{}]*)\}\}/.test(rawReplyContent) && rawReplyContent.length > 2000) {
        addWarning(`${label}: content exceeds 2,000 characters.`, node.id);
      }
    }
    if (node.type === 'action_edit_interaction_reply') {
      const label = node.label || definitions.get(node.type)?.label || 'Edit Interaction Reply';
      const componentsWire = findInputWire(node.id, 'components');
      const componentsSource = componentsWire && nodeById.get(componentsWire.sourceNodeId);
      const componentsV2 = Boolean(node.data?.componentsV2Enabled || ['build_components', 'modify_components_v2'].includes(componentsSource?.type));
      const hasContentWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'content');
      const hasEmbedWire = connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'embed');
      const hasContent = hasContentWire || (!componentsV2 && Boolean(String(node.data?.content ?? '').trim()));
      const hasEmbed = hasEmbedWire || (!componentsV2 && hasConfiguredEmbed(node));
      if (componentsV2 && (hasContent || hasEmbed)) addError(`${label}: Components V2 cannot be combined with message content or embeds.`, node.id);
      if (componentsV2 && node.data?.componentsV2Enabled) validateComponentsV2Layout(node.data?.componentsV2Layout, label, node);
    }
    if ((String(node.type).startsWith('action_') || node.type === 'variable_set') && !connections.some((wire) => wire.targetNodeId === node.id && wire.targetPinId === 'exec')) {
      addWarning(`${node.label || node.type}: no execution input is connected.`, node.id);
    }
    if (node.type === 'build_embed') {
      const embedBlocks = Array.isArray(node.data?.blocks) ? node.data.blocks : null;
      const fields = embedBlocks ? embedBlocks.filter((block) => block.type === 'field') : Array.isArray(node.data?.fields) ? node.data.fields : [];
      if (fields.length > 25) addError(`${node.label || 'Create Embed'}: embeds support up to 25 fields.`, node.id);
      const label = node.label || 'Create Embed';
      let total = 0;
      let totalIsKnown = true;
      const checkText = (pinId, fallback, limit, fieldLabel) => {
        const wire = findInputWire(node.id, pinId);
        if (wire) return;
        const rawText = String(fallback ?? '');
        total += rawText.length;
        if (/\{\{([^{}]*)\}\}/.test(rawText)) return;
        if (rawText.length > limit) addWarning(`${label}: ${fieldLabel} exceeds ${limit.toLocaleString()} characters.`, node.id);
      };
      if (embedBlocks) {
        for (const [index, block] of embedBlocks.entries()) {
          if (block.type === 'title') checkText(`block_${block.id}_value`, block.value, 256, 'title');
          else if (block.type === 'description') checkText(`block_${block.id}_value`, block.value, 4096, 'description');
          else if (block.type === 'author') checkText(`block_${block.id}_name`, block.name, 256, 'author name');
          else if (block.type === 'footer') checkText(`block_${block.id}_text`, block.text, 2048, 'footer');
          else if (block.type === 'field') {
            const fieldIndex = fields.indexOf(block) + 1 || index + 1;
            checkText(`block_${block.id}_name`, block.name, 256, `field ${fieldIndex} name`);
            checkText(`block_${block.id}_value`, block.value, 1024, `field ${fieldIndex} value`);
          }
        }
      } else {
        checkText('title', node.data?.title, 256, 'title');
        checkText('description', node.data?.description, 4096, 'description');
        checkText('author_name', node.data?.author_name, 256, 'author name');
        checkText('footer_text', node.data?.footer_text, 2048, 'footer');
        fields.forEach((field, index) => {
          checkText(`field_${field.id}_name`, field.name, 256, `field ${index + 1} name`);
          checkText(`field_${field.id}_value`, field.value, 1024, `field ${index + 1} value`);
        });
      }
      const hasAnyTemplate = (embedBlocks || []).some((b) => /\{\{([^{}]*)\}\}/.test(String(b.value || b.text || b.name || '')))
        || [node.data?.title, node.data?.description, node.data?.author_name, node.data?.footer_text, ...(node.data?.fields || []).flatMap((f) => [f.name, f.value])].some((t) => /\{\{([^{}]*)\}\}/.test(String(t || '')));
      if (!hasAnyTemplate && totalIsKnown && total > 6000) addWarning(`${label}: combined text exceeds 6,000 characters.`, node.id);
    }
    if (node.type === 'build_components') validateComponentsV2Layout(node.data?.componentsV2, node.label || 'Component Builder', node);
  }
  for (const wire of connections) {
    const source = nodeById.get(wire.sourceNodeId);
    const target = nodeById.get(wire.targetNodeId);
    if (!source || !target) {
      addError('A connection points to a missing node.', target?.id || source?.id || null);
      continue;
    }
    const sourcePin = graphPin(source, 'outputs', wire.sourcePinId, variableById, graphLookup, connections);
    const targetPin = graphPin(target, 'inputs', wire.targetPinId, variableById, graphLookup, connections);
    if (!sourcePin || !targetPin) {
      const labelFor = (node) => node.label || definitions.get(node.type)?.label || node.type;
      const missing = [
        !sourcePin && `output “${wire.sourcePinId}” on ${labelFor(source)}`,
        !targetPin && `input “${wire.targetPinId}” on ${labelFor(target)}`
      ].filter(Boolean);
      addError(`A connection uses a missing node pin: ${missing.join(' → ')}.`, target.id);
    }
    else if (sourcePin.type === 'arg' && (targetPin.type === 'boolean' || targetPin.type === 'exec')) addError('An arg socket cannot connect to a boolean input. Use Check Value or a comparison node to produce a boolean.', target.id);
    else if (sourcePin.type !== targetPin.type && sourcePin.type !== 'any' && targetPin.type !== 'any' && sourcePin.type !== 'arg' && targetPin.type !== 'arg' && !isConvertiblePinPair(sourcePin.type, targetPin.type)) {
      const sourceLabel = source.label || definitions.get(source.type)?.label || source.type;
      const targetLabel = target.label || definitions.get(target.type)?.label || target.type;
      const sourcePinLabel = sourcePin.label || wire.sourcePinId;
      const targetPinLabel = targetPin.label || wire.targetPinId;
      addError(`A connection joins incompatible pin types: ${sourceLabel} output ${sourcePinLabel} (${sourcePin.type}) cannot connect to ${targetLabel} input ${targetPinLabel} (${targetPin.type}).`, target.id);
    }
    else if (sourcePin.type === 'string' && targetPin.type === 'string') {
      const sourceMeaning = semanticStringPin(wire.sourcePinId, sourcePin);
      const targetMeaning = semanticStringPin(wire.targetPinId, targetPin);
      if (sourceMeaning && targetMeaning && sourceMeaning.key !== targetMeaning.key) {
        const targetLabel = target.label || definitions.get(target.type)?.label || target.type;
        const sourceLabel = source.label || definitions.get(source.type)?.label || source.type;
        const message = `${targetLabel}: ${sourceMeaning.label[0].toUpperCase()}${sourceMeaning.label.slice(1)} from ${sourceLabel} cannot connect to a socket expecting ${targetMeaning.label}.`;
        if (sourceMeaning.explicit && targetMeaning.explicit) addError(message, target.id);
        else addWarning(`${message} Check that this connection is intentional.`, target.id);
      }
    }
    if (targetPin?.semanticType && ['application_id', 'channel_id', 'guild_id', 'interaction_id', 'interaction_token', 'message_id', 'role_id', 'thread_id', 'user_id'].includes(targetPin.semanticType)) {
      const knownValue = resolveKnownStringOutput(source.id, wire.sourcePinId);
      if (knownValue !== undefined && String(knownValue ?? '').trim()) {
        try {
          validateDiscordSemanticValue(knownValue, targetPin.semanticType, targetPin.semanticType.replaceAll('_', ' '));
        } catch (error) {
          const targetLabel = target.label || definitions.get(target.type)?.label || target.type;
          addError(`${targetLabel}: ${error.message}`, target.id);
        }
      }
    }
  }
  const variables = Array.isArray(graph.variables) ? graph.variables : [];
  const names = new Set();
  for (const variable of variables) {
    const normalized = String(variable.name || '').trim().toLowerCase();
    if (!normalized) addError('Every graph variable needs a name.');
    else if (isReservedTemplateVariableName(normalized)) addError(`Variable name “${variable.name}” starts with the reserved “chezcord” namespace.`);
    else if (names.has(normalized)) addError(`Variable name “${variable.name}” is used more than once.`);
    names.add(normalized);
  }
  const locateNodeId = (message) => {
    const labeledNode = nodes.find((node) => message.startsWith(`${node.label || definitions.get(node.type)?.label || node.type}:`));
    if (labeledNode) return labeledNode.id;
    const duplicateCommand = message.match(/^Slash command \/(.+?) is defined more than once/);
    if (duplicateCommand) return nodes.find((node) => node.type === 'event_slash_command' && String(node.data?.commandName || '').toLowerCase() === duplicateCommand[1].toLowerCase())?.id;
    if (message === 'Node IDs must be unique.') {
      const seen = new Set();
      for (const node of nodes) {
        if (seen.has(node.id)) return node.id;
        seen.add(node.id);
      }
      return undefined;
    }
    if (message.startsWith('A connection')) {
      const invalidWire = connections.find((wire) => {
        const source = nodeById.get(wire.sourceNodeId);
        const target = nodeById.get(wire.targetNodeId);
        if (!source || !target) return message.includes('missing node');
        const sourcePin = graphPin(source, 'outputs', wire.sourcePinId, variableById, graphLookup, connections);
        const targetPin = graphPin(target, 'inputs', wire.targetPinId, variableById, graphLookup, connections);
        if (!sourcePin || !targetPin) return message.includes('missing node pin');
        return message.includes('incompatible pin types') && sourcePin.type !== targetPin.type && sourcePin.type !== 'any' && targetPin.type !== 'any' && sourcePin.type !== 'arg' && targetPin.type !== 'arg' && !isConvertiblePinPair(sourcePin.type, targetPin.type);
      });
      return nodeById.get(invalidWire?.targetNodeId)?.id || nodeById.get(invalidWire?.sourceNodeId)?.id;
    }
    const variableName = message.match(/^Variable name “(.*)” is used more than once\.$/)?.[1];
    const missingVariableName = message === 'Every graph variable needs a name.';
    if (variableName !== undefined || missingVariableName) {
      const variable = graphVariables.find((item) => missingVariableName ? !String(item.name || '').trim() : item.name === variableName);
      return nodes.find((node) => ['variable_get', 'variable_set'].includes(node.type) && node.data?.variableId === variable?.id)
        ?.id || nodes.find((node) => node.type === 'variable_create' && `nodevar_${node.id}` === variable?.id)?.id;
    }
    if (message === 'Graphs cannot call themselves, directly or indirectly.') return nodes.find((node) => node.type === 'function_call' && node.data?.graphId === graph.id)?.id;
    return undefined;
  };
  const uniqueErrors = [...new Set(errors)];
  const uniqueWarnings = [...new Set(warnings)];
  const issueKeys = new Set(issueItems.map((item) => `${item.kind}\0${item.message}`));
  for (const [kind, messages] of [['error', uniqueErrors], ['warning', uniqueWarnings]]) {
    for (const message of messages) {
      const key = `${kind}\0${message}`;
      if (issueKeys.has(key)) continue;
      issueKeys.add(key);
      issueItems.push({ kind, message, nodeId: locateNodeId(message), graphId: graph.id });
    }
  }
  const errorNodeIds = Object.fromEntries(issueItems.filter((i) => i.kind === 'error' && i.nodeId).map((i) => [i.message, i.nodeId]));
  const warningNodeIds = Object.fromEntries(issueItems.filter((i) => i.kind === 'warning' && i.nodeId).map((i) => [i.message, i.nodeId]));
  for (const message of uniqueErrors) {
    if (!errorNodeIds[message]) {
      const fallbackId = locateNodeId(message);
      if (fallbackId) errorNodeIds[message] = fallbackId;
    }
  }
  for (const message of uniqueWarnings) {
    if (!warningNodeIds[message]) {
      const fallbackId = locateNodeId(message);
      if (fallbackId) warningNodeIds[message] = fallbackId;
    }
  }
  const nodeLabels = new Map(nodes.map((node) => [node.id, node.label || node.type || 'Node']));
  const detailedIssueItems = issueItems.map((item) => ({ ...item, nodeName: item.nodeId ? nodeLabels.get(item.nodeId) || '' : '' }));
  return { errors: uniqueErrors, warnings: uniqueWarnings, errorNodeIds, warningNodeIds, issueItems: detailedIssueItems };
}

function isPureFunctionNode(type) {
  return !String(type).startsWith('event_');
}

function functionGraphHasEffects(graph, graphLookup, visited = new Set()) {
  if (!graph || visited.has(graph.id)) return false;
  visited.add(graph.id);
  for (const node of graph.nodes || []) {
    if (String(node.type).startsWith('action_')) return true;
    if (node.type === 'function_call' && functionGraphHasEffects(graphLookup?.get(node.data?.graphId), graphLookup, visited)) return true;
  }
  return false;
}

function hasFunctionCycle(graph, graphLookup, active = new Set(), visited = new Set()) {
  if (active.has(graph.id)) return true;
  if (visited.has(graph.id)) return false;
  active.add(graph.id);
  for (const node of graph.nodes || []) {
    if (node.type !== 'function_call') continue;
    const target = graphLookup.get(node.data?.graphId);
    if (target && hasFunctionCycle(target, graphLookup, active, visited)) return true;
  }
  active.delete(graph.id);
  visited.add(graph.id);
  return false;
}

function graphPin(node, direction, pinId, variables, graphLookup = null, connections = []) {
  const definition = BuiltInNodeDefinitions.find((item) => item.type === node.type);
  if (!definition) return null;
  const dynamicPins = resolveDynamicNodePins(definition, node, connections);
  const resolvedDynamicPin = dynamicPins?.[direction]?.find((pin) => pin.id === pinId);
  if (resolvedDynamicPin) return resolvedDynamicPin;
  const execInputPin = (definition.inputs || []).find((pin) => pin.type === 'exec');
  const hasExecOutput = (definition.outputs || []).some((pin) => pin.type === 'exec' && pin.id === 'exec');
  if (direction === 'outputs' && execInputPin && hasExecOutput && !['parallel', 'parallel_join'].includes(node.type)) {
    const mirrorMatch = new RegExp(`^${execInputPin.id}_(\\d+)$`).exec(pinId);
    if (mirrorMatch) {
      const highestConnected = connections.reduce((highest, wire) => {
        if (wire.targetNodeId !== node.id) return highest;
        if (wire.targetPinId === execInputPin.id) return Math.max(highest, 1);
        const entryMatch = new RegExp(`^${execInputPin.id}_(\\d+)$`).exec(wire.targetPinId);
        return entryMatch ? Math.max(highest, Number(entryMatch[1])) : highest;
      }, 0);
      const entryCount = Math.min(16, Math.max(1, highestConnected + 1));
      const entryIndex = Number(mirrorMatch[1]);
      if (entryIndex >= 2 && entryIndex <= entryCount) return { id: pinId, type: 'exec' };
      return null;
    }
  }
  if (node.type === 'action_moderate_member' && direction === 'outputs' && pinId === 'failure_exec'
    && connections.some((wire) => wire.sourceNodeId === node.id && wire.sourcePinId === 'failure_exec')) {
    return { id: 'failure_exec', label: 'Failed (legacy)', type: 'exec' };
  }
  if (node.type === 'event_slash_command' && direction === 'outputs' && pinId.startsWith('option_')) {
    const option = flattenSlashParameters(node.data?.options).find((item) => item.pinId === pinId)?.option;
    if (option) return { id: pinId, type: ({ 4: 'number', 10: 'number', 5: 'boolean', 6: 'object', 7: 'object', 8: 'object', 9: 'object', 11: 'object' })[Number(option.type)] || 'string' };
  }
  const variablePinType = (variable) => ['array', 'object', 'attachment'].includes(variable?.type) ? 'object' : variable?.type || 'string';
  const resolveReferencedVariable = (target, seen = new Set()) => {
    if (!target || seen.has(target.id)) return null;
    const nextSeen = new Set(seen).add(target.id);
    const wire = connections.find((item) => item.targetNodeId === target.id && item.targetPinId === 'variable');
    if (wire) {
      const source = [...variables.values()].find((item) => item.sourceNodeId === wire.sourceNodeId);
      if (source) return source;
      const sourceNode = graphLookup?.get(wire.sourceNodeId);
      if (sourceNode?.type === 'variable_create') return variables.get(`nodevar_${sourceNode.id}`) || null;
      if (sourceNode && ['variable_get', 'variable_set'].includes(sourceNode.type)) return resolveReferencedVariable(sourceNode, nextSeen) || variables.get(sourceNode.data?.variableId) || null;
    }
    return variables.get(target.data?.variableId) || null;
  };
  if (node.type === 'variable_get' && direction === 'outputs') {
    if (pinId === 'variable') return { id: 'variable', type: 'variable' };
    const variable = resolveReferencedVariable(node);
    return variable && pinId === 'value' ? { id: 'value', type: variablePinType(variable) } : null;
  }
  if (node.type === 'variable_set' && direction === 'inputs') {
    if (pinId === 'variable') return { id: 'variable', type: 'variable' };
    const variable = resolveReferencedVariable(node);
    if (pinId === 'value' && variable) return { id: 'value', type: variablePinType(variable) };
  }
  if (node.type === 'variable_set' && direction === 'outputs' && pinId === 'variable') return { id: 'variable', type: 'variable' };
  if (node.type === 'variable_create') {
    if (direction === 'inputs' && pinId === 'value') return { id: 'value', type: 'arg' };
    if (direction === 'outputs' && pinId === 'variable') return { id: 'variable', type: 'variable' };
    const variable = variables.get(`nodevar_${node.id}`);
    if (direction === 'outputs' && pinId === 'value') return { id: 'value', type: variable ? variablePinType(variable) : 'arg' };
  }
  if (node.type === 'function_input' && direction === 'outputs') {
    const argument = getFunctionInputArguments(node).find((item) => item.legacy ? pinId === 'value' : functionArgumentPinId(item) === pinId);
    if (argument) return { id: pinId, type: functionInputPinType(argument), semanticType: argument.valueType.endsWith('_id') || argument.valueType === 'interaction_token' ? argument.valueType : undefined };
  }
  if (node.type === 'function_return' && direction === 'inputs') {
    const returned = getFunctionReturnValues(node).find((item) => functionReturnInputPinId(item) === pinId);
    if (returned) return { id: pinId, type: functionInputPinType(returned), semanticType: returned.valueType.endsWith('_id') || returned.valueType === 'interaction_token' ? returned.valueType : undefined };
  }
  if (node.type === 'function_call') {
    const called = graphLookup?.get(node.data?.graphId);
    if (direction === 'inputs') {
      const parameter = getFunctionGraphArguments(called).find((item) => functionArgumentPinId(item) === pinId);
      if (parameter) return { id: pinId, type: functionInputPinType(parameter), semanticType: parameter.valueType.endsWith('_id') || parameter.valueType === 'interaction_token' ? parameter.valueType : undefined };
    } else if (direction === 'outputs') {
      const returned = getFunctionGraphReturnValues(called).find((item) => functionReturnOutputPinId(item) === pinId);
      if (returned) return { id: pinId, type: functionInputPinType(returned), semanticType: returned.valueType.endsWith('_id') || returned.valueType === 'interaction_token' ? returned.valueType : undefined };
      const controlOutput = getFunctionGraphControlOutputs(called).find((item) => item.id === pinId);
      if (controlOutput) return { id: pinId, type: controlOutput.type };
    }
  }
  if (direction === 'inputs') {
    const execPin = definition.inputs?.find((pin) => pin.type === 'exec');
    if (execPin) {
      if (pinId === execPin.id) return execPin;
      const match = /^(.+?)_(\d+)$/.exec(pinId);
      if (match?.[1] === execPin.id && Number(match[2]) >= 2) {
        const highestConnectedExec = connections.reduce((highest, wire) => {
          if (wire.targetNodeId !== node.id) return highest;
          if (wire.targetPinId === execPin.id) return Math.max(highest, 1);
          const connectedMatch = /^(.+?)_(\d+)$/.exec(wire.targetPinId);
          return connectedMatch?.[1] === execPin.id ? Math.max(highest, Number(connectedMatch[2])) : highest;
        }, 0);
        const dynamicExecCount = Math.min(16, Math.max(1, highestConnectedExec + 1));
        if (Number(match[2]) <= dynamicExecCount) return { ...execPin, id: pinId, label: `Exec ${match[2]}` };
      }
    }
  }
  let pins = definition[direction] || [];
  if (direction === 'inputs') pins = [...pins, ...getNodeTemplateInputPins(node, pins, [...variables.values()], connections)];
  if (node.type === 'format_text' && direction === 'inputs') {
    const slots = getTextTemplateSlots(node.data?.template).flatMap((name) => {
      if ([...variables.values()].some((variable) => variable.name?.toLowerCase() === name.toLowerCase())) return [];
      const argument = /^arg(\d+)$/i.exec(name);
      return argument ? [{ id: `arg_${argument[1]}`, type: 'arg' }] : [{ id: `slot_${name}`, type: 'arg' }];
    });
    pins = slots;
  }
  if (node.type === 'build_embed' && direction === 'inputs') {
    if (Array.isArray(node.data?.blocks)) {
      const pins = embedBlockPins(getEmbedBlocks(node.data), [...variables.values()]);
      return [...pins, ...getNodeArgumentPins(node, pins, connections)].find((pin) => pin.id === pinId) || null;
    }
    const fields = Array.isArray(node.data?.fields) ? node.data.fields : [];
    pins = [...pins, ...fields.flatMap((field) => [{ id: `field_${field.id}_name`, type: 'string' }, { id: `field_${field.id}_value`, type: 'string' }])];
  }
  if (direction === 'inputs') pins = [...pins, ...getNodeArgumentPins(node, pins, connections)];
  return pins.find((pin) => pin.id === pinId) || null;
}

// contributors: @paccman-0, @relentiousdragon
