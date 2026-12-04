const palettes = { garden: 'sage', herbal: 'sage' };
export const themes = ['classic', 'garden', 'tropics', 'beach', 'porcelain', 'ink', 'ukraine',
  'herbal', 'studio', 'forma', 'energy', 'tangerine', 'night-sky'];

export function applyTheme(root, value, contrast) {
  root.dataset.theme = contrast ? 'contrast' : palettes[value] ?? value;
  root.dataset.scenery = contrast ? 'contrast' : value === 'night-sky' ? 'navy' : value;
}
