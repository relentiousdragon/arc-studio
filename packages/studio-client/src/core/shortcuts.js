export const DEFAULT_SHORTCUTS = {
  newGraph: 'mod+t',
  newBlankGraph: 'mod+shift+t',
  switchTabNext: 'ctrl+tab',
  switchTabPrevious: 'ctrl+shift+tab',
  closeTab: 'mod+w',
  connectGateway: 'f5',
  cycleTheme: 'f7',
  cycleThemePrevious: 'shift+f7',
  renameNode: 'mod+r',
  reloadStudio: 'mod+shift+r',
  toggleConsole: 'mod+shift+j',
  togglePreviewMode: 'l',
  toggleEditorLock: 'ctrl+l',
  addNode: 'shift+a',
  arrangeNodes: 'shift+r',
  toggleLibrary: 'shift+l',
  openSearch: 'mod+k',
  addNote: 'n',
  emojiPicker: 'mod+shift+.',
  exportBot: 'mod+shift+e',
  saveGraph: 'mod+s',
  undo: 'mod+z',
  redo: 'mod+shift+z'
};

export function getDefaultShortcut(action, platform = '') {
  const browserMac = platform === 'browser' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  if (action === 'toggleEditorLock' && platform === 'browser' && !browserMac) return 'ctrl+shift+l';
  if (action === 'redo' && platform !== 'macos' && !browserMac) return 'mod+y';
  return DEFAULT_SHORTCUTS[action] || '';
}

const keyAliases = { ' ': 'space', '+': 'plus', '-': 'minus', ',': 'comma', '.': 'period', '/': 'slash', '\\': 'backslash', '[': 'bracketleft', ']': 'bracketright' };
const codeAliases = { Comma: 'comma', Period: 'period', Slash: 'slash', Backslash: 'backslash', BracketLeft: 'bracketleft', BracketRight: 'bracketright' };
const displayAliases = { plus: '+', minus: '−', comma: ',', period: '.', slash: '/', backslash: '\\', bracketleft: '[', bracketright: ']' };
const arrowLabels = { arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' };
const normalizeKey = (key) => keyAliases[key] || key.toLowerCase();
const getEventKey = (event) => codeAliases[event.code] || normalizeKey(event.key);
//
export function normalizeShortcutBinding(binding, platform = '') {
  const parts = String(binding || '').toLowerCase().split('+').filter(Boolean);
  const key = normalizeKey(parts.pop() || '');
  const mac = platform === 'macos' || (platform === 'browser' && /Mac|iPhone|iPad/.test(navigator.platform || ''));
  const modifiers = new Set(parts.map((part) => part === 'mod' ? (mac ? 'meta' : 'ctrl') : part));
  return [...['meta', 'ctrl', 'alt', 'shift'].filter((modifier) => modifiers.has(modifier)), key].join('+');
}

export function shortcutMatches(event, binding) {
  if (!binding) return false;
  const parts = String(binding).toLowerCase().split('+');
  const key = normalizeKey(parts.at(-1));
  const wantsMod = parts.includes('mod');
  const wantsCtrl = parts.includes('ctrl');
  const wantsShift = parts.includes('shift');
  const wantsAlt = parts.includes('alt');
  const hasMod = event.metaKey || event.ctrlKey;
  return getEventKey(event) === key
    && (wantsCtrl ? event.ctrlKey && !event.metaKey : hasMod === wantsMod)
    && event.shiftKey === wantsShift
    && event.altKey === wantsAlt;
}

export function formatShortcut(binding, platform = '') {
  const mac = platform === 'macos' || (platform === 'browser' && /Mac|iPhone|iPad/.test(navigator.platform || ''));
  return String(binding || '').split('+').map((part) => {
    if (part === 'mod') return mac ? '⌘' : 'Ctrl';
    if (part === 'ctrl') return 'Ctrl';
    if (part === 'shift') return mac ? '⇧' : 'Shift';
    if (part === 'alt') return mac ? '⌥' : 'Alt';
    if (part === 'space') return 'Space';
    if (displayAliases[part]) return displayAliases[part];
    if (arrowLabels[part]) return arrowLabels[part];
    return part.length === 1 ? part.toUpperCase() : part;
  }).join(mac && !String(binding || '').toLowerCase().split('+').includes('ctrl') ? '' : ' + ');
}

export function shortcutFromEvent(event) {
  const modifiers = [];
  if (event.metaKey) modifiers.push('mod');
  else if (event.ctrlKey) modifiers.push('ctrl');
  if (event.shiftKey) modifiers.push('shift');
  if (event.altKey) modifiers.push('alt');
  const key = event.key.toLowerCase();
  if (['control', 'meta', 'shift', 'alt'].includes(key)) return null;
  const normalized = getEventKey(event);
  return [...modifiers, normalized].join('+');
}

export function getShortcutReservation(binding, platform = '') {
  if (!binding) return '';
  const normalized = normalizeShortcutBinding(binding, platform);
  const appReservations = [
    ['mod+a', 'Select nodes is an app shortcut and cannot be reassigned here.'],
    ['mod+shift+a', 'Select visible nodes is an app shortcut and cannot be reassigned here.'],
    ['mod+c', 'Copy node is an app shortcut and cannot be reassigned here.'],
    ['mod+v', 'Paste node is an app shortcut and cannot be reassigned here.'],
    ['mod+plus', 'Increase UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+shift+plus', 'Increase UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+=', 'Increase UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+shift+=', 'Increase UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+minus', 'Decrease UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+shift+minus', 'Decrease UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+_', 'Decrease UI scale is an app shortcut and cannot be reassigned here.'],
    ['mod+shift+_', 'Decrease UI scale is an app shortcut and cannot be reassigned here.'],
    ['delete', 'Delete node is an app shortcut and cannot be reassigned here.'],
    ['backspace', 'Delete node is an app shortcut and cannot be reassigned here.'],
    ['f', 'Fit canvas is an app shortcut and cannot be reassigned here.'],
    ['mod+f', 'Find is reserved for the active sidebar or canvas.'],
    ['mod+g', 'Find navigation is reserved for the active text editor or canvas.'],
    ['mod+shift+g', 'Find navigation is reserved for the active text editor or canvas.'],
    ['shift+g', 'Create tag group is an app shortcut and cannot be reassigned here.'],
    ['space', 'Space-drag canvas panning is an app shortcut and cannot be reassigned here.'],
    ['escape', 'Escape is used to dismiss app panels and cancel canvas actions.']
  ];
  const appReservation = appReservations.find(([reserved]) => normalizeShortcutBinding(reserved, platform) === normalized);
  if (appReservation) return appReservation[1];
  if (['windows', 'linux'].includes(platform)) {
    const systemReservations = [
      ['alt+f4', 'Close window is reserved by the operating system.'],
      ['ctrl+alt+delete', 'System security options are reserved by the operating system.']
    ];
    const systemReservation = systemReservations.find(([reserved]) => normalizeShortcutBinding(reserved, platform) === normalized);
    if (systemReservation) return systemReservation[1];
  }
  if (platform === 'linux') {
    const desktopReservations = [
      ['ctrl+alt+arrowleft', 'Switch workspace is reserved by the desktop environment.'],
      ['ctrl+alt+arrowright', 'Switch workspace is reserved by the desktop environment.'],
      ['ctrl+alt+l', 'Lock screen is reserved by the desktop environment.']
    ];
    const desktopReservation = desktopReservations.find(([reserved]) => normalizeShortcutBinding(reserved, platform) === normalized);
    if (desktopReservation) return desktopReservation[1];
  }
  if (platform !== 'macos') return '';
  const parts = normalized.split('+');
  const key = parts.at(-1);
  const has = (modifier) => parts.includes(modifier);
  const command = has('meta');
  const shift = has('shift');
  const alt = has('alt');
  const control = has('ctrl');
  if (command && key === 'tab') return '⌘+Tab is reserved by macOS for switching apps.';
  if (command && key === 'space' && !alt && !shift) return '⌘+Space is reserved by macOS for Spotlight.';
  if (command && alt && key === 'escape') return '⌘+Option+Esc is reserved by macOS.';
  if (command && shift && ['3', '4', '5', '6'].includes(key) && !alt) return 'That screenshot shortcut is reserved by macOS.';
  if (control && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'f2', 'f3', 'f4'].includes(key) && !shift && !alt) return 'That Control shortcut is reserved by macOS.';
  return '';
}

