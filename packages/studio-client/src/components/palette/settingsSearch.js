const SETTINGS = [
  ['canvas-quality', 'canvas', 'Canvas quality', 'Canvas behavior', 'auto fast optimal quality rendering performance sharp'],
  ['node-abstraction', 'canvas', 'Node abstraction', 'Canvas behavior', 'abstract nodes low zoom semantic zoom'],
  ['canvas-minimap', 'canvas', 'Show minimap', 'Canvas behavior', 'graph overview viewport navigator shift space'],
  ['canvas-sections-notes', 'canvas', 'Show Sections and Notes bar', 'Canvas behavior', 'graph sections notes list top left'],
  ['snap-to-grid', 'canvas', 'Snap to grid', 'Canvas behavior', 'align nodes while dragging'],
  ['zoom-canvas-wheel', 'canvas', 'Zoom with mouse wheel', 'Canvas behavior', 'zoom ctrl command trackpad'],
  ['right-click-pan', 'canvas', 'Right-click to pan canvas', 'Canvas behavior', 'context menu mouse pan'],
  ['canvas-grid', 'canvas', 'Canvas grid', 'Canvas behavior', 'dot pattern background'],
  ['execution-pulse', 'canvas', 'Execution pulse', 'Canvas behavior', 'animate active connections wires'],
  ['magnetic-sockets', 'canvas', 'Magnetic sockets', 'Canvas behavior', 'wire placement snapping'],
  ['progressive-socket-reveal', 'canvas', 'Reveal extra sockets on demand', 'Canvas behavior', 'progressive socket pins'],
  ['pin-descriptions', 'canvas', 'Always show socket hints', 'Canvas behavior', 'pin descriptions hover'],
  ['double-click-wire-cut', 'canvas', 'Double-click wires to cut', 'Canvas behavior', 'reroute wire'],
  ['modifier-wire-cut', 'canvas', 'Cut wires with a modifier', 'Canvas behavior', 'option alt cut connection'],
  ['connection-style', 'canvas', 'Connection style', 'Canvas behavior', 'wire bezier straight'],
  ['reduce-motion', 'canvas', 'Reduce motion', 'Canvas behavior', 'accessibility animation'],
  ['ui-scale', 'canvas', 'UI scale', 'Canvas behavior', 'interface zoom size'],
  ['font-scale', 'canvas', 'Font scale', 'Canvas behavior', 'text size'],
  ['debug-mode', 'canvas', 'Debug mode', 'Canvas behavior', 'diagnostics renderer performance'],

  ['appearance', 'interface', 'Appearance', 'Appearance and interaction', 'system light dark mode'],
  ['theme-palette', 'interface', 'Color palette', 'Appearance and interaction', 'theme colors custom theme import'],
  ['theme-import', 'interface', 'Import theme', 'Appearance and interaction', 'theme file arc theme'],
  ['app-icon', 'interface', 'App icon', 'Appearance and interaction', 'application icon theme', { excludeWhenCustomTheme: true }],
  ['high-contrast', 'interface', 'High contrast mode', 'Appearance and interaction', 'accessibility stronger text border'],
  ['selected-node-outline-colors', 'interface', 'Theme color for selected node outlines', 'Appearance and interaction', 'node selection accent'],
  ['pin-wire-colors', 'interface', 'Theme colors for pins and wires', 'Appearance and interaction', 'data pin exec connection'],
  ['cursor-trail', 'interface', 'Cursor trail', 'Appearance and interaction', 'sparkle pointer trail', { cursorTrail: true }],
  ['interface-sounds', 'interface', 'Interface sounds', 'Appearance and interaction', 'audio controls notifications'],
  ['resize-dock-on-scroll', 'interface', 'Resize dock while scrolling', 'Appearance and interaction', 'control dock trackpad wheel'],
  ['frequently-used-library', 'interface', 'Frequently used library items', 'Appearance and interaction', 'recent graphs nodes'],
  ['native-context-menus', 'interface', 'Native context menus', 'Native desktop behavior', 'operating system right click', { desktop: true }],
  ['native-prompt-windows', 'interface', 'Native prompt windows', 'Native desktop behavior', 'separate text graph name dialogs', { desktop: true }],
  ['native-confirmation-dialogs', 'interface', 'Native confirmation dialogs', 'Native desktop behavior', 'save discard os prompts', { desktop: true }],
  ['background-notifications', 'interface', 'Background notifications', 'Native desktop behavior', 'system notification permission', { desktop: true }],
  ['compact-context-menus', 'interface', 'Compact context menus', 'Appearance and interaction', 'dense right click menu'],
  ['compact-nodes', 'interface', 'Compact nodes', 'Appearance and interaction', 'node cards hide unused fields'],

  ['auto-save', 'collaboration', 'Auto-save graphs', 'Graph synchronization', 'persist unsaved changes', { localWorkspace: true }],
  ['auto-save-interval', 'collaboration', 'Save interval', 'Graph synchronization', 'auto save seconds frequency', { localWorkspace: true }],
  ['idle-disconnect', 'collaboration', 'Disconnect after inactivity', 'Idle sessions', 'sign out timeout idle', { notLocalDesktop: true }],
  ['allow-unknown-clients', 'collaboration', 'Allow unknown clients', 'Client access', 'compatible apps access workspace', { externalWorkspace: true }],
  ['automatic-snapshots', 'collaboration', 'Automatic snapshots', 'Automatic snapshots', 'checkpoint graph backups'],
  ['snapshot-interval', 'collaboration', 'Snapshot interval', 'Automatic snapshots', 'checkpoint frequency'],
  ['snapshot-retention', 'collaboration', 'Snapshot history retention', 'Automatic snapshots', 'keep checkpoint history days forever'],
  ['keep-chat-visible', 'collaboration', 'Keep chat visible', 'Graph chat', 'collaborator messages feed'],
  ['hide-canvas-bubbles', 'collaboration', 'Hide canvas bubbles', 'Graph chat', 'chat messages feed'],
  ['workspace-latency', 'collaboration', 'Show workspace latency', 'Status bar', 'round trip time network'],

  ['file-retention', 'logs', 'File retention', 'Project logs', 'log rotation days forever', { notLocalDesktop: true }],
  ['discord-activity-log', 'logs', 'Send activity to Discord', 'Discord activity log', 'activity webhook delivery', { notLocalDesktop: true }],
  ['activity-webhook-url', 'logs', 'Activity webhook URL', 'Discord activity log', 'discord webhook destination', { notLocalDesktop: true }],

  ['discord-rpc', 'discord', 'Show ARC Studio on Discord', 'Discord Rich Presence', 'rpc activity status', { desktop: true }],
  ['rpc-hide-workspace', 'discord', 'Hide workspace name', 'Discord Rich Presence privacy', 'redact presence', { desktop: true }],
  ['rpc-hide-project', 'discord', 'Hide project name', 'Discord Rich Presence privacy', 'redact presence', { desktop: true }],
  ['rpc-hide-graph', 'discord', 'Hide graph name', 'Discord Rich Presence privacy', 'redact presence', { desktop: true }],
  ['rpc-hide-bot', 'discord', 'Hide bot name', 'Discord Rich Presence privacy', 'redact presence', { desktop: true }],

  ['auto-update-checks', 'about', 'Check for updates automatically', 'Updates', 'release update download'],
  ['check-updates-now', 'about', 'Check for updates now', 'Updates', 'manual update check', { desktop: true, localWorkspace: true }],
  ['passkeys', 'security', 'Passkeys', 'Security', 'webauthn passwordless sign in', { externalWorkspace: true, passkeys: true }],
  ['reset-local-data', 'about', 'Reset Local Workspace data', 'Local data', 'delete local projects restart', { desktop: true, localWorkspace: true }]
];

