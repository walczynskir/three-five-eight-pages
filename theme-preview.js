import { applyTheme, themes } from './themes.js?v=0.12.4';

const theme = new URLSearchParams(location.search).get('theme');
applyTheme(document.documentElement, themes.includes(theme) ? theme : 'classic');
document.querySelector('.gc-theme-preview-scene').dataset.gcPalette = document.documentElement.dataset.gcPalette;

const { face } = GamesChestPlayingCard;
document.querySelector('.preview-deck').append(face({}, 'back'), face({}, 'back'));
document.querySelector('.preview-trick').append(
  face({ rank: '10', suit: '♥' }), face({ rank: 'Q', suit: '♥' }), face({ rank: 'A', suit: '♠' })
);
