const palettes = { garden: 'sage', herbal: 'sage', 'orange-grove': 'tangerine', 'starry-sky': 'night-sky' };
export const themes = ['classic', 'garden', 'tropics', 'beach', 'porcelain', 'ink', 'ukraine',
  'herbal', 'studio', 'aurora', 'forma', 'energy', 'tangerine', 'night-sky', 'orange-grove', 'copper', 'starry-sky'];

export const themeRewards = {
  garden: { goal: 1, metric: 'matches' },
  beach: { goal: 3, metric: 'matches' },
  tropics: { goal: 5, metric: 'matches' },
  'orange-grove': { goal: 3, metric: 'wins' },
  copper: { goal: 5, metric: 'wins' },
  'starry-sky': { goal: 10, metric: 'wins' }
};
export const featuredThemes = ['classic', 'porcelain', 'ink', 'ukraine'];
export const paletteForTheme = value => palettes[value] ?? value;

export function applyTheme(root, value, contrast) {
  root.dataset.theme = contrast ? 'contrast' : paletteForTheme(value);
  root.dataset.gcPalette = contrast ? 'contrast' : ({ herbal: 'sage', 'night-sky': 'navy' })[value] ?? value;
  root.dataset.scenery = contrast ? 'contrast' : value === 'night-sky' ? 'navy' : value;
  if (!contrast && Object.hasOwn(themeRewards, value)) root.dataset.scenicReward = value;
  else delete root.dataset.scenicReward;
}
