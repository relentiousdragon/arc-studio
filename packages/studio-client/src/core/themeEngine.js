import { DEFAULT_THEME_CURSOR_TRAIL_PROFILE, DEFAULT_THEME_SOUND_PROFILE, THEME_TOKEN_KEYS, validateThemeCursorTrailProfile, validateThemeDocument } from './customTheme.js';

const ACTIVE_THEME_SOUND_PROFILES = new WeakMap();

const DEFAULT_PALETTE = {
  dark: {},
  light: {}
};

const PALETTES = {
  cappuccino: {
    label: 'Cappuccino',
    description: '1',
    swatches: ['#211b19', '#342824', '#d6a77d'],
    dark: {
      page: '#171311', chrome: '#1d1815', chromeRaised: '#29211d', panel: '#211b18', panelRaised: '#302722', panelHover: '#3b3029', field: '#191513', canvas: '#15110f',
      line: '#493a32', lineSoft: '#382d27', lineStrong: '#635044', text: '#f2e9df', textSecondary: '#d1c0ae', muted: '#a38f7c', faint: '#806d5c',
      accent: '#d6a77d', accentStrong: '#efbb8d', accentSoft: 'rgba(214, 167, 125, .18)', accentSecondary: '#c691b1', accentSecondarySoft: 'rgba(198, 145, 177, .16)', splashAmbiencePrimary: '#bd9d83', splashAmbienceSecondary: '#c691b1', accentContrast: '#211611', focusRing: 'rgba(239, 187, 141, .58)',
      wireExec: '#f3d7b9', success: '#91c5a1', warning: '#e8b96d', danger: '#e58b83',
      editorBg: '#191512', editorText: '#f0e4d8', editorGutterText: '#927d6c', editorDivider: 'rgba(255, 235, 215, .10)', editorCaret: '#f8dfc7', editorSelection: 'rgba(214, 167, 125, .28)',
      shadow: '0 18px 56px rgba(12, 8, 6, .48)', shadowSoft: '0 5px 18px rgba(12, 8, 6, .28)', sidebarShadow: '14px 0 32px rgba(12, 8, 6, .34)', gridDot: 'color-mix(in srgb, #bd9d83 46%, transparent)'
    },
    light: {
      page: '#eee7df', chrome: '#f5f0e9', chromeRaised: '#fffaf3', panel: '#fffaf4', panelRaised: '#f5eee6', panelHover: '#ece1d5', field: '#f2eae1', canvas: '#f3ede6',
      line: '#d8c9ba', lineSoft: '#e6dacf', lineStrong: '#bda995', text: '#30251e', textSecondary: '#59483b', muted: '#776454', faint: '#978675',
      accent: '#98603c', accentStrong: '#794725', accentSoft: 'rgba(152, 96, 60, .14)', accentSecondary: '#855774', accentSecondarySoft: 'rgba(133, 87, 116, .12)', splashAmbiencePrimary: '#98603c', splashAmbienceSecondary: '#855774', accentContrast: '#fffaf4', focusRing: 'rgba(121, 71, 37, .42)',
      wireExec: '#6b5547', success: '#347352', warning: '#8a5b12', danger: '#a63f3a',
      editorBg: '#fbf7f1', editorText: '#30251e', editorGutterText: '#897b6e', editorDivider: 'rgba(65, 45, 29, .12)', editorCaret: '#30251e', editorSelection: 'rgba(152, 96, 60, .19)',
      shadow: '0 18px 56px rgba(57, 39, 25, .15)', shadowSoft: '0 5px 18px rgba(57, 39, 25, .08)', sidebarShadow: '14px 0 32px rgba(57, 39, 25, .13)', gridDot: 'color-mix(in srgb, #816b58 42%, transparent)'
    }
  },
  crimson: {
    label: 'Crimson',
    description: '2',
    swatches: ['#1b1216', '#2d1c22', '#f05268'],
    dark: {
      page: '#140e11', chrome: '#1b1216', chromeRaised: '#27191e', panel: '#20161a', panelRaised: '#2b1d22', panelHover: '#38252b', field: '#181115', canvas: '#110c0f',
      line: '#493039', lineSoft: '#35242a', lineStrong: '#63404b', text: '#f4e9ec', textSecondary: '#d4bdc4', muted: '#a78992', faint: '#80636d',
      accent: '#f05268', accentStrong: '#ff7184', accentSoft: 'rgba(240, 82, 104, .18)', accentSecondary: '#f4b65f', accentSecondarySoft: 'rgba(244, 182, 95, .16)', splashAmbiencePrimary: '#f05268', splashAmbienceSecondary: '#f4b65f', accentContrast: '#260d13', focusRing: 'rgba(255, 113, 132, .56)',
      wireExec: '#ffd5dc', success: '#7ec6a0', warning: '#e8b768', danger: '#ff8793',
      editorBg: '#181115', editorText: '#f4e9ec', editorGutterText: '#8d737b', editorDivider: 'rgba(255, 230, 236, .10)', editorCaret: '#ffe8ed', editorSelection: 'rgba(240, 82, 104, .28)',
      shadow: '0 18px 56px rgba(12, 5, 8, .5)', shadowSoft: '0 5px 18px rgba(12, 5, 8, .3)', sidebarShadow: '14px 0 32px rgba(12, 5, 8, .36)', gridDot: 'color-mix(in srgb, #b07d89 44%, transparent)'
    },
    light: {
      page: '#f0e8eb', chrome: '#f8f2f4', chromeRaised: '#fffafb', panel: '#fffafb', panelRaised: '#f7eff2', panelHover: '#f0e2e7', field: '#f6edf0', canvas: '#f7f1f3',
      line: '#dfcbd2', lineSoft: '#eadce1', lineStrong: '#c7aeb8', text: '#2c1b21', textSecondary: '#573943', muted: '#765c65', faint: '#957d85',
      accent: '#b4233b', accentStrong: '#92182e', accentSoft: 'rgba(180, 35, 59, .13)', accentSecondary: '#87551d', accentSecondarySoft: 'rgba(135, 85, 29, .12)', splashAmbiencePrimary: '#b4233b', splashAmbienceSecondary: '#87551d', accentContrast: '#fffafb', focusRing: 'rgba(146, 24, 46, .42)',
      wireExec: '#674651', success: '#286b4a', warning: '#87560d', danger: '#a42335',
      editorBg: '#fffafb', editorText: '#2c1b21', editorGutterText: '#8d7a81', editorDivider: 'rgba(75, 39, 51, .12)', editorCaret: '#2c1b21', editorSelection: 'rgba(180, 35, 59, .17)',
      shadow: '0 18px 56px rgba(53, 27, 37, .15)', shadowSoft: '0 5px 18px rgba(53, 27, 37, .08)', sidebarShadow: '14px 0 32px rgba(53, 27, 37, .12)', gridDot: 'color-mix(in srgb, #795965 42%, transparent)'
    }
  },
  'neon-chiral': {
    label: 'Neon Chiral',
    description: '3',
    swatches: ['#10151c', '#19212b', '#52e6cf'],
    dark: {
      page: '#0c1117', chrome: '#111821', chromeRaised: '#19232d', panel: '#141d26', panelRaised: '#1d2934', panelHover: '#263540', field: '#101820', canvas: '#0a1016',
      line: '#30414c', lineSoft: '#23323c', lineStrong: '#46606c', text: '#e8f5f5', textSecondary: '#b7d1d2', muted: '#829fa4', faint: '#607a80',
      accent: '#52e6cf', accentStrong: '#82ffe9', accentSoft: 'rgba(82, 230, 207, .16)', accentSecondary: '#b385ff', accentSecondarySoft: 'rgba(179, 133, 255, .16)', splashAmbiencePrimary: '#52e6cf', splashAmbienceSecondary: '#b385ff', accentContrast: '#071a19', focusRing: 'rgba(130, 255, 233, .62)',
      wireExec: '#c8fff6', success: '#68dba5', warning: '#f2c66c', danger: '#ff8298',
      editorBg: '#0e151c', editorText: '#e8f5f5', editorGutterText: '#708991', editorDivider: 'rgba(198, 248, 246, .10)', editorCaret: '#d7fff8', editorSelection: 'rgba(82, 230, 207, .24)',
      shadow: '0 18px 56px rgba(2, 8, 13, .52)', shadowSoft: '0 5px 18px rgba(2, 8, 13, .30)', sidebarShadow: '14px 0 32px rgba(2, 8, 13, .38)', gridDot: 'color-mix(in srgb, #83b6bc 48%, transparent)'
    },
    light: {
      page: '#e8f0f1', chrome: '#f1f7f7', chromeRaised: '#fbffff', panel: '#fbffff', panelRaised: '#eef5f5', panelHover: '#e1eeee', field: '#edf4f4', canvas: '#f0f6f6',
      line: '#c9d9da', lineSoft: '#dce8e8', lineStrong: '#a9c0c2', text: '#17292d', textSecondary: '#355157', muted: '#58757b', faint: '#789197',
      accent: '#007c70', accentStrong: '#00665d', accentSoft: 'rgba(0, 124, 112, .13)', accentSecondary: '#7142a9', accentSecondarySoft: 'rgba(113, 66, 169, .12)', splashAmbiencePrimary: '#007c70', splashAmbienceSecondary: '#7142a9', accentContrast: '#ffffff', focusRing: 'rgba(0, 102, 93, .42)',
      wireExec: '#315e63', success: '#206c49', warning: '#80550c', danger: '#a52942',
      editorBg: '#f8fdfd', editorText: '#17292d', editorGutterText: '#71878b', editorDivider: 'rgba(29, 76, 79, .12)', editorCaret: '#17292d', editorSelection: 'rgba(0, 124, 112, .18)',
      shadow: '0 18px 56px rgba(22, 57, 60, .14)', shadowSoft: '0 5px 18px rgba(22, 57, 60, .08)', sidebarShadow: '14px 0 32px rgba(22, 57, 60, .12)', gridDot: 'color-mix(in srgb, #577e83 40%, transparent)'
    }
  },
  midnight: {
    label: 'Midnight',
    description: '4',
    swatches: ['#111827', '#1a2638', '#78aaff'],
    dark: {
      page: '#0d1420', chrome: '#121b29', chromeRaised: '#1b283a', panel: '#162131', panelRaised: '#202e42', panelHover: '#2a3a50', field: '#101a28', canvas: '#0b1320',
      line: '#2d3c50', lineSoft: '#202e40', lineStrong: '#43566f', text: '#e7eef9', textSecondary: '#b7c6dc', muted: '#8497b2', faint: '#62758e',
      accent: '#78aaff', accentStrong: '#9bc0ff', accentSoft: 'rgba(120, 170, 255, .18)', accentSecondary: '#5fd3cd', accentSecondarySoft: 'rgba(95, 211, 205, .16)', splashAmbiencePrimary: '#78aaff', splashAmbienceSecondary: '#5fd3cd', accentContrast: '#101c30', focusRing: 'rgba(155, 192, 255, .58)',
      wireExec: '#d8e6ff', success: '#77c9a4', warning: '#e9bd6d', danger: '#ed8792',
      editorBg: '#101927', editorText: '#e7eef9', editorGutterText: '#71839d', editorDivider: 'rgba(218, 232, 255, .10)', editorCaret: '#eaf2ff', editorSelection: 'rgba(120, 170, 255, .27)',
      shadow: '0 18px 56px rgba(3, 8, 17, .5)', shadowSoft: '0 5px 18px rgba(3, 8, 17, .3)', sidebarShadow: '14px 0 32px rgba(3, 8, 17, .36)', gridDot: 'color-mix(in srgb, #91a9c9 48%, transparent)'
    },
    light: {
      page: '#e8edf5', chrome: '#f2f5fa', chromeRaised: '#fbfdff', panel: '#fbfdff', panelRaised: '#eff3f8', panelHover: '#e3eaf3', field: '#eef2f7', canvas: '#f0f3f8',
      line: '#cbd5e2', lineSoft: '#dce4ee', lineStrong: '#adbdcf', text: '#1a2636', textSecondary: '#3e5068', muted: '#62748b', faint: '#8292a5',
      accent: '#3267b5', accentStrong: '#245398', accentSoft: 'rgba(50, 103, 181, .13)', accentSecondary: '#187b78', accentSecondarySoft: 'rgba(24, 123, 120, .12)', splashAmbiencePrimary: '#3267b5', splashAmbienceSecondary: '#187b78', accentContrast: '#ffffff', focusRing: 'rgba(36, 83, 152, .42)',
      wireExec: '#405977', success: '#286b4b', warning: '#87560d', danger: '#a33e4a',
      editorBg: '#f8faff', editorText: '#1a2636', editorGutterText: '#78869a', editorDivider: 'rgba(35, 61, 91, .12)', editorCaret: '#1a2636', editorSelection: 'rgba(50, 103, 181, .17)',
      shadow: '0 18px 56px rgba(29, 47, 74, .14)', shadowSoft: '0 5px 18px rgba(29, 47, 74, .08)', sidebarShadow: '14px 0 32px rgba(29, 47, 74, .12)', gridDot: 'color-mix(in srgb, #607b9c 42%, transparent)'
    }
  },
  sunset: {
    label: 'Sunset',
    description: '5',
    swatches: ['#1d151c', '#30202a', '#ff987b'],
    dark: {
      page: '#151015', chrome: '#1d151c', chromeRaised: '#2a1d27', panel: '#241922', panelRaised: '#33232f', panelHover: '#402b38', field: '#1a131a', canvas: '#120e14',
      line: '#493341', lineSoft: '#382631', lineStrong: '#624454', text: '#f5eaf0', textSecondary: '#d7c0ce', muted: '#a58b9b', faint: '#806879',
      accent: '#ff987b', accentStrong: '#ffb09a', accentSoft: 'rgba(255, 152, 123, .18)', accentSecondary: '#ffd166', accentSecondarySoft: 'rgba(255, 209, 102, .16)', splashAmbiencePrimary: '#ff987b', splashAmbienceSecondary: '#ffd166', accentContrast: '#2a1512', focusRing: 'rgba(255, 176, 154, .58)',
      wireExec: '#ffe0d3', success: '#83c69c', warning: '#ebbd6e', danger: '#f17f91',
      editorBg: '#1a131a', editorText: '#f5eaf0', editorGutterText: '#947d8e', editorDivider: 'rgba(255, 232, 244, .10)', editorCaret: '#fff0e9', editorSelection: 'rgba(255, 152, 123, .27)',
      shadow: '0 18px 56px rgba(12, 6, 12, .5)', shadowSoft: '0 5px 18px rgba(12, 6, 12, .3)', sidebarShadow: '14px 0 32px rgba(12, 6, 12, .36)', gridDot: 'color-mix(in srgb, #ba93a4 46%, transparent)'
    },
    light: {
      page: '#f1e9e9', chrome: '#faf3f1', chromeRaised: '#fffaf8', panel: '#fffaf8', panelRaised: '#f7eeec', panelHover: '#f1e3e0', field: '#f7eeeb', canvas: '#f8f1ee',
      line: '#dfceca', lineSoft: '#ecdedb', lineStrong: '#c7b0aa', text: '#302126', textSecondary: '#5a3f46', muted: '#795f65', faint: '#988187',
      accent: '#bd4e39', accentStrong: '#9c3b2b', accentSoft: 'rgba(189, 78, 57, .13)', accentSecondary: '#90531c', accentSecondarySoft: 'rgba(144, 83, 28, .12)', splashAmbiencePrimary: '#bd4e39', splashAmbienceSecondary: '#90531c', accentContrast: '#ffffff', focusRing: 'rgba(156, 59, 43, .42)',
      wireExec: '#674a4b', success: '#2e7049', warning: '#85550d', danger: '#a33243',
      editorBg: '#fffaf8', editorText: '#302126', editorGutterText: '#8b777a', editorDivider: 'rgba(75, 43, 43, .12)', editorCaret: '#302126', editorSelection: 'rgba(189, 78, 57, .17)',
      shadow: '0 18px 56px rgba(58, 31, 37, .14)', shadowSoft: '0 5px 18px rgba(58, 31, 37, .08)', sidebarShadow: '14px 0 32px rgba(58, 31, 37, .12)', gridDot: 'color-mix(in srgb, #87676a 42%, transparent)'
    }
  }
};

