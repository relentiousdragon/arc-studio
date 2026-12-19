import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getArcUiScale } from '../../core/uiScale.js';
import { onPageBlur } from '../../core/pageFocus.js';
import { getContrastTextColor } from '../../core/colorContrast.js';
import { apiUrl } from '../../core/api.js';
import { DEFAULT_SHORTCUTS, formatShortcut } from '../../core/shortcuts.js';
import {
  AlertCircle, AlertTriangle, ArrowLeftRight, Check, BookmarkPlus, Calculator, CircleAlert, ChevronDown, CircleUserRound, Copy, Download, FilePlus2, LoaderCircle, LockKeyhole, LogOut, Pencil, Sparkles, Star,
  LockOpen, Play, Redo2, Save, Settings2, Square, Undo2, Users, WifiOff, X
} from 'lucide-react';
//
const COLLABORATOR_COLORS = ['#63b3ed', '#f687b3', '#68d391', '#f6ad55', '#b794f4', '#4fd1c5', '#fc8181', '#90cdf4', '#fbd38d', '#9ae6b4'];
function ShortcutHint({ action, shortcuts, platform }) {
  const binding = shortcuts?.[action] ?? DEFAULT_SHORTCUTS[action];
  if (!binding) return null;
  const display = formatShortcut(binding, platform);
  const keys = platform === 'macos'
    ? display.match(/⌘|⌃|⌥|⇧|Backspace|Delete|Enter|Return|Escape|Esc|Space|Arrow(?:Up|Down|Left|Right)|F\d{1,2}|./g) || []
    : display.split(/\s*\+\s*/).filter(Boolean);
  return <span className="context-shortcut" data-shortcut={binding} aria-label={display}>{keys.map((key, index) => <kbd key={`${key}-${index}`}>{key}</kbd>)}</span>;
}

