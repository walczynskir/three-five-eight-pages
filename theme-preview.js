import { applyTheme, themes } from './themes.js?v=0.11.0';

const theme = new URLSearchParams(location.search).get('theme');
applyTheme(document.documentElement, themes.includes(theme) ? theme : 'classic');
