import { applyTheme, themes } from './themes.js?v=0.12.4';

const theme = new URLSearchParams(location.search).get('theme');
applyTheme(document.documentElement, themes.includes(theme) ? theme : 'classic');
document.querySelector('.gc-theme-preview-scene').dataset.gcPalette = document.documentElement.dataset.gcPalette;