const makePalette = ({ label, description, swatches, lightSwatches, dark, light, base = 'midnight' }) => ({
  label,
  description,
  swatches,
  lightSwatches,
  dark: { ...PALETTES[base].dark, ...dark },
  light: { ...PALETTES[base].light, ...light }
});

Object.assign(PALETTES, {
  retro: makePalette({
    label: 'Retro',
    description: '6',
    swatches: ['#151a12', '#252c1d', '#c8e879'],
    lightSwatches: ['#e9ecd8', '#f6f7e9', '#596e2d'],
    dark: {
      page: '#11150f', chrome: '#171c13', chromeRaised: '#22271b', panel: '#1b2017', panelRaised: '#272e20', panelHover: '#323a28', field: '#141910', canvas: '#10140e',
      line: '#424a35', lineSoft: '#303729', lineStrong: '#5b6846', text: '#ebefd9', textSecondary: '#c4cba8', muted: '#969d76', faint: '#717956',
      accent: '#c8e879', accentStrong: '#d9f69a', accentSoft: 'rgba(200, 232, 121, .18)', accentSecondary: '#84b893', accentSecondarySoft: 'rgba(132, 184, 147, .16)', splashAmbiencePrimary: '#b5dc72', splashAmbienceSecondary: '#81b99a', accentContrast: '#1c2411', focusRing: 'rgba(217, 246, 154, .5)',
      wireExec: '#e5eabb', success: '#9ac88a', warning: '#e4c76e', danger: '#e89582',
      editorBg: '#151a12', editorText: '#ebefd9', editorGutterText: '#81896b', editorDivider: 'rgba(230, 239, 190, .10)', editorCaret: '#eff5d8', editorSelection: 'rgba(200, 232, 121, .24)',
      shadow: '0 18px 56px rgba(4, 8, 3, .52)', shadowSoft: '0 5px 18px rgba(4, 8, 3, .3)', sidebarShadow: '14px 0 32px rgba(4, 8, 3, .38)', gridDot: 'color-mix(in srgb, #adc582 44%, transparent)'
    },
    light: {
      page: '#e9ecd8', chrome: '#f3f4e6', chromeRaised: '#fffef4', panel: '#f9faee', panelRaised: '#eef0df', panelHover: '#e4e8d0', field: '#f0f2e3', canvas: '#f0f2e4',
      line: '#d1d6bd', lineSoft: '#e0e4d2', lineStrong: '#aeb99a', text: '#272c20', textSecondary: '#48513a', muted: '#667052', faint: '#828a6e',
      accent: '#596e2d', accentStrong: '#40541d', accentSoft: 'rgba(89, 110, 45, .14)', accentSecondary: '#477457', accentSecondarySoft: 'rgba(71, 116, 87, .12)', splashAmbiencePrimary: '#667c35', splashAmbienceSecondary: '#578267', accentContrast: '#fffef4', focusRing: 'rgba(64, 84, 29, .42)',
      wireExec: '#465137', success: '#356c43', warning: '#7c5c13', danger: '#9c463c',
      editorBg: '#fbfcf1', editorText: '#272c20', editorGutterText: '#818772', editorDivider: 'rgba(53, 64, 39, .12)', editorCaret: '#272c20', editorSelection: 'rgba(89, 110, 45, .17)',
      shadow: '0 18px 56px rgba(42, 48, 27, .14)', shadowSoft: '0 5px 18px rgba(42, 48, 27, .08)', sidebarShadow: '14px 0 32px rgba(42, 48, 27, .12)', gridDot: 'color-mix(in srgb, #65744b 40%, transparent)'
    }
  }),
  monotone: makePalette({
    label: 'Monotone',
    description: '7',
    swatches: ['#0d0d0d', '#202020', '#e1e1e1'],
    lightSwatches: ['#f1f1f1', '#ffffff', '#292929'],
    dark: {
      page: '#090909', chrome: '#101010', chromeRaised: '#1a1a1a', panel: '#141414', panelRaised: '#202020', panelHover: '#2a2a2a', field: '#0e0e0e', canvas: '#080808',
      line: '#363636', lineSoft: '#262626', lineStrong: '#555555', text: '#f1f1f1', textSecondary: '#c8c8c8', muted: '#999999', faint: '#777777',
      accent: '#dedede', accentStrong: '#ffffff', accentSoft: 'rgba(222, 222, 222, .16)', accentSecondary: '#929292', accentSecondarySoft: 'rgba(146, 146, 146, .14)', splashAmbiencePrimary: '#e6e6e6', splashAmbienceSecondary: '#9a9a9a', accentContrast: '#111111', focusRing: 'rgba(238, 238, 238, .52)',
      wireExec: '#eeeeee', success: '#d5d5d5', warning: '#bdbdbd', danger: '#a5a5a5',
      editorBg: '#101010', editorText: '#f1f1f1', editorGutterText: '#838383', editorDivider: 'rgba(245, 245, 245, .10)', editorCaret: '#ffffff', editorSelection: 'rgba(222, 222, 222, .22)',
      shadow: '0 18px 56px rgba(0, 0, 0, .56)', shadowSoft: '0 5px 18px rgba(0, 0, 0, .34)', sidebarShadow: '14px 0 32px rgba(0, 0, 0, .42)', gridDot: 'color-mix(in srgb, #a0a0a0 42%, transparent)'
    },
    light: {
      page: '#f1f1f1', chrome: '#f7f7f7', chromeRaised: '#ffffff', panel: '#ffffff', panelRaised: '#f3f3f3', panelHover: '#eaeaea', field: '#f6f6f6', canvas: '#f5f5f5',
      line: '#d6d6d6', lineSoft: '#e6e6e6', lineStrong: '#adadad', text: '#191919', textSecondary: '#454545', muted: '#666666', faint: '#858585',
      accent: '#292929', accentStrong: '#111111', accentSoft: 'rgba(41, 41, 41, .12)', accentSecondary: '#686868', accentSecondarySoft: 'rgba(104, 104, 104, .12)', splashAmbiencePrimary: '#363636', splashAmbienceSecondary: '#777777', accentContrast: '#ffffff', focusRing: 'rgba(30, 30, 30, .42)',
      wireExec: '#333333', success: '#4a4a4a', warning: '#666666', danger: '#777777',
      editorBg: '#ffffff', editorText: '#191919', editorGutterText: '#858585', editorDivider: 'rgba(25, 25, 25, .12)', editorCaret: '#191919', editorSelection: 'rgba(41, 41, 41, .15)',
      shadow: '0 18px 56px rgba(0, 0, 0, .12)', shadowSoft: '0 5px 18px rgba(0, 0, 0, .06)', sidebarShadow: '14px 0 32px rgba(0, 0, 0, .1)', gridDot: 'color-mix(in srgb, #777777 38%, transparent)'
    }
  }),
  kawaii: makePalette({
    label: 'Kawaii',
    description: '8',
    swatches: ['#211b2b', '#30263d', '#ff9fce'],
    lightSwatches: ['#fff0f7', '#fff9fc', '#c83982'],
    dark: {
      page: '#191522', chrome: '#211b2b', chromeRaised: '#2d253a', panel: '#261f32', panelRaised: '#332a42', panelHover: '#40334f', field: '#1e1929', canvas: '#171320',
      line: '#4d405d', lineSoft: '#382e46', lineStrong: '#685779', text: '#fbf0fa', textSecondary: '#ddc9e5', muted: '#b29cbd', faint: '#8d7c99',
      accent: '#ff9fce', accentStrong: '#ffb9dc', accentSoft: 'rgba(255, 159, 206, .19)', accentSecondary: '#b7a3ff', accentSecondarySoft: 'rgba(183, 163, 255, .17)', splashAmbiencePrimary: '#f58fc6', splashAmbienceSecondary: '#a995f4', accentContrast: '#321629', focusRing: 'rgba(255, 185, 220, .58)',
      wireExec: '#ffe1f1', success: '#8bd5bd', warning: '#efca83', danger: '#ff92a8',
      editorBg: '#211b2b', editorText: '#fbf0fa', editorGutterText: '#9987a5', editorDivider: 'rgba(255, 237, 255, .11)', editorCaret: '#fff4fc', editorSelection: 'rgba(255, 159, 206, .25)',
      shadow: '0 18px 56px rgba(12, 7, 18, .48)', shadowSoft: '0 5px 18px rgba(12, 7, 18, .28)', sidebarShadow: '14px 0 32px rgba(12, 7, 18, .35)', gridDot: 'color-mix(in srgb, #d3a6d5 44%, transparent)'
    },
    light: {
      page: '#fff0f7', chrome: '#fff6fa', chromeRaised: '#fffafd', panel: '#fff9fc', panelRaised: '#f9edf4', panelHover: '#f2e2ed', field: '#fff5fa', canvas: '#fff5fa',
      line: '#ead0df', lineSoft: '#f2e1ea', lineStrong: '#d4afc4', text: '#342238', textSecondary: '#62466b', muted: '#82678b', faint: '#a18ba8',
      accent: '#c83982', accentStrong: '#a7296c', accentSoft: 'rgba(200, 57, 130, .13)', accentSecondary: '#7055c8', accentSecondarySoft: 'rgba(112, 85, 200, .12)', splashAmbiencePrimary: '#d54f96', splashAmbienceSecondary: '#8064d3', accentContrast: '#ffffff', focusRing: 'rgba(167, 41, 108, .42)',
      wireExec: '#70485f', success: '#357d66', warning: '#895d16', danger: '#ad3e5e',
      editorBg: '#fffafd', editorText: '#342238', editorGutterText: '#a18b9d', editorDivider: 'rgba(77, 43, 70, .11)', editorCaret: '#342238', editorSelection: 'rgba(200, 57, 130, .16)',
      shadow: '0 18px 56px rgba(74, 38, 65, .12)', shadowSoft: '0 5px 18px rgba(74, 38, 65, .07)', sidebarShadow: '14px 0 32px rgba(74, 38, 65, .1)', gridDot: 'color-mix(in srgb, #a66e91 38%, transparent)'
    }
  })
});

