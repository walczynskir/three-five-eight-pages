const palettes = { garden: 'sage', herbal: 'sage' };
export const themes = ['classic', 'garden', 'tropics', 'beach', 'porcelain', 'ink', 'ukraine',
  'herbal', 'studio', 'forma', 'energy', 'tangerine', 'night-sky'];

export const themeRewards = { garden: 1, beach: 3, tropics: 5 };
export const themeImages = { garden: 'garden.webp', beach: 'beach.webp', tropics: 'tropics.webp' };
export const featuredThemes = ['classic', 'porcelain', 'ink', 'ukraine'];
export const paletteForTheme = value => palettes[value] ?? value;

export function applyTheme(root, value, contrast) {
  root.dataset.theme = contrast ? 'contrast' : paletteForTheme(value);
  root.dataset.scenery = contrast ? 'contrast' : value === 'night-sky' ? 'navy' : value;
}
