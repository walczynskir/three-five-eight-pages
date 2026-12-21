import { languages } from './locale.js?v=1.5.0';
import { canadianVariant, computerDifficulties, defaultVariant } from './engine.js?v=0.17.0';
import { themeRewards } from './themes.js?v=0.12.4';


const boolean = value => typeof value === 'boolean';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const outcomes = ['win', 'loss', 'abandoned'];
const variants = [defaultVariant, canadianVariant];
const emptyCounts = () => ({ matches: 0, wins: 0, losses: 0 });

function countResult(counts, outcome) {
  if (outcome !== 'abandoned') counts.matches++;
  if (outcome === 'win') counts.wins++;
  else counts.losses++;
}

function validResult(result) {
  return outcomes.includes(result) || (isObject(result) &&
    outcomes.includes(result.outcome) && variants.includes(result.variant) &&
    computerDifficulties.includes(result.difficulty) && Object.keys(result).length === 3);
}

export const profileKey = 'games-chest-358.profile.v1';
export const defaultPrefs = {
  language: 'pl', theme: 'classic', large: false, contrast: false, speed: 'normal', handLayout: 'fan', difficulty: 'medium',
  undoRedo: false, trickHistory: false, showAvatars: true, names: ['', '', '']
};

export function validResults(value) {
  return isObject(value) && Object.entries(value).every(([id, result]) =>
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(id) && validResult(result));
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

export const difficultyBackupSchema = {
  ...previousBackupSchema,
  options: { ...previousBackupSchema.options, difficulty: value => computerDifficulties.includes(value) }
};

export const layoutBackupSchema = {
  ...difficultyBackupSchema,
  options: { ...difficultyBackupSchema.options, handLayout: value => ['fan', 'rows'].includes(value) }
};

export const lockedBackupSchema = {
  ...layoutBackupSchema,
  options: { ...layoutBackupSchema.options, showAvatars: boolean }
};

const { avatarEditingLocked, ...options } = lockedBackupSchema.options;
export const backupSchema = { ...lockedBackupSchema, options };

export function mergeResults(local, imported) {
  const merged = { ...imported, ...local };
  for (const [id, result] of Object.entries(imported)) {
    // Keep an existing outcome, but recover details when the same result is imported.
    if (typeof local[id] === 'string' && local[id] === result.outcome) merged[id] = result;
  }
  return merged;
}

export function readProfileResults(profile, fallback) {
  const results = profile.results ?? fallback;
  if (!validResults(results)) return fallback;
  const details = profile.resultDetails;
  if (!validResults(details)) return results;
  return mergeResults(results, Object.fromEntries(Object.entries(details).filter(([id, result]) =>
    typeof result !== 'string' && results[id] === result.outcome)));
}

export function writeProfileResults(progress) {
  // Keep the original outcome map readable by an older open tab.
  const results = {};
  const resultDetails = {};
  for (const [id, result] of Object.entries(progress)) {
    results[id] = typeof result === 'string' ? result : result.outcome;
    if (typeof result !== 'string') resultDetails[id] = result;
  }
  return { results, resultDetails };
}

export function progressCounts(results) {
  const counts = emptyCounts();
  for (const result of Object.values(results)) {
    countResult(counts, typeof result === 'string' ? result : result.outcome);
  }
  return counts;
}

export function progressBreakdown(results) {
  const byVariant = Object.fromEntries(variants.map(variant =>
    [variant, Object.fromEntries(computerDifficulties.map(level => [level, emptyCounts()]))]));
  const unclassified = emptyCounts();
  for (const result of Object.values(results)) {
    if (typeof result === 'string') countResult(unclassified, result);
    else countResult(byVariant[result.variant][result.difficulty], result.outcome);
  }
  return { byVariant, unclassified };
}