const CSS_TOKEN_NAMES = {
  page: '--page', chrome: '--chrome', chromeRaised: '--chrome-raised', panel: '--panel', panelRaised: '--panel-raised', panelHover: '--panel-hover', field: '--field', canvas: '--canvas',
  line: '--line', lineSoft: '--line-soft', lineStrong: '--line-strong', text: '--text', textSecondary: '--text-secondary', muted: '--muted', faint: '--faint',
  accent: '--accent', accentStrong: '--accent-strong', accentSoft: '--accent-soft', accentSecondary: '--accent-secondary', accentSecondarySoft: '--accent-secondary-soft', splashAmbiencePrimary: '--splash-ambience-primary', splashAmbienceSecondary: '--splash-ambience-secondary', accentContrast: '--accent-contrast', focusRing: '--focus-ring',
  wireExec: '--wire-exec', success: '--success', warning: '--warning', danger: '--danger',
  editorBg: '--editor-bg', editorText: '--editor-text', editorGutterText: '--editor-gutter-text', editorDivider: '--editor-divider', editorCaret: '--editor-caret', editorSelection: '--editor-selection',
  shadow: '--shadow', shadowSoft: '--shadow-soft', sidebarShadow: '--sidebar-shadow', gridDot: '--grid-dot'
};

const DEFAULT_CUSTOM_TOKENS = {
  dark: {
    page: '#14171b', chrome: '#191c21', chromeRaised: '#20242a', panel: '#1c2025', panelRaised: '#252a31', panelHover: '#2b3139', field: '#15181c', canvas: '#101316',
    line: '#30353d', lineSoft: '#282d34', lineStrong: '#424954', text: '#e8ebef', textSecondary: '#b1b7c0', muted: '#7e8793', faint: '#606974',
    accent: '#70b9e8', accentStrong: '#4699ce', accentSoft: 'rgba(91, 177, 229, .17)', accentSecondary: '#78d6cc', accentSecondarySoft: 'rgba(120, 214, 204, .15)', accentContrast: '#101820', focusRing: 'rgba(112, 185, 232, .52)',
    wireExec: '#ffffff', success: '#72c7a0', warning: '#dfb469', danger: '#e18484', editorBg: '#111318', editorText: '#d7dae0', editorGutterText: '#657080', editorDivider: 'rgba(255, 255, 255, .08)', editorCaret: '#f1f3f5', editorSelection: 'rgba(90, 145, 205, .32)',
    splashAmbiencePrimary: '#70b9e8', splashAmbienceSecondary: '#78d6cc', gridDot: 'rgba(151, 163, 179, .52)'
  },
  light: {
    page: '#e9ebee', chrome: '#f5f6f7', chromeRaised: '#ffffff', panel: '#ffffff', panelRaised: '#f5f6f8', panelHover: '#eceff3', field: '#f2f4f6', canvas: '#f2f3f4',
    line: '#d9dde2', lineSoft: '#e5e8ec', lineStrong: '#c4cbd3', text: '#22272e', textSecondary: '#515a65', muted: '#747e8a', faint: '#9099a4',
    accent: '#367fb4', accentStrong: '#28689b', accentSoft: 'rgba(54, 127, 180, .13)', accentSecondary: '#4d8f99', accentSecondarySoft: 'rgba(77, 143, 153, .12)', accentContrast: '#ffffff', focusRing: 'rgba(54, 127, 180, .42)',
    wireExec: '#596a86', success: '#318866', warning: '#a67427', danger: '#bb4d53', editorBg: '#f6f8fa', editorText: '#1f2328', editorGutterText: '#8c959f', editorDivider: 'rgba(0, 0, 0, .08)', editorCaret: '#1f2328', editorSelection: 'rgba(9, 105, 218, .18)',
    splashAmbiencePrimary: '#367fb4', splashAmbienceSecondary: '#4d8f99', gridDot: 'rgba(91, 104, 119, .52)'
  }
};

