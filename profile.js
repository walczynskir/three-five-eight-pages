import { languages } from './locale.js?v=0.17.0';
import { computerDifficulties } from './engine.js?v=0.17.0';
import { themeRewards } from './themes.js?v=0.12.4';


const boolean = value => typeof value === 'boolean';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const outcomes = ['win', 'loss', 'abandoned'];

export const profileKey = 'games-chest-358.profile.v1';
export const defaultPrefs = {
  language: 'pl', theme: 'classic', large: false, contrast: false, speed: 'normal', difficulty: 'medium',
  undoRedo: false, trickHistory: false, avatarEditingLocked: false, names: ['', '', '']
};

export function validResults(value) {
  return isObject(value) && Object.entries(value).every(([id, outcome]) =>
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(id) && outcomes.includes(outcome));
}

export function earnedThemes(results, previous = []) {
  const counts = progressCounts(results);
  return Object.keys(themeRewards).filter(id => {
    const { goal, metric } = themeRewards[id];
    return previous.includes(id) || counts[metric] >= goal;
  });
}

export const legacyBackupSchema = {
  game: '358',
  languages,
  options: {
    speed: value => ['slow', 'normal', 'fast'].includes(value),
    undoRedo: boolean,
    trickHistory: boolean,
    names: value => Array.isArray(value) && value.length === 3 &&
      value.every(name => typeof name === 'string' && Array.from(name).length <= 16)
  },
  validProgress: value => isObject(value) && Object.hasOwn(value, 'results') && validResults(value.results) &&
    Object.keys(value).every(key => ['results', 'unlockedThemes'].includes(key)) &&
    (!Object.hasOwn(value, 'unlockedThemes') || Array.isArray(value.unlockedThemes) &&
      value.unlockedThemes.every(id => Object.hasOwn(themeRewards, id)) &&
      new Set(value.unlockedThemes).size === value.unlockedThemes.length)
};

export const previousBackupSchema = {
  ...legacyBackupSchema,
  options: { ...legacyBackupSchema.options, avatarEditingLocked: boolean }
};

export const backupSchema = {
  ...previousBackupSchema,
  options: { ...previousBackupSchema.options, difficulty: value => computerDifficulties.includes(value) }
};

export function mergeResults(local, imported) {
  return { ...imported, ...local };
}

export function progressCounts(results) {
  const values = Object.values(results);
  const wins = values.filter(result => result === 'win').length;
  return { matches: values.filter(result => result !== 'abandoned').length, wins, losses: values.length - wins };
}
