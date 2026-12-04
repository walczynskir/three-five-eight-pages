import { languages } from './locale.js?v=0.7.0';

const boolean = value => typeof value === 'boolean';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const outcomes = ['win', 'loss', 'abandoned'];

export const profileKey = 'games-chest-358.profile.v1';
export const defaultPrefs = {
  language: 'pl', theme: 'classic', large: false, contrast: false, speed: 'normal',
  undoRedo: false, trickHistory: false, names: ['', '', '']
};

export function validResults(value) {
  return isObject(value) && Object.entries(value).every(([id, outcome]) =>
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(id) && outcomes.includes(outcome));
}

export const backupSchema = {
  game: '358',
  languages,
  options: {
    speed: value => ['slow', 'normal', 'fast'].includes(value),
    undoRedo: boolean,
    trickHistory: boolean,
    names: value => Array.isArray(value) && value.length === 3 &&
      value.every(name => typeof name === 'string' && Array.from(name).length <= 16)
  },
  validProgress: value => isObject(value) && Object.keys(value).length === 1 &&
    Object.hasOwn(value, 'results') && validResults(value.results)
};

export function mergeResults(local, imported) {
  return { ...imported, ...local };
}

export function progressCounts(results) {
  const values = Object.values(results);
  const wins = values.filter(result => result === 'win').length;
  return { matches: values.filter(result => result !== 'abandoned').length, wins, losses: values.length - wins };
}