const CUSTOM_TOKEN_NAMES = {
  buttonPrimaryBackground: '--button-primary-background',
  buttonPrimaryHover: '--button-primary-hover',
  buttonPrimaryForeground: '--button-primary-foreground',
  buttonSecondaryBackground: '--button-secondary-background',
  buttonSecondaryForeground: '--button-secondary-foreground',
  buttonTertiaryForeground: '--button-tertiary-foreground',
  borderPrimary: '--line',
  borderSecondary: '--line-soft',
  borderTertiary: '--line-strong',
  pinAttachment: '--theme-pin-attachment',
  pinVariable: '--theme-pin-variable',
  pinString: '--theme-pin-string',
  pinNumber: '--theme-pin-number',
  pinBoolean: '--theme-pin-boolean',
  pinObject: '--theme-pin-object',
  pinArray: '--theme-pin-array',
  pinEmbed: '--theme-pin-embed'
};

const PIN_TYPE_PALETTES = {
  default: { dark: ['#e8a34a', '#22c55e', '#c084fc', '#38bdf8', '#f87171', '#fbbf24', '#fb923c', '#f472b6'], light: ['#a45b08', '#16803c', '#7e22ce', '#087eae', '#c53535', '#a06a00', '#c45a12', '#b52d7c'] },
  cappuccino: { dark: ['#e6ad67', '#9dcc9d', '#c6a0e8', '#80c5df', '#e58a83', '#e9c477', '#e69b68', '#d995bd'], light: ['#985b17', '#34724a', '#76509a', '#276b82', '#a8443d', '#8d671c', '#a85928', '#92436e'] },
  crimson: { dark: ['#f0b45e', '#8fcea0', '#d0a3ff', '#79d5ef', '#ff8d9c', '#edc979', '#f39a65', '#f28fc6'], light: ['#96600d', '#267344', '#7943a4', '#176f92', '#b32e46', '#8b6913', '#b04f1b', '#a52f70'] },
  'neon-chiral': { dark: ['#f0b85f', '#70df9e', '#c49aff', '#5ce3f3', '#ff87a1', '#f1d36e', '#ff9d63', '#f28bd1'], light: ['#94600c', '#18764a', '#7041a6', '#087d91', '#b52f50', '#806710', '#aa4e17', '#a02e78'] },
  midnight: { dark: ['#f0bc67', '#78d9a9', '#b9a0ff', '#65d5e8', '#ff8992', '#ebca79', '#f29b68', '#ed91c8'], light: ['#916014', '#24734d', '#6748ae', '#126f86', '#b33b4b', '#816718', '#a65323', '#9c3972'] },
  sunset: { dark: ['#f2c16c', '#8bd1a0', '#d0a1e8', '#75c7e5', '#f1819a', '#f0d06e', '#ff9a68', '#ef8fc8'], light: ['#966114', '#2b7449', '#80509a', '#286e8a', '#ac3d53', '#8b7015', '#ad4f1d', '#9a3d73'] },
  retro: { dark: ['#e3bd68', '#a7d382', '#b3a3e5', '#83c6dd', '#e9897c', '#e7d277', '#efa067', '#d894b9'], light: ['#83600e', '#49712e', '#69529f', '#286e84', '#a64336', '#77620e', '#a64e19', '#913b6b'] },
  monotone: { dark: ['#d9b878', '#a6c9ac', '#c0add8', '#98c3d0', '#d39b9b', '#d1c28c', '#d1a589', '#d0a4bd'], light: ['#806332', '#4e7056', '#6e5b88', '#4c6e7b', '#895555', '#76683a', '#805a41', '#81536d'] },
  kawaii: { dark: ['#f2c16f', '#82d4b8', '#d1a2ff', '#77d7ed', '#ff8fa9', '#eed17b', '#ff9d68', '#ff91ce'], light: ['#93600f', '#26765a', '#7a42a6', '#176f8a', '#b53359', '#836515', '#a64c1c', '#a82c71'] }
};