export function getBrowserShortcutReservation(binding, platform = '') {
  if (!binding) return '';
  const normalized = normalizeShortcutBinding(binding, platform);
  const browserReservations = [
    ['mod+t', 'New browser tab is reserved by the browser.'],
    ['mod+w', 'Close browser tab is reserved by the browser.'],
    ['mod+shift+t', 'Reopen closed browser tab is reserved by the browser.'],
    ['mod+shift+w', 'Close browser window is reserved by the browser.'],
    ['mod+n', 'New browser window is reserved by the browser.'],
    ['mod+shift+n', 'New private browser window is reserved by the browser.'],
    ['mod+q', 'Quit browser is reserved by the browser.'],
    ['mod+l', 'Focus address bar is reserved by the browser.'],
    ['mod+o', 'Open file is reserved by the browser.'],
    ['mod+p', 'Print is reserved by the browser.'],
    ['mod+s', 'Save page is reserved by the browser.'],
    ['mod+k', 'Browser search is reserved by the browser.'],
    ['mod+shift+j', 'Browser developer tools are reserved by the browser.'],
    ['mod+r', 'Reload page is reserved by the browser.'],
    ['mod+shift+r', 'Reload page is reserved by the browser.'],
    ['mod+tab', 'Switch browser tab is reserved by the browser.'],
    ['mod+shift+tab', 'Switch browser tab is reserved by the browser.'],
    ['mod+pageup', 'Switch browser tab is reserved by the browser.'],
    ['mod+pagedown', 'Switch browser tab is reserved by the browser.'],
    ['mod+shift+delete', 'Clear browsing data is reserved by the browser.'],
    ['alt+f4', 'Close window is reserved by the operating system.'],
    ['alt+arrowleft', 'Browser back is reserved by the browser.'],
    ['alt+arrowright', 'Browser forward is reserved by the browser.'],
    ['f5', 'Reload page is reserved by the browser.'],
    ['shift+f5', 'Hard reload is reserved by the browser.'],
    ['mod+f5', 'Hard reload is reserved by the browser.']
  ];
  return browserReservations.find(([reserved]) => normalizeShortcutBinding(reserved, platform) === normalized)?.[1] || '';
}