const SHORTCUT_SETTINGS = [
  ['newGraph', 'New graph'], ['newBlankGraph', 'New blank graph'], ['switchTabNext', 'Next graph tab'],
  ['switchTabPrevious', 'Previous graph tab'], ['closeTab', 'Close active graph tab'], ['connectGateway', 'Connect / disconnect gateway'],
  ['cycleTheme', 'Cycle color palette'], ['cycleThemePrevious', 'Cycle color palette backward'], ['renameNode', 'Rename node'],
  ['reloadStudio', 'Reload ARC Studio'], ['toggleConsole', 'Toggle server console'], ['addNode', 'Add node'],
  ['arrangeNodes', 'Arrange nodes'], ['toggleLibrary', 'Toggle Library'], ['openSearch', 'Open node search'],
  ['addNote', 'Add note'], ['emojiPicker', 'Open emoji picker'], ['exportBot', 'Export bot'],
  ['saveGraph', 'Save graph'], ['undo', 'Undo'], ['redo', 'Redo']
];
// can you find me?
export function getEditorSettingsSearchItems({
  desktopMode = false,
  localWorkspace = false,
  externalWorkspace = true,
  passkeysSupported = false,
  customTheme = false,
  cursorTrailAvailable = false
} = {}) {
  const context = { desktopMode, localWorkspace, externalWorkspace, passkeysSupported, customTheme, cursorTrailAvailable };
  const available = SETTINGS.filter(([, , , , , conditions]) => {
    if (!conditions) return true;
    if (conditions.desktop && !context.desktopMode) return false;
    if (conditions.localWorkspace && !context.localWorkspace) return false;
    if (conditions.notLocalDesktop && context.desktopMode && context.localWorkspace) return false;
    if (conditions.externalWorkspace && !context.externalWorkspace) return false;
    if (conditions.passkeys && !context.passkeysSupported) return false;
    if (conditions.excludeWhenCustomTheme && context.customTheme) return false;
    if (conditions.cursorTrail && !context.cursorTrailAvailable) return false;
    return true;
  }).map(([targetId, tab, label, section, searchTerms]) => ({
    id: `setting:${targetId}`,
    kind: 'setting',
    group: 'Settings',
    label,
    detail: section,
    searchFields: [label, section, searchTerms, 'editor settings preferences toggle option'],
    targetId,
    tab
  }));
  const shortcuts = SHORTCUT_SETTINGS
    .filter(([key]) => (key !== 'arrangeNodes' || desktopMode && localWorkspace) && (key !== 'saveGraph' || !desktopMode || localWorkspace))
    .map(([key, label]) => ({
      id: `setting:shortcut-${key}`,
      kind: 'setting',
      group: 'Settings',
      label: `${label} shortcut`,
      detail: 'Keyboard shortcuts',
      searchFields: [label, 'shortcut hotkey key binding customize'],
      targetId: `shortcut-${key}`,
      tab: 'shortcuts'
    }));
  return [...available, ...shortcuts];
}