const PIN_TYPE_NAMES = ['attachment', 'variable', 'string', 'number', 'boolean', 'object', 'array', 'embed'];

export const THEME_PRESETS = Object.freeze([
  { id: 'default', label: 'Default', description: 'ARC’s standard interface with the release channel accent.', swatches: ['#14171b', '#20242a', '#70b9e8'], lightSwatches: ['#f1f3f5', '#ffffff', '#367fb4'] },
  ...Object.entries(PALETTES).map(([id, palette]) => ({ id, label: palette.label, description: palette.description, swatches: palette.swatches, lightSwatches: palette.lightSwatches || [palette.light.page, palette.light.panel, palette.light.accent] }))
]);

const PRESET_IDS = new Set(THEME_PRESETS.map((preset) => preset.id));
const THEME_ICON_DOCUMENTS = new WeakMap();
const FONT_PROFILES = {
  cappuccino: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: 'Georgia, "Times New Roman", serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  crimson: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: 'system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  'neon-chiral': { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: 'system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  midnight: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: '"Segoe UI", system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  sunset: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: 'Georgia, "Times New Roman", serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  retro: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: '"Pixelify Sans", system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  monotone: { primary: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', secondary: 'system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' },
  kawaii: { primary: '"M PLUS Rounded 1c", system-ui, sans-serif', secondary: '"M PLUS Rounded 1c", system-ui, sans-serif', tertiary: 'ui-monospace, "SFMono-Regular", Consolas, monospace' }
};

const SURFACE_OVERRIDE_PROPERTIES = {
  borderPrimary: '--line',
  borderSecondary: '--line-soft',
  borderTertiary: '--line-strong'
};
//
function applyThemeSurfaceOverrides(document, customTheme) {
  if (!document?.querySelectorAll) return;
  for (const element of document.querySelectorAll('[data-theme-scope]')) {
    const overrides = customTheme?.overrides?.[element.dataset.themeScope] || {};
    for (const [key, property] of Object.entries(SURFACE_OVERRIDE_PROPERTIES)) {
      if (typeof overrides[key] === 'string') element.style.setProperty(property, overrides[key]);
      else element.style.removeProperty(property);
    }
    if (typeof overrides.borderPrimary === 'string') element.style.setProperty('--theme-surface-border', overrides.borderPrimary);
    else element.style.removeProperty('--theme-surface-border');
    if (Number.isFinite(overrides.radius)) element.style.setProperty('--radius', `${overrides.radius}px`);
    else element.style.removeProperty('--radius');
  }
}

function updateDocumentThemeIcons(document, iconPath, customTheme) {
  if (!document?.documentElement) return;
  let state = THEME_ICON_DOCUMENTS.get(document);
  if (!state) {
    state = { iconPath, customTheme, observer: null };
    if (typeof MutationObserver === 'function') {
      state.observer = new MutationObserver(() => {
        for (const image of document.querySelectorAll('img[data-arc-theme-icon]')) {
          if (image.getAttribute('src') !== state.iconPath) image.setAttribute('src', state.iconPath);
        }
        applyThemeSurfaceOverrides(document, state.customTheme);
      });
      state.observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-theme-scope'] });
    }
    THEME_ICON_DOCUMENTS.set(document, state);
  }
  state.iconPath = iconPath;
  state.customTheme = customTheme;
  for (const image of document.querySelectorAll('img[data-arc-theme-icon]')) {
    if (image.getAttribute('src') !== iconPath) image.setAttribute('src', iconPath);
  }
  applyThemeSurfaceOverrides(document, customTheme);
}
const SPLASH_SHADER_PROFILES = {
  default: { darkStyle: 0, darkStrength: 0, lightStyle: 0, lightStrength: 0 },
  custom: { darkStyle: 0, darkStrength: 1, lightStyle: 0, lightStrength: 1 },
  cappuccino: { darkStyle: 0, darkStrength: 0.94, lightStyle: 0, lightStrength: 0 },
  crimson: { darkStyle: 1, darkStrength: 0.94, lightStyle: 1, lightStrength: 0.62 },
  'neon-chiral': { darkStyle: 2, darkStrength: 0.94, lightStyle: 2, lightStrength: 0 },
  midnight: { darkStyle: 3, darkStrength: 0.88, lightStyle: 3, lightStrength: 0 },
  sunset: { darkStyle: 4, darkStrength: 0.94, lightStyle: 4, lightStrength: 0 },
  retro: { darkStyle: 5, darkStrength: 1, lightStyle: 5, lightStrength: 0.34 },
  monotone: { darkStyle: 6, darkStrength: 0.92, lightStyle: 6, lightStrength: 0.6 },
  kawaii: { darkStyle: 7, darkStrength: 0.94, lightStyle: 7, lightStrength: 0.76 }
};

export function getSplashShaderSettings(profile, appearance) {
  const shader = SPLASH_SHADER_PROFILES[profile] || SPLASH_SHADER_PROFILES.default;
  const light = appearance === 'light';
  return {
    style: light ? shader.lightStyle : shader.darkStyle,
    strength: light ? shader.lightStrength : shader.darkStrength
  };
}

const THEME_SOUND_PROFILES = Object.freeze({
  default: { wave: 'triangle', clickWave: 'triangle', pitch: 1, duration: 1, volume: 1, brightness: 1, harmonic: 0.14, interval: 1 },
  cappuccino: { wave: 'sine', clickWave: 'sine', pitch: 0.91, duration: 1.12, volume: 0.82, brightness: 0.76, harmonic: 0.28, interval: 0.94 },
  crimson: { wave: 'triangle', clickWave: 'triangle', pitch: 1.15, duration: 0.84, volume: 0.9, brightness: 1.28, harmonic: 0.2, interval: 1.12 },
  'neon-chiral': { wave: 'sine', clickWave: 'sine', pitch: 1.24, duration: 0.76, volume: 0.78, brightness: 1.42, harmonic: 0.48, interval: 1.22 },
  midnight: { wave: 'sine', clickWave: 'sine', pitch: 0.8, duration: 1.28, volume: 0.74, brightness: 0.82, harmonic: 0.42, interval: 1.08 },
  sunset: { wave: 'triangle', clickWave: 'sine', pitch: 0.97, duration: 1.08, volume: 0.84, brightness: 0.96, harmonic: 0.3, interval: 1.02 },
  retro: { wave: 'square', clickWave: 'square', pitch: 1.34, duration: 0.68, volume: 0.7, brightness: 1.52, harmonic: 0.04, interval: 1.5 },
  monotone: { wave: 'sine', clickWave: 'triangle', pitch: 0.89, duration: 0.92, volume: 0.72, brightness: 1.14, harmonic: 0.06, interval: 1 },
  kawaii: { wave: 'sine', clickWave: 'sine', pitch: 1.08, duration: 1.1, volume: 0.78, brightness: 1.08, harmonic: 0.56, interval: 0.86 }
});

const THEME_VISUAL_EFFECT_PROFILES = Object.freeze({
  kawaii: Object.freeze({
    cursorTrail: Object.freeze({
      id: 'kawaii-sparkles',
      label: 'Kawaii cursor trail',
      maxParticles: 22,
      spawnDistance: 22,
      lifetimeMs: 620,
      maxFrameRate: 30,
      colorTokens: Object.freeze(['--splash-ambience-primary', '--splash-ambience-secondary', '--accent'])
    })
  })
});
const CUSTOM_THEME_CURSOR_TRAIL_BASE = Object.freeze({ id: 'custom-sparkles', label: 'Cursor trail' });
//
export function normalizeThemePreset(value) {
  return PRESET_IDS.has(value) ? value : 'default';
}

const APP_ICON_CHOICES = new Set(['auto', ...PRESET_IDS]);

export function normalizeAppIconChoice(value) {
  if (value === 'default') return 'auto';
  return APP_ICON_CHOICES.has(value) ? value : 'auto';
}

export function getAppIconAssetKey(preset, iconChoice = 'auto', releaseChannel = 'stable') {
  const choice = normalizeAppIconChoice(iconChoice);
  const selectedPreset = choice === 'auto' ? normalizeThemePreset(preset) : choice;
  if (selectedPreset !== 'default') return selectedPreset;
  return releaseChannel === 'nightly' ? 'nightly' : 'default';
}

export function getAppIconPath(preset, iconChoice = 'auto', releaseChannel = 'stable', size = 128) {
  return `/theme-icons/${getAppIconAssetKey(preset, iconChoice, releaseChannel)}-${size}.png`;
}

export function getThemeIconPath(preset, iconChoice = 'auto', releaseChannel = 'stable', size = 128, customTheme = null) {
  if (customTheme?.format === 'arc-theme') {
    if (typeof customTheme.icon?.data === 'string') return `data:image/png;base64,${customTheme.icon.data}`;
    return getAppIconPath('default', 'auto', releaseChannel, size);
  }
  return getAppIconPath(preset, iconChoice, releaseChannel, size);
}

export function createCustomThemeFromPreset(preset, name = 'Custom theme') {
  const id = normalizeThemePreset(preset);
  const palette = PALETTES[id];
  const tokens = {};
  for (const appearance of ['dark', 'light']) {
    const source = palette?.[appearance] || {};
    const pinColors = PIN_TYPE_PALETTES[id]?.[appearance] || PIN_TYPE_PALETTES.default[appearance];
    tokens[appearance] = Object.fromEntries(THEME_TOKEN_KEYS.map((key) => {
      const pinIndex = PIN_TYPE_NAMES.indexOf(key.replace(/^pin/, '').toLowerCase());
      const sourceKey = key === 'buttonPrimaryBackground' ? 'accentStrong'
        : key === 'buttonPrimaryHover' ? 'accent'
        : key === 'buttonPrimaryForeground' ? 'accentContrast'
        : key === 'buttonSecondaryBackground' ? 'panelRaised'
        : key === 'buttonSecondaryForeground' ? 'textSecondary'
        : key === 'buttonTertiaryForeground' ? 'muted'
        : key === 'borderPrimary' ? 'line'
        : key === 'borderSecondary' ? 'lineSoft'
        : key === 'borderTertiary' ? 'lineStrong'
        : key;
      let value;
      if (pinIndex >= 0) {
        const pinColor = pinColors[pinIndex];
        value = pinColor.startsWith('#') ? pinColor : `#${pinColor}`;
      } else if (key === 'gridDot') {
        value = DEFAULT_CUSTOM_TOKENS[appearance].gridDot;
      } else {
        value = source[sourceKey] || DEFAULT_CUSTOM_TOKENS[appearance][sourceKey];
      }
      return [key, value];
    }));
  }
  const splashProfile = id === 'default' ? 'none' : Object.hasOwn(SPLASH_SHADER_PROFILES, id) ? id : 'none';
  return validateThemeDocument({
    format: 'arc-theme', version: 1, name, tokens, fonts: null, fontProfile: id, icon: null,
    splash: { profile: splashProfile, strength: 1, source: '' },
    effects: { surfaceRadius: 8, shadowStrength: 1, cursorTrail: id === 'kawaii' },
    sounds: { ...getThemeSoundProfile(id) },
    credit: { text: '', linkEnabled: false, url: '' }
  });
}

function applyCustomTokens(element, tokens = {}) {
  const legacyBorderRoles = { line: 'borderPrimary', lineSoft: 'borderSecondary', lineStrong: 'borderTertiary' };
  for (const [key, value] of Object.entries(tokens)) {
    if (Object.hasOwn(legacyBorderRoles, key)) continue;
    const cssName = CUSTOM_TOKEN_NAMES[key] || CSS_TOKEN_NAMES[key];
    if (cssName && typeof value === 'string') element.style.setProperty(cssName, value);
  }
  for (const [legacyKey, roleKey] of Object.entries(legacyBorderRoles)) {
    if (typeof tokens[roleKey] === 'string' || typeof tokens[legacyKey] !== 'string') continue;
    const cssName = CSS_TOKEN_NAMES[legacyKey];
    element.style.setProperty(cssName, tokens[legacyKey]);
  }
  element.style.setProperty('--text-primary', 'var(--text)');
  element.style.setProperty('--text-tertiary', 'var(--muted)');
  element.style.setProperty('--text-quaternary', 'var(--faint)');
  if (typeof tokens.borderPrimary === 'string') element.style.setProperty('--theme-surface-border', tokens.borderPrimary);
}

function clearCustomThemeTokens(element) {
  for (const property of Object.values(CUSTOM_TOKEN_NAMES)) element.style.removeProperty(property);
  for (const property of ['--theme-surface-border', '--text-primary', '--text-tertiary', '--text-quaternary']) {
    element.style.removeProperty(property);
  }
}

function applyCustomFont(element, font) {
  if (!font?.data || !font?.mimeType || typeof FontFace !== 'function') {
    delete element.dataset.arcCustomFontKey;
    return;
  }
  const key = `${font.mimeType}:${font.data}`;
  if (element.dataset.arcCustomFontKey !== key) {
    const face = new FontFace('ARC Custom Theme', `url(data:${font.mimeType};base64,${font.data})`);
    face.load().then((loaded) => element.ownerDocument.fonts.add(loaded)).catch(() => {});
    element.dataset.arcCustomFontKey = key;
  }
  element.style.setProperty('--font-primary', '"ARC Custom Theme", system-ui, sans-serif');
  element.style.setProperty('--font-secondary', '"ARC Custom Theme", system-ui, sans-serif');
}

export function applyThemePreset(element, preset, mode, releaseChannel = 'stable', appIconChoice = 'auto', customTheme = null, highContrast = false) {
  if (!element) return;
  const customActive = Boolean(customTheme?.format === 'arc-theme' && customTheme?.version === 1);
  ACTIVE_THEME_SOUND_PROFILES.set(element, customActive
    ? customTheme.sounds || THEME_SOUND_PROFILES[normalizeThemePreset(customTheme.fontProfile)] || THEME_SOUND_PROFILES.default
    : null);
  const id = customActive ? 'default' : normalizeThemePreset(preset);
  const iconPath = getThemeIconPath(id, appIconChoice, releaseChannel, 32, customActive ? customTheme : null);
  const appIcon = getThemeIconPath(id, appIconChoice, releaseChannel, 128, customActive ? customTheme : null);
  const touchIcon = getThemeIconPath(id, appIconChoice, releaseChannel, 180, customActive ? customTheme : null);
  const document = element.ownerDocument;
  const favicon = document?.querySelector('link[rel~="icon"]');
  if (favicon) favicon.href = iconPath;
  const touchIconLink = document?.querySelector('link[rel="apple-touch-icon"]');
  if (touchIconLink) touchIconLink.href = touchIcon;
  updateDocumentThemeIcons(document, appIcon, customActive ? customTheme : null);
  const appearance = mode === 'light' ? 'light' : 'dark';
  element.dataset.colorTheme = customActive ? 'custom' : id;
  if (customActive) element.dataset.themeName = customTheme.name;
  else delete element.dataset.themeName;
  element.dataset.theme = appearance;
  element.dataset.highContrast = highContrast && !customActive ? 'true' : 'false';
  element.style.colorScheme = appearance;
  clearCustomThemeTokens(element);
  const palette = PALETTES[id]?.[appearance] || DEFAULT_PALETTE[appearance];
  for (const [key, cssName] of Object.entries(CSS_TOKEN_NAMES)) {
    const value = palette[key];
    if (value) element.style.setProperty(cssName, value);
    else element.style.removeProperty(cssName);
  }
  const pinColors = PIN_TYPE_PALETTES[id]?.[appearance] || PIN_TYPE_PALETTES.default[appearance];
  PIN_TYPE_NAMES.forEach((name, index) => element.style.setProperty(`--theme-pin-${name}`, pinColors[index]));
  const fonts = FONT_PROFILES[customActive ? customTheme.fontProfile : id];
  element.style.setProperty('--font-primary', fonts?.primary || 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
  element.style.setProperty('--font-secondary', fonts?.secondary || 'system-ui, sans-serif');
  element.style.setProperty('--font-tertiary', fonts?.tertiary || 'ui-monospace, "SFMono-Regular", Consolas, monospace');
  if (customActive) {
    applyCustomTokens(element, customTheme.tokens?.[appearance]);
    applyCustomFont(element, customTheme.fonts);
    element.style.setProperty('--radius', `${customTheme.effects.surfaceRadius}px`);
    element.style.setProperty('--theme-surface-radius', `${customTheme.effects.surfaceRadius}px`);
    const shadowStrength = customTheme.effects.shadowStrength;
    const shadowColor = appearance === 'light' ? '35, 43, 53' : '0, 0, 0';
    const shadowOpacity = appearance === 'light' ? [0.16, 0.09, 0.14] : [0.38, 0.2, 0.26];
    element.style.setProperty('--shadow', `0 18px 56px rgba(${shadowColor}, ${shadowOpacity[0] * shadowStrength})`);
    element.style.setProperty('--shadow-soft', `0 5px 18px rgba(${shadowColor}, ${shadowOpacity[1] * shadowStrength})`);
    element.style.setProperty('--sidebar-shadow', `14px 0 32px rgba(${shadowColor}, ${shadowOpacity[2] * shadowStrength})`);
  } else {
    delete element.dataset.arcCustomFontKey;
    element.style.removeProperty('--radius');
    element.style.removeProperty('--theme-surface-radius');
    element.style.removeProperty('--shadow');
    element.style.removeProperty('--shadow-soft');
    element.style.removeProperty('--sidebar-shadow');
  }
  const splashProfile = customActive ? customTheme.splash?.profile : id;
  const splashShader = getSplashShaderSettings(splashProfile, appearance);
  const customShaderConfigured = customTheme?.splash?.profile === 'custom' && Boolean(customTheme?.splash?.source);
  const configuredStrength = customActive ? Number(customTheme.splash?.strength) : 1;
  const validStrength = Number.isFinite(configuredStrength) ? Math.max(0, Math.min(1, configuredStrength)) : 0;
  const profileEnabled = splashProfile !== 'none' && (splashProfile !== 'custom' || customShaderConfigured);
  const shaderStrength = highContrast || !profileEnabled ? 0 : splashShader.strength * validStrength;
  element.style.setProperty('--splash-shader-style', String(splashShader.style));
  element.style.setProperty('--splash-shader-strength', String(shaderStrength));
  if (id !== 'default') {
    element.style.setProperty('--editor-inner-shadow', appearance === 'light' ? 'inset 0 1px 3px rgba(28, 39, 53, .07)' : 'inset 0 1px 3px rgba(0, 0, 0, .24)');
    element.style.setProperty('--auth-card-shadow', appearance === 'light'
      ? '0 20px 50px rgba(28, 39, 53, .13), 0 4px 12px rgba(28, 39, 53, .06), inset 0 1px 0 rgba(255, 255, 255, .72)'
      : '0 24px 64px rgba(0, 0, 0, .44), 0 4px 16px rgba(0, 0, 0, .2), inset 0 1px 0 rgba(255, 255, 255, .07)');
  } else {
    element.style.removeProperty('--editor-inner-shadow');
    element.style.removeProperty('--auth-card-shadow');
  }
  if (id === 'default') {
    const accent = appearance === 'light'
      ? releaseChannel === 'nightly' ? ['#7350c8', '#603db5', 'rgba(115, 80, 200, .13)'] : ['#367fb4', '#28689b', 'rgba(54, 127, 180, .13)']
      : releaseChannel === 'nightly' ? ['#b39aff', '#9875f5', 'rgba(157, 124, 255, .17)'] : ['#70b9e8', '#4699ce', 'rgba(91, 177, 229, .17)'];
    element.style.setProperty('--accent', accent[0]);
    element.style.setProperty('--accent-strong', accent[1]);
    element.style.setProperty('--accent-soft', accent[2]);
    const secondaryAccent = appearance === 'light'
      ? releaseChannel === 'nightly' ? ['#755f9e', 'rgba(117, 95, 158, .12)'] : ['#4d8f99', 'rgba(77, 143, 153, .12)']
      : releaseChannel === 'nightly' ? ['#d0b8ff', 'rgba(208, 184, 255, .16)'] : ['#78d6cc', 'rgba(120, 214, 204, .15)'];
    element.style.setProperty('--accent-secondary', secondaryAccent[0]);
    element.style.setProperty('--accent-secondary-soft', secondaryAccent[1]);
    element.style.setProperty('--splash-ambience-primary', accent[0]);
    element.style.setProperty('--splash-ambience-secondary', secondaryAccent[0]);
    element.style.setProperty('--accent-contrast', appearance === 'light' ? '#ffffff' : '#101820');
    element.style.setProperty('--focus-ring', appearance === 'light' ? 'rgba(54, 127, 180, .42)' : 'rgba(112, 185, 232, .52)');
  }
}

export function getThemeSoundProfile(preset, customTheme = null, themeElement = null) {
  if (customTheme?.format === 'arc-theme') {
    if (customTheme.sounds) return customTheme.sounds;
    return THEME_SOUND_PROFILES[normalizeThemePreset(customTheme.fontProfile)] || THEME_SOUND_PROFILES.default;
  }
  const activeProfile = themeElement ? ACTIVE_THEME_SOUND_PROFILES.get(themeElement) : null;
  if (activeProfile) return activeProfile;
  if (preset === 'custom') return { ...DEFAULT_THEME_SOUND_PROFILE };
  return THEME_SOUND_PROFILES[normalizeThemePreset(preset)] || THEME_SOUND_PROFILES.default;
}

export function getThemeVisualEffects(preset, customTheme = null) {
  if (customTheme?.format === 'arc-theme') {
    if (customTheme.effects?.cursorTrail !== true) return null;
    const profile = validateThemeCursorTrailProfile(customTheme.effects.cursorTrailProfile || DEFAULT_THEME_CURSOR_TRAIL_PROFILE);
    return {
      cursorTrail: {
        ...CUSTOM_THEME_CURSOR_TRAIL_BASE,
        ...profile,
        colorTokens: profile.colorTokens.map((token) => `--${token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`)
      }
    };
  }
  return THEME_VISUAL_EFFECT_PROFILES[normalizeThemePreset(preset)] || null;
}
