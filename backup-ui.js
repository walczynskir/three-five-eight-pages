import { themeRewards } from './themes.js?v=0.12.4';
import { backupSchema, earnedThemes, legacyBackupSchema, mergeResults, progressCounts } from './profile.js?v=0.15.0';

export function bindBackup({ settings, getPrefs, getProgress, getUnlocked, saveProfile, themes, t, render }) {
  const $ = id => document.getElementById(id);
  const dialog = $('confirm-progress');
  const errorIndex = { locked: 6, unavailable: 7, invalid: 8, game: 9, version: 10, read: 11, write: 12, export: 13 };
  const labels = () => progressTransferStrings[getPrefs().language];
  const errors = () => preferencesTransferStrings[getPrefs().language];
  let pending;
  let notice = [];
  let generation = 0;

  function renderBackup() {
    const copy = labels();
    $('backup-title').textContent = copy[0];
    $('export-preferences').textContent = copy[1];
    $('import-preferences').textContent = copy[2];
    $('progress-import-title').textContent = copy[5];
    $('progress-import-description').textContent = copy[6];
    $('restore-progress').textContent = copy[8];
    $('preferences-status').textContent = notice.map(code =>
      code === 'success' ? copy[4] : errors()[errorIndex[code]]).join(' ');
  }

  function report(...codes) {
    notice = codes;
    renderBackup();
  }

  function readBackup(contents) {
    try {
      return GamesChestBackup.parse(contents, backupSchema);
    } catch (error) {
      if (error.code !== 'invalid') throw error;
      const previous = GamesChestBackup.parse(contents, legacyBackupSchema);
      previous.preferences.avatarEditingLocked = getPrefs().avatarEditingLocked;
      return previous;
    }
  }

  $('export-preferences').onclick = () => {
    try {
      const contents = GamesChestBackup.stringify(getPrefs(), { results: getProgress(), unlockedThemes: getUnlocked() }, backupSchema);
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = '358-backup.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      report();
    } catch { report('export'); }
  };

  const input = $('preferences-file');
  $('import-preferences').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++generation;
    report();
    if (file.size > GamesChestBackup.maxBytes) return report('invalid');

    let contents;
    try { contents = await file.text(); } catch {
      if (request === generation && settings.open) report('read');
      return;
    }
    if (request !== generation || !settings.open) return;

    try {
      pending = readBackup(contents);
    } catch (error) {
      report(error.code === 'game' || error.code === 'version' ? error.code : 'invalid');
      return;
    }
    const numbers = new Intl.NumberFormat(getPrefs().language);
    $('progress-import-stats').textContent = Object.entries(progressCounts(pending.progress.results))
      .map(([key, count]) => `${t(key)} ${numbers.format(count)}`).join(' · ');
    dialog.returnValue = '';
    dialog.showModal();
  };

  settings.addEventListener('close', () => { generation++; });
  dialog.addEventListener('close', () => {
    pending = undefined;
    $('progress-import-error').textContent = '';
    if (settings.open) $('import-preferences').focus();
  });
  $('restore-progress').onclick = () => {
    if (!pending) return;
    const results = mergeResults(getProgress(), pending.progress.results);
    const restoredThemes = pending.progress.unlockedThemes ?? [pending.preferences.theme];
    const unlocked = earnedThemes(results, [...getUnlocked(), ...restoredThemes]);
    const { preferences, skipped } = GamesChestPreferences.resolveTheme(pending.preferences, getPrefs().theme,
      theme => themes.includes(theme), theme => unlocked.includes(theme) || !Object.hasOwn(themeRewards, theme));
    if (!saveProfile(preferences, results, unlocked)) {
      $('progress-import-error').textContent = errors()[errorIndex.write];
      return;
    }
    dialog.close();
    render();
    report('success', ...(skipped ? [skipped] : []));
  };
  return renderBackup;
}
