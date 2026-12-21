import { themeRewards } from './themes.js?v=0.12.4';
import { backupSchema, lockedBackupSchema, layoutBackupSchema, difficultyBackupSchema, earnedThemes, legacyBackupSchema, mergeResults, previousBackupSchema, progressCounts } from './profile.js?v=1.11.0';

export function bindBackup({ settings, controls, getPrefs, getProgress, getUnlocked, saveProfile, themes, t, render }) {
  const $ = id => document.getElementById(id);
  const dialog = $('confirm-progress');
  const errorIndex = { locked: 6, unavailable: 7, invalid: 8, game: 9, version: 10, read: 11, write: 12, export: 13 };
  const labels = () => progressTransferStrings[getPrefs().language];
  const errors = () => preferencesTransferStrings[getPrefs().language];
  let pending;
  let notice = [];
  let generation = 0;
  const writeError = $('progress-import-error');
  const openConfirmation = GamesChestDialogWindow.mountConfirmation(dialog, { beforeConfirm: restoreProgress });
  dialog.setAttribute('aria-describedby', 'progress-import-description progress-import-stats');

  function renderBackup() {
    const copy = labels();
    $('progress-import-description').textContent = copy[6];
    $('restore-progress').textContent = copy[8];
    controls.status.textContent = notice.map(code =>
      code === 'success' ? copy[4] : errors()[errorIndex[code]]).join(' ');
  }

  function report(...codes) {
    notice = codes;
    renderBackup();
  }

  function readBackup(contents) {
    for (const schema of [backupSchema, lockedBackupSchema, layoutBackupSchema, difficultyBackupSchema, previousBackupSchema, legacyBackupSchema]) {
      try {
        const parsed = GamesChestBackup.parse(contents, schema);
        delete parsed.preferences.avatarEditingLocked;
        parsed.preferences = { ...getPrefs(), ...parsed.preferences };
        return parsed;
      } catch (error) {
        if (error.code !== 'invalid' || schema === legacyBackupSchema) throw error;
      }
    }
  }

  controls.exportButton.onclick = () => {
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

  const input = controls.file;
  controls.importButton.onclick = () => input.click();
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
    if (request !== generation || !settings.open || dialog.open) return;

    try {
      pending = readBackup(contents);
    } catch (error) {
      report(error.code === 'game' || error.code === 'version' ? error.code : 'invalid');
      return;
    }
    const numbers = new Intl.NumberFormat(getPrefs().language);
    $('progress-import-stats').textContent = Object.entries(progressCounts(pending.progress.results))
      .map(([key, count]) => `${t(key)} ${numbers.format(count)}`).join(' · ');
    writeError.hidden = true;
    writeError.textContent = '';
    openConfirmation({ opener: controls.importButton, heading: labels()[5], closeLabel: t('close') });
  };

  settings.addEventListener('close', () => {
    generation++;
    if (dialog.open) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) pending = undefined;
  });
  function restoreProgress() {
    if (!pending) return false;
    const results = mergeResults(getProgress(), pending.progress.results);
    const restoredThemes = pending.progress.unlockedThemes ?? [pending.preferences.theme];
    const unlocked = earnedThemes(results, [...getUnlocked(), ...restoredThemes]);
    const { preferences, skipped } = GamesChestPreferences.resolveTheme(pending.preferences, getPrefs().theme,
      theme => themes.includes(theme), theme => unlocked.includes(theme) || !Object.hasOwn(themeRewards, theme));
    if (!saveProfile(preferences, results, unlocked)) {
      writeError.hidden = false;
      writeError.textContent = errors()[errorIndex.write];
      return false;
    }
    render();
    report('success', ...(skipped ? [skipped] : []));
    return true;
  }
  return renderBackup;
}