function getCollaboratorColor(userId) {
  let hash = 0;
  for (const char of String(userId || '')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return COLLABORATOR_COLORS[(hash >>> 0) % COLLABORATOR_COLORS.length];
}
export function TopBar({
  tabs = [], loadingGraphIds = [], isWorkspaceLoading = false, graphTabStatuses = new Map(), projectCollaborators = [], activeTabId, studioTab = null, studioTabs = null, activeStudioTabId = null, saveFeedbackGraphId, hideGraphSave = false, botStatus = 'DISCONNECTED', botProfile, currentUser, graphTemplates = [], defaultGraphId = 'tab_slash_help',
  desktopMode = false, localWorkspace = false, workspaceLabel = '', activeProjectId = '', activeProjectName = '', uploadProgress = null, shortcutPlatform = 'windows', shortcuts = {}, canManageTeam = false,
  isLocked = false, isClientLocked = false, isSharedLocked = false, sharedLockUsername = '', lockLabel = 'canvas', onToggleLock, onToggleSharedLock, onSelectTab, onSelectStudioTab, onCloseStudioTab, onFollowCollaborator,
  onAddTab, onAddBlankGraph, onAddFunctionGraph, onNewEmbed, onUseTemplate, onCloseTab, onSaveGraph, onRenameGraph, onDuplicateGraph, onSetDefault, onOpenSettings, onOpenUsers, onLogout,
  onOpenBotSettings, onStartBot, onStopBot, onUndo, onRedo, canUndo = false, canRedo = false, onValidate, validationStatus = 'warning', validationErrors = 0, validationWarnings = 0, onSwitchWorkspace, networkOnline = true, appUpdate = null, downloadedUpdateReady = null, updateInstalling = false, serverUpdateAvailable = false, onOpenStudioUpdate
}) {
  const [tabMenu, setTabMenu] = useState(null);
  const [newGraphMenu, setNewGraphMenu] = useState(null);
  const [lockMenu, setLockMenu] = useState(null);
  const [brandExpanded, setBrandExpanded] = useState(true);
  const tabMenuRef = useRef(null);
  const newGraphMenuRef = useRef(null);
  const lockMenuRef = useRef(null);
  const graphTabsRef = useRef(null);
  const startupTabFocusRef = useRef(true);
  const uiScale = getArcUiScale();
  const shortcutModifier = shortcutPlatform === 'macos' ? '⌘' : 'Ctrl';
  const redoShortcut = shortcutPlatform === 'macos' ? `${shortcutModifier} + Shift + Z` : `${shortcutModifier} + Y`;
  const connected = botStatus === 'ONLINE';
  const lockTitle = !onToggleLock
    ? `Editing ${lockLabel} is unavailable`
    : `${isClientLocked ? 'Unlock' : 'Lock'} ${lockLabel} for me${localWorkspace ? '.' : '. Right click for the shared lock.'}`;
  const statusLabel = connected ? 'Connected' : botStatus === 'CONNECTING' ? 'Connecting' : botStatus === 'ERROR' ? 'Error' : 'Offline';
  const visibleStudioTabs = studioTabs || (studioTab ? [studioTab] : []);
  const studioTabsBeforeGraph = new Map();
  const positionedStudioTabIds = new Set();
  for (const graphTab of tabs) {
    if (!graphTab.studioTabsBeforeId || positionedStudioTabIds.has(graphTab.studioTabsBeforeId)) continue;
    const item = visibleStudioTabs.find((candidate) => candidate.id === graphTab.studioTabsBeforeId);
    if (item) {
      studioTabsBeforeGraph.set(graphTab.id, [item]);
      positionedStudioTabIds.add(item.id);
    }
  }

  useLayoutEffect(() => {
    const noteUserNavigation = (event) => {
      if (event.type === 'pointerdown' || event.key === 'Tab') startupTabFocusRef.current = false;
    };
    const clearUnexpectedTabFocus = (event) => {
      const target = event.target;
      if (!startupTabFocusRef.current || !(target instanceof HTMLElement) || !target.matches('.graph-tab-select[role="tab"]')) return;
      requestAnimationFrame(() => {
        if (startupTabFocusRef.current && target.isConnected && document.activeElement === target) target.blur();
      });
    };
    window.addEventListener('keydown', noteUserNavigation, true);
    window.addEventListener('pointerdown', noteUserNavigation, true);
    document.addEventListener('focusin', clearUnexpectedTabFocus, true);
    clearUnexpectedTabFocus({ target: document.activeElement });
    return () => {
      window.removeEventListener('keydown', noteUserNavigation, true);
      window.removeEventListener('pointerdown', noteUserNavigation, true);
      document.removeEventListener('focusin', clearUnexpectedTabFocus, true);
    };
  }, []);
  const checkLabel = validationStatus === 'error'
    ? `Check graph · ${validationErrors} issue${validationErrors === 1 ? '' : 's'}`
    : validationStatus === 'warning'
      ? `Check graph · ${validationWarnings} warning${validationWarnings === 1 ? '' : 's'}`
      : 'Graph checks passed';
  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const activeGraphUnsaved = graphTabStatuses.get(activeTabId)?.unsaved ?? Boolean(activeTab?.isDirty);
  const showSavedFeedback = Boolean(activeTabId && saveFeedbackGraphId === activeTabId && !activeGraphUnsaved);
  const profileInitial = Array.from(String(currentUser?.username || '').trim())[0]?.toLocaleUpperCase() || '';
  const useProfileAvatarImage = Boolean(currentUser?.avatar) && !desktopMode;
  const peerColor = projectCollaborators.find((peer) => peer.userId === currentUser?.id)?.color;
  const profileColor = !profileInitial || !currentUser?.id
    ? ''
    : typeof peerColor === 'string' && /^#[\da-f]{6}$/i.test(peerColor) ? peerColor : getCollaboratorColor(currentUser.id);

  useEffect(() => {
    setBrandExpanded(true);
    const timer = window.setTimeout(() => setBrandExpanded(false), 2800);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, workspaceLabel]);

  useEffect(() => {
    const tabsElement = graphTabsRef.current;
    if (!tabsElement) return undefined;
    const onWheel = (event) => {
      if (!desktopMode || event.ctrlKey || event.deltaX || !event.deltaY) return;
      if (tabsElement.scrollWidth <= tabsElement.clientWidth) return;
      event.preventDefault();
      tabsElement.scrollLeft += event.deltaY;
    };
    tabsElement.addEventListener('wheel', onWheel, { passive: false });
    return () => tabsElement.removeEventListener('wheel', onWheel);
  }, [desktopMode, tabs.length]);

  useEffect(() => {
    if (!tabMenu && !newGraphMenu && !lockMenu) return undefined;
    const close = (event) => {
      if (event.type === 'pointerdown' && event.target instanceof Node && tabMenuRef.current?.contains(event.target)) return;
      setTabMenu(null);
    };
    const closeNewGraph = (event) => {
      if (event.type === 'pointerdown' && event.target instanceof Node && newGraphMenuRef.current?.contains(event.target)) return;
      setNewGraphMenu(null);
    };
    const closeLockMenu = (event) => {
      if (event.type === 'pointerdown' && event.target instanceof Node && lockMenuRef.current?.contains(event.target)) return;
      setLockMenu(null);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('pointerdown', closeNewGraph, true);
    document.addEventListener('pointerdown', closeLockMenu, true);
    document.addEventListener('keydown', close);
    document.addEventListener('keydown', closeNewGraph);
    document.addEventListener('keydown', closeLockMenu);
    const removePageBlurListener = onPageBlur(() => { setTabMenu(null); setNewGraphMenu(null); setLockMenu(null); });
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('pointerdown', closeNewGraph, true);
      document.removeEventListener('pointerdown', closeLockMenu, true);
      document.removeEventListener('keydown', close);
      document.removeEventListener('keydown', closeNewGraph);
      document.removeEventListener('keydown', closeLockMenu);
      removePageBlurListener();
    };
  }, [tabMenu, newGraphMenu, lockMenu]);

  return (
    <header className="topbar">
      {!desktopMode && <div className={`brand-lockup ${brandExpanded ? 'is-expanded' : 'is-collapsed'}`}>
        <div className="brand-mark"><img src="/arc.png" data-arc-theme-icon alt="" /></div>
        <span className="brand-name">ARC</span>
        <span className="brand-divider" />
        <span className="brand-product">Studio</span>
        {workspaceLabel && <span className="desktop-workspace-label">{workspaceLabel}</span>}
      </div>}

      <div ref={graphTabsRef} className={`graph-tabs${desktopMode ? ' is-desktop' : ''}`} role="tablist" aria-label="Graphs">
        {!tabs.length && isWorkspaceLoading && <div className="graph-tab is-active is-loading" role="presentation"><button className="graph-tab-select" role="tab" aria-selected="true" aria-busy="true" disabled><LoaderCircle className="graph-tab-loading-icon" size={13} /><span className="graph-tab-name">Loading graph…</span></button></div>}
        {tabs.map((tab) => {
          const active = !activeStudioTabId && tab.id === activeTabId;
          const isLoading = loadingGraphIds.includes(tab.id);
          const graphStatus = graphTabStatuses.get(tab.id);
          const hasErrors = Boolean(graphStatus?.hasErrors);
          const unsaved = graphStatus ? graphStatus.unsaved : Boolean(tab.isDirty);
          const statusTitle = hasErrors ? `Graph has blocking issues${unsaved ? ' and unsaved changes' : ''}` : unsaved ? 'Unsaved changes' : '';
          const tabCollaborators = projectCollaborators
            .filter((peer) => peer.userId !== currentUser?.id && Array.isArray(peer.graphIds) && peer.graphIds.includes(tab.id))
            .sort((left, right) => left.username.localeCompare(right.username));
          const visibleCollaborators = tabCollaborators.slice(0, tabCollaborators.length >= 9 ? 2 : 3);
          return (
            <React.Fragment key={tab.id}>
            {(studioTabsBeforeGraph.get(tab.id) || []).map((item) => <div key={item.id} className={`graph-tab studio-workspace-tab${activeStudioTabId === item.id ? ' is-active' : ''}`} role="presentation"><button className="graph-tab-select" role="tab" aria-selected={activeStudioTabId === item.id} onClick={() => onSelectStudioTab?.(item.id)} title={item.label}>{item.hasIssues && <AlertTriangle className="graph-tab-status-error" size={13} aria-label="Studio has review issues" title="Studio has review issues" />}<span className="graph-tab-name">{item.label || 'Studio'}</span></button><button className="graph-tab-close" onClick={() => onCloseStudioTab?.(item.id)} title={`Close ${item.label || 'studio'}`} aria-label={`Close ${item.label || 'studio'}`}><X size={13} /></button></div>)}
            <div key={tab.id} className={`graph-tab ${active ? 'is-active' : ''}`} role="presentation" onContextMenu={(event) => {
              event.preventDefault();
              setTabMenu({ tab, x: Math.max(8, Math.min(event.clientX, window.innerWidth - 198 * uiScale)) / uiScale, y: Math.max(8, Math.min(event.clientY, window.innerHeight - 150 * uiScale)) / uiScale });
            }}>
              <button className={`graph-tab-select${tabCollaborators.length ? ' has-collaborators' : ''}`} role="tab" aria-selected={active} onClick={() => onSelectTab?.(tab.id)} title={tab.name}>
                {isLoading ? <LoaderCircle className="graph-tab-loading-icon" size={13} aria-label={`Loading ${tab.name || 'graph'}`} /> : hasErrors ? <AlertTriangle className="graph-tab-status-error" size={13} aria-label={statusTitle} title={statusTitle} /> : unsaved ? <span className="graph-tab-dirty" role="img" aria-label={statusTitle} title={statusTitle} /> : null}
                <span className="graph-tab-name">{tab.name || 'Untitled graph'}</span>
                {defaultGraphId === tab.id && <Star className="graph-default-star" size={11} fill="currentColor" title="Default for new graphs" />}
              </button>
              {tabCollaborators.length > 0 && <span className="graph-tab-presence" aria-label={`${tabCollaborators.length} collaborator${tabCollaborators.length === 1 ? '' : 's'} viewing this graph`}>
                {visibleCollaborators.map((peer) => <button key={peer.userId} type="button" style={{ '--collaborator-color': peer.color }} title={`Follow ${peer.username} in ${tab.name || 'this graph'}`} aria-label={`Follow ${peer.username} in ${tab.name || 'this graph'}`} onClick={() => onFollowCollaborator?.(peer.userId, tab.id)}>{String(peer.username || '?').slice(0, 1).toUpperCase()}</button>)}
                {tabCollaborators.length >= 9 ? <b>9+</b> : tabCollaborators.length > 3 && <b>+{tabCollaborators.length - 3}</b>}
              </span>}
              <button className="graph-tab-close" onClick={() => onCloseTab?.(tab.id)} title={`Close ${tab.name}`} aria-label={`Close ${tab.name}`}><X size={13} /></button>
            </div>
            {visibleStudioTabs.filter((item) => item.graphAnchorId === tab.id && !tabs.some((graph) => graph.studioTabsBeforeId === item.id)).map((item) => <div key={item.id} className={`graph-tab studio-workspace-tab${activeStudioTabId === item.id ? ' is-active' : ''}`} role="presentation"><button className="graph-tab-select" role="tab" aria-selected={activeStudioTabId === item.id} onClick={() => onSelectStudioTab?.(item.id)} title={item.label}>{item.hasIssues && <AlertTriangle className="graph-tab-status-error" size={13} aria-label="Studio has review issues" title="Studio has review issues" />}<span className="graph-tab-name">{item.label || 'Studio'}</span></button><button className="graph-tab-close" onClick={() => onCloseStudioTab?.(item.id)} title={`Close ${item.label || 'studio'}`} aria-label={`Close ${item.label || 'studio'}`}><X size={13} /></button></div>)}
            </React.Fragment>
          );
        })}
        {visibleStudioTabs.filter((item) => !tabs.some((tab) => tab.id === item.graphAnchorId)).map((item) => <div key={item.id} className={`graph-tab studio-workspace-tab${activeStudioTabId === item.id ? ' is-active' : ''}`} role="presentation"><button className="graph-tab-select" role="tab" aria-selected={activeStudioTabId === item.id} onClick={() => onSelectStudioTab?.(item.id)} title={item.label}>{item.hasIssues && <AlertTriangle className="graph-tab-status-error" size={13} aria-label="Studio has review issues" title="Studio has review issues" />}<span className="graph-tab-name">{item.label || 'Studio'}</span></button><button className="graph-tab-close" onClick={() => onCloseStudioTab?.(item.id)} title={`Close ${item.label || 'studio'}`} aria-label={`Close ${item.label || 'studio'}`}><X size={13} /></button></div>)}
        <button className={`topbar-icon-button new-tab-button${tabs.length === 0 ? ' is-empty' : ''}`} onClick={() => onAddTab?.()} disabled={isWorkspaceLoading} onContextMenu={(event) => {
          if (isWorkspaceLoading) { event.preventDefault(); return; }
          event.preventDefault();
          const templatesHeight = Math.min(graphTemplates.length, 4) * 32 + (graphTemplates.length ? 30 : 0);
          const height = 200 + templatesHeight;
          setNewGraphMenu({ x: Math.max(8, Math.min(event.clientX, window.innerWidth - 218 * uiScale)) / uiScale, y: Math.max(8, Math.min(event.clientY, window.innerHeight - (height + 8) * uiScale)) / uiScale });
        }} data-tooltip="New graph · right-click for quick actions" aria-label="New graph"><FilePlus2 size={16} />{tabs.length === 0 && <span>New</span>}</button>
      </div>

      {newGraphMenu && createPortal(<div ref={newGraphMenuRef} className="graph-context-menu new-graph-context-menu" style={{ left: newGraphMenu.x, top: newGraphMenu.y, transform: `scale(${uiScale})`, transformOrigin: 'top left' }} onPointerDown={(event) => event.stopPropagation()}>
        <button disabled={isWorkspaceLoading} onClick={() => { onAddTab?.(); setNewGraphMenu(null); }}><FilePlus2 size={14} /> New graph <ShortcutHint action="newGraph" shortcuts={shortcuts} platform={shortcutPlatform} /></button>
        <button disabled={isWorkspaceLoading} onClick={() => { onAddBlankGraph?.(); setNewGraphMenu(null); }}><FilePlus2 size={14} /> Create new blank graph <ShortcutHint action="newBlankGraph" shortcuts={shortcuts} platform={shortcutPlatform} /></button>
        <button disabled={isWorkspaceLoading} onClick={() => { onAddFunctionGraph?.(); setNewGraphMenu(null); }}><Calculator size={14} /> New function graph</button>
        <button onClick={() => { onNewEmbed?.(); setNewGraphMenu(null); }}><Sparkles size={14} /> New embed graph</button>
        {graphTemplates.length > 0 && <>
          <div className="context-menu-heading" data-native-submenu>Templates</div>
          {graphTemplates.slice(0, 4).map((template) => <button key={template.id} onClick={() => { onUseTemplate?.(template); setNewGraphMenu(null); }}><FilePlus2 size={14} /><span className="context-menu-item-label">{template.name || 'Untitled template'}</span></button>)}
        </>}
      </div>, document.body)}

      {tabMenu && createPortal(<div ref={tabMenuRef} className="graph-context-menu tab-context-menu" style={{ left: tabMenu.x, top: tabMenu.y, transform: `scale(${uiScale})`, transformOrigin: 'top left' }} onPointerDown={(event) => event.stopPropagation()}>
        {desktopMode && (graphTabStatuses.get(tabMenu.tab.id)?.unsaved ?? Boolean(tabMenu.tab.isDirty)) && <button onClick={() => { onSaveGraph?.(tabMenu.tab); setTabMenu(null); }}><Save size={14} /> Save graph <ShortcutHint action="saveGraph" shortcuts={shortcuts} platform={shortcutPlatform} /></button>}
        <button onClick={() => { onRenameGraph?.(tabMenu.tab); setTabMenu(null); }}><Pencil size={14} /> Rename graph</button>
        <button onClick={() => { onDuplicateGraph?.(tabMenu.tab); setTabMenu(null); }}><Copy size={14} /> Duplicate graph</button>
        <button onClick={() => { onSetDefault?.(tabMenu.tab); setTabMenu(null); }}><Star size={14} fill={defaultGraphId === tabMenu.tab.id ? 'currentColor' : 'none'} /> {defaultGraphId === tabMenu.tab.id ? 'Default for new graphs' : 'Set as new graph default'}</button>
        <button onClick={() => { onCloseTab?.(tabMenu.tab.id); setTabMenu(null); }}><X size={14} /> Close graph</button>
      </div>, document.body)}

      <div className="topbar-actions">
        <button className="topbar-icon-button history-action" onClick={onUndo} disabled={!canUndo} title={`Undo (${shortcutModifier} + Z)`} aria-label="Undo"><Undo2 size={15} /></button>
        <button className="topbar-icon-button history-action" onClick={onRedo} disabled={!canRedo} title={`Redo (${redoShortcut})`} aria-label="Redo"><Redo2 size={15} /></button>
        {validationStatus !== 'success' && <>
          <button className={`topbar-icon-button validate-action is-${validationStatus}`} onClick={onValidate} title={checkLabel} aria-label={checkLabel}>
            {validationStatus === 'error' ? <AlertCircle size={16} /> : <CircleAlert size={16} />}
          </button>
          <span className="topbar-separator history-separator" />
        </>}
        {(downloadedUpdateReady || appUpdate) && <button className={`studio-update-action ${!downloadedUpdateReady && !appUpdate?.native && appUpdate?.kind === 'major' ? 'is-major' : ''}`} disabled={(!downloadedUpdateReady && !networkOnline) || updateInstalling} onClick={() => onOpenStudioUpdate?.(appUpdate?.url)} title={updateInstalling ? 'Update in progress' : downloadedUpdateReady ? `Install ARC Studio ${downloadedUpdateReady.version}` : !networkOnline ? 'Reconnect to check for the update' : appUpdate.native ? `${appUpdate.title} · download and install` : `${appUpdate.title} · open release`} aria-label={downloadedUpdateReady ? `Install ARC Studio ${downloadedUpdateReady.version}` : appUpdate.native ? `${appUpdate.title}. Update ARC Studio` : `${appUpdate.title}. Open release page`}><Download size={13} /><span>{downloadedUpdateReady ? 'Install' : appUpdate.native ? 'Update' : appUpdate.kind === 'major' ? 'Major update' : appUpdate.kind === 'feature' ? 'Feature update' : 'Maintenance update'}</span></button>}
        {!networkOnline && <span className="network-offline-indicator" role="status"><WifiOff size={12} /><span>No internet</span></span>}
        <div className={`gateway-status ${connected ? 'is-online' : botStatus === 'CONNECTING' ? 'is-pending' : botStatus === 'ERROR' ? 'is-error' : ''}`}>
          <span className="status-indicator" />
          <button className="gateway-copy" onClick={onOpenBotSettings} title="App settings and profile" aria-label="Open app settings and profile">
            <span className="gateway-label">Gateway</span>
            <span className="gateway-value">{botProfile?.application?.name || botProfile?.global_name || botProfile?.username || statusLabel}{botProfile?.verifiedBot === true && <Check className="verified-app-check" size={12} strokeWidth={3} aria-label="Discord-verified app" title="Discord-verified app" />}</span>
          </button>
          <button className="gateway-action" disabled={botStatus === 'CONNECTING' || (!networkOnline && !connected)} onClick={connected ? onStopBot : onStartBot} title={connected ? 'Disconnect gateway' : !networkOnline ? 'Gateway connection is unavailable offline' : botStatus === 'CONNECTING' ? 'Connecting…' : 'Connect gateway'} aria-label={connected ? 'Disconnect gateway' : !networkOnline ? 'Connect gateway unavailable offline' : 'Connect gateway'}>
            {connected ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          </button>
        </div>

        <span className="topbar-separator" />
        <button
          className={`topbar-icon-button topbar-lock-button ${isLocked ? 'is-selected' : ''}`}
          onClick={onToggleLock}
          onContextMenu={(event) => {
            event.preventDefault();
            if (localWorkspace) return;
            const width = 228 * uiScale;
            const height = 88 * uiScale;
            setLockMenu({
              x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)) / uiScale,
              y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)) / uiScale
            });
          }}
          title={lockTitle}
          aria-label={lockTitle}
          aria-pressed={isLocked}
          disabled={!onToggleLock}
        >
          {isLocked ? <LockKeyhole size={16} /> : <LockOpen size={16} />}
          {isSharedLocked && <span className="topbar-lock-shared-badge" title={`Locked for everyone${sharedLockUsername ? ` by ${sharedLockUsername}` : ''}`}><Users size={9} /></span>}
        </button>
        {lockMenu && createPortal(<div ref={lockMenuRef} className="graph-context-menu lock-context-menu" style={{ left: lockMenu.x, top: lockMenu.y, transform: `scale(${uiScale})`, transformOrigin: 'top left' }} onPointerDown={(event) => event.stopPropagation()}>
          {isSharedLocked && <div className="context-menu-heading lock-context-status"><LockKeyhole size={13} /><span>Locked for everyone{sharedLockUsername ? ` by ${sharedLockUsername}` : ''}</span></div>}
          <button disabled={!onToggleSharedLock} title={!onToggleSharedLock ? 'Connect to an editable shared workspace to change this lock' : ''} onClick={() => { onToggleSharedLock?.(); setLockMenu(null); }}>
            <Users size={14} /> {isSharedLocked ? 'Unlock for everyone' : 'Lock for everyone'}
          </button>
        </div>, document.body)}
        {uploadProgress && <div className="topbar-upload-progress" role="status" aria-live="polite"><span>Uploading attachments</span><progress max="100" value={uploadProgress.percent} /><b>{uploadProgress.percent}%</b></div>}
        {!hideGraphSave && (activeGraphUnsaved || showSavedFeedback) && <button className={`save-button ${showSavedFeedback ? 'is-saved' : ''}`} onClick={showSavedFeedback ? undefined : onSaveGraph} disabled={showSavedFeedback} title={showSavedFeedback ? 'Saved' : `Save graph (${shortcutModifier} + S)`}><>{showSavedFeedback ? <Check size={15} /> : <Save size={15} />}<span>{showSavedFeedback ? 'Saved' : 'Save'}</span></></button>}

        {!desktopMode && <div className="profile-menu">
          <button className="profile-trigger" title={`${currentUser?.username || 'Account'} · ${currentUser?.role || ''}`}>
            <span className={`profile-avatar ${profileInitial && profileColor ? 'has-initial' : ''}`} style={profileInitial && profileColor ? { '--collaborator-color': profileColor, '--collaborator-text-color': getContrastTextColor(profileColor), color: getContrastTextColor(profileColor) } : undefined}>{useProfileAvatarImage ? <img src={apiUrl(currentUser.avatar)} alt="" /> : profileInitial && profileColor ? profileInitial : <CircleUserRound size={17} />}</span>
            <span className="profile-name">{currentUser?.username || 'Account'}</span>
            <ChevronDown size={13} className="profile-chevron" />
          </button>
          <div className="profile-popover" role="menu" aria-label="Account menu">
            {onOpenSettings && <button onClick={onOpenSettings}><Settings2 size={15} /> Editor settings{serverUpdateAvailable && <span className="profile-menu-update-dot" aria-label="ARC Studio Server update available" />}</button>}
            {desktopMode && <button onClick={onSwitchWorkspace}><ArrowLeftRight size={15} /> Switch workspace</button>}
            {canManageTeam && <button onClick={onOpenUsers}><Users size={15} /> Team access</button>}
            <button onClick={onLogout}><LogOut size={15} /> Sign out</button>
          </div>
        </div>}
      </div>
    </header>
  );
}
