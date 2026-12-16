import { withPlayerTurnIndicator } from './vendor/games-chest-ui/player-avatar.js';
import { activeTrade, applyAction, canadianVariant, computerAction, defaultVariant, legalCards, normalizeDifficulty, pendingTradeReturn, startMatch, suitOf } from './engine.js?v=0.17.0';
import { languages, translate } from './locale.js?v=1.3.2';
import { defaultPrefs, earnedThemes, mergeResults, profileKey, progressBreakdown, progressCounts, readProfileResults, validResults, writeProfileResults } from './profile.js?v=1.2.0';
import { bindBackup } from './backup-ui.js?v=1.2.9';
import { applyTheme, featuredThemes, themeRewards, themes } from './themes.js?v=0.12.4';
import { mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=0.58.1';
import { avatarEditingText, createAvatarEditor } from './vendor/games-chest-ui/shared-player-editor.js';
import { createUndoHistory, renderUndoButtons, undoRedoText } from './shared-undo-redo.js';
import { mountScorecard } from './vendor/games-chest-ui/scorecard.js?v=0.79.1';
import { mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=0.78.2';
import { createTrumpPicker } from './vendor/games-chest-ui/trump-picker.js?v=0.39.0';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const scorecard = mountScorecard($('scores'));
const historyPanel = mountHistoryPanel($('game-history'), { layout: root });
const historyDeals = new WeakMap();
const matchKey = 'games-chest-358.match.v1';
const prefsKey = 'games-chest-358.prefs.v1';
const progressKey = 'games-chest-358.progress.v1';
const speeds = { slow: 1000, normal: 610, fast: 310 };
const courtRanks = { J: 'jack', Q: 'queen', K: 'king' };
const courtSuits = { '♣': 'clubs', '♦': 'diamonds', '♠': 'spades', '♥': 'hearts' };
const pipPositions = {
  2: [2, 14], 3: [2, 8, 14], 4: [1, 3, 13, 15], 5: [1, 3, 8, 13, 15],
  6: [1, 3, 7, 9, 13, 15], 7: [1, 3, 5, 7, 9, 13, 15], 8: [1, 3, 5, 7, 9, 11, 13, 15],
  9: [1, 3, 4, 6, 8, 10, 12, 13, 15], 10: [1, 3, 4, 5, 6, 10, 11, 12, 13, 15], A: [8]
};
const selection = new Set();
const handActions = $('actions');
const pauses = ['trade-summary', 'kitty-summary', 'collect', 'round'];
const numberFormat = () => new Intl.NumberFormat(prefs.language);

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function createMatch(variant = defaultVariant) {
  return {
    id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
    game: startMatch(Math.random, variant),
    difficulty: prefs.difficulty,
    started: false
  };
}

const storedProfile = load(profileKey, {});
let prefs = { ...defaultPrefs, ...(storedProfile.prefs ?? load(prefsKey, {})) };
if (!languages.includes(prefs.language)) prefs.language = defaultPrefs.language;
if (!themes.includes(prefs.theme)) prefs.theme = defaultPrefs.theme;
prefs.difficulty = normalizeDifficulty(prefs.difficulty);
const legacyResults = load(progressKey, {});
let progress = readProfileResults(storedProfile, validResults(legacyResults) ? legacyResults : {});
let unlockedThemes = earnedThemes(progress, storedProfile.unlockedThemes ?? [prefs.theme]);
const themeAvailable = id => themes.includes(id) && (!Object.hasOwn(themeRewards, id) || unlockedThemes.includes(id));
const themeName = id => GamesChestThemeGallery.catalogue.name(
  ({ herbal: 'sage', 'night-sky': 'navy' })[id] ?? id, prefs.language);
const { undoHistory: savedHistory, ...savedMatch } = load(matchKey, null) ?? createMatch();
let match = { ...savedMatch, difficulty: normalizeDifficulty(savedMatch.difficulty) };
let game = match.game;
const undoHistory = createUndoHistory(savedHistory);
const undoButtons = { undo: $('undo'), redo: $('redo') };
const toolbar = document.querySelector('.game-toolbar');
const themeButton = $('theme');
const newGameControls = $('new-game-controls');
const newMatchDialog = $('new-dialog');
const showNewMatchDialog = GamesChestNewGameDialog.mount(newMatchDialog, { sharedWindow: true });
const updateNewGame = GamesChestNewGame.mount(newGameControls, {
  startId: 'new',
  onStart: opener => openNewMatch(opener),
  dialog: newMatchDialog,
  optionsId: 'pick-variant',
  onOptions: opener => openNewMatch(opener, true)
});
const refreshToolbar = GamesChestToolbar.mount(toolbar);
let timer;
let animatedCard;
let tablePress;
const t = key => undoRedoText(key, prefs.language) ?? translate(key, prefs.language);
const defaultName = index => t(['you', 'west', 'east'][index]);
const name = index => prefs.names[index] || defaultName(index);
const label = card => prefs.language === 'pl' ? card.replace(/^J/, 'W').replace(/^Q/, 'D') : card;
const signed = value => value > 0 ? `+${value}` : String(value).replace('-', '−');

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  if (className) element.className = className;
  return element;
}
function actionButton(value, handler, className) {
  const button = node('button', value, className);
  button.type = 'button';
  button.onclick = handler;
  return button;
}
function checkSaved(success) {
  $('save-note').textContent = success ? '' : t('saveMatchError');
}
function saveMatch() {
  return save(matchKey, { ...match, undoHistory: undoHistory.save() }) || save(matchKey, match);
}
function saveProfile(settings, results = {}, restoredThemes = []) {
  const latest = load(profileKey, {});
  const updatedPrefs = { ...defaultPrefs, ...(settings ?? latest.prefs ?? prefs) };
  updatedPrefs.difficulty = normalizeDifficulty(updatedPrefs.difficulty);
  const savedProgress = mergeResults(readProfileResults(latest, progress), progress);
  const merged = mergeResults(savedProgress, results);
  const unlocked = earnedThemes(merged, [...unlockedThemes, ...(latest.unlockedThemes ?? []), ...restoredThemes]);
  if (!save(profileKey, { prefs: updatedPrefs, ...writeProfileResults(merged), unlockedThemes: unlocked })) return false;
  unlockedThemes = unlocked;
  prefs = updatedPrefs;
  progress = merged;
  return true;
}
function changePrefs(changes) {
  const saved = saveProfile({ ...prefs, ...changes });
  checkSaved(saved);
  return saved;
}
function record(outcome, detailsKnown = true) {
  if (Object.hasOwn(progress, match.id) && (!detailsKnown || progress[match.id] !== outcome)) return true;
  const result = detailsKnown ? { outcome, variant: currentVariant(), difficulty: match.difficulty } : outcome;
  return saveProfile(undefined, { [match.id]: result });
}
function matchInProgress() {
  return match.started && game.phase !== 'finished';
}
function currentVariant() {
  return game.variant === canadianVariant ? canadianVariant : defaultVariant;
}
function newMatch(variant) {
  if (matchInProgress() && !record('abandoned')) return checkSaved(false);
  match = createMatch(variant);
  game = match.game;
  undoHistory.clear();
  checkSaved(saveMatch());
  selection.clear();
  historyPanel.reset();
  $('trick-history-list').replaceChildren();
  $('trick-history-empty').hidden = false;
  render();
  window.scrollTo(0, 0);
}

function openNewMatch(opener, chooseVariant = false) {
  const inProgress = matchInProgress();
  if (!chooseVariant && !inProgress) return newMatch(currentVariant());

  clearTimeout(timer);
  $('match-variants').hidden = !chooseVariant;
  $('replace-match').hidden = !inProgress;
  const selected = newMatchDialog.querySelector(`input[value="${currentVariant()}"]`);
  selected.checked = true;
  showNewMatchDialog({ opener, initialFocus: chooseVariant ? selected : undefined });
}

const avatars = createAvatarEditor({
  storageKey: 'games-chest-358.avatars.v1', playerName: name, defaultName,
  language: () => prefs.language, translate: t, getName: player => prefs.names[player] ?? '',
  editing: {
    isLocked: () => prefs.avatarEditingLocked,
    save(player, { name, locked }) {
      const names = prefs.names.slice();
      names[player] = name;
      return changePrefs({ names, avatarEditingLocked: locked });
    },
    focusWhenLocked: '#settings-button:not([data-gc-folded]), #gc-toolbar-more'
  },
  onOpen: () => clearTimeout(timer), onSave: render, onClose: schedule,
});

document.addEventListener('gc-welcome-open', () => clearTimeout(timer));
document.addEventListener('gc-welcome-close', schedule);
function schedule() {
  clearTimeout(timer);
  if (game.turn === 0 || !['trade', 'trump', 'discard', 'play'].includes(game.phase) || document.querySelector('dialog[open]')) return;
  const position = game;
  timer = setTimeout(() => {
    if (game === position && !document.querySelector('dialog[open]')) act(computerAction(position, match.difficulty), false);
  }, speeds[prefs.speed] ?? speeds.normal);
}

function act(action, human = true) {
  clearTimeout(timer);
  animatedCard = action.type === 'play' ? action.card : undefined;
  const next = applyAction(game, action);
  if (human) undoHistory.remember(game);
  game = next;
  match = { ...match, game, started: true };
  const saved = saveMatch();
  const scored = game.phase !== 'finished' || record(game.winner === 0 ? 'win' : 'loss');
  checkSaved(saved && scored);
  selection.clear();
  if (action.type === 'next' && historyPanel.active === 'score') historyPanel.select(undefined);
  render();
  if (human && ['trade-summary', 'kitty-summary'].includes(game.phase)) {
    $('table-action').focus({ preventScroll: true });
  }
}

function restore(direction) {
  if (!prefs.undoRedo || game.phase === 'finished') return;
  const next = undoHistory[direction](game);
  if (!next) return;
  clearTimeout(timer);
  animatedCard = undefined;
  tablePress = null;
  game = next;
  match = { ...match, game };
  selection.clear();
  checkSaved(saveMatch());
  render();
}

function cardFace(card, button = false) {
  const face = node(button ? 'button' : 'span', null, 'card');
  if (button) face.type = 'button';
  face.dataset.card = card;
  face.setAttribute('aria-label', label(card));
  face.append(node('b', label(card).slice(0, -1)), node('span', suitOf(card)));
  face.classList.toggle('red', ['♦', '♥'].includes(suitOf(card)));
  return face;
}

function markTrickWinner(face) {
  const mark = node('strong', '✓', 'win-mark');
  mark.setAttribute('aria-hidden', 'true');
  face.append(mark);
}

function illustratedCardFace(card) {
  const face = cardFace(card);
  face.classList.add('illustrated-face');
  const suit = suitOf(card);
  const rank = card.slice(0, -suit.length);
  const corner = node('span', label(card), 'face-corner');
  const opposite = node('span', label(card), 'face-corner face-opposite');
  const artwork = node('span', null, 'face-artwork');
  if (courtRanks[rank]) {
    const portrait = node('img');
    portrait.src = `court/${courtRanks[rank]}-${courtSuits[suit]}.svg`;
    portrait.alt = '';
    portrait.draggable = false;
    artwork.append(portrait);
  } else {
    artwork.classList.add('face-pips');
    artwork.classList.toggle('face-ace', rank === 'A');
    for (const position of pipPositions[rank]) {
      const pip = node('span', suit);
      pip.style.gridArea = `${Math.ceil(position / 3)} / ${(position - 1) % 3 + 1}`;
      artwork.append(pip);
    }
  }
  for (const part of [corner, artwork, opposite]) part.setAttribute('aria-hidden', 'true');
  face.replaceChildren(corner, artwork, opposite);
  return face;
}

function revealedCards(cards, className) {
  const row = node('div', null, className);
  for (const card of cards) {
    const face = illustratedCardFace(card);
    face.setAttribute('role', 'img');
    row.append(face);
  }
  return row;
}

function tradeNotice(other, received, sent, returning = false) {
  const notice = node('div', null, 'notice trade-notice');
  notice.style.setProperty('--trade-count', received.length);
  const heading = node('strong', `${t('received')} · `);
  heading.append(node('bdi', name(other)));
  const cards = node('div', null, 'trade-card-details');
  cards.append(revealedCards(received, 'trade-cards'),
    node('small', `${t(returning ? 'returning' : 'sent')} · ${sent.map(label).join(' ')}`));
  notice.append(heading, cards);
  return notice;
}

function renderSeats() {
  const focusedAvatar = document.activeElement?.closest('#seats .player-avatar-button');
  $('seats').replaceChildren(...[0, 1, 2].map(player => {
    const seat = node('div', null, 'seat');
    seat.dataset.player = player;
    const avatar = node('div', null, 'seat-avatar gc-theme-panel');
    if (game.turn === player && ['play', 'collect', 'trade', 'trade-return', 'trump', 'discard'].includes(game.phase)) {
      avatar.setAttribute('aria-current', 'true');
    }
    avatar.append(withPlayerTurnIndicator(avatars.avatar(player), { minTouchTarget: true }));
    const figure = node('bdi', `${game.leads[player]} / ${game.targets[player]}`, 'quota gc-theme-panel');
    figure.setAttribute('aria-label', `${t('tricks')} ${game.leads[player]} · ${t('target')} ${game.targets[player]}`);
    seat.append(avatar, node('bdi', name(player), 'player-name gc-theme-panel'), figure);
    const count = game.hands[player].length;
    if (player > 0 && count) {
      const fan = node('div', null, 'hand-fan');
      fan.setAttribute('aria-hidden', 'true');
      const visible = Math.ceil(count / 2);
      for (let index = 0; index < visible; index++) {
        const back = node('span', null, 'mini-back');
        back.style.setProperty('--tilt', `${(index - (visible - 1) / 2) * 5}deg`);
        fan.append(back);
      }
      seat.append(fan);
    }
    return seat;
  }));
  if (focusedAvatar) $(focusedAvatar.id)?.focus({ preventScroll: true });
}

function renderTrick() {
  const pendingReturn = pendingTradeReturn(game);
  const kittyReveal = game.phase === 'kitty-summary';
  $('trick').hidden = Boolean(pendingReturn) || (game.notices[0].length > 0 && pauses.includes(game.phase));
  $('notices').hidden = !$('trick').hidden;
  $('notices').classList.toggle('kitty-reveal', kittyReveal);
  $('notices').classList.toggle('trade-reveal', Boolean(pendingReturn) || game.phase === 'trade-summary');
  $('trick').replaceChildren(...game.trick.map(({ player, card }) => {
    const face = cardFace(card);
    face.dataset.player = player;
    face.setAttribute('aria-label', `${name(player)} · ${label(card)}`);
    if (game.phase === 'collect' && game.turn === player) {
      face.classList.add('winning-card');
      markTrickWinner(face);
    }
    face.classList.toggle('arriving', animatedCard === card);
    return face;
  }));
  animatedCard = undefined;
  if (pendingReturn) {
    $('notices').replaceChildren(tradeNotice(pendingReturn.from, pendingReturn.offered, pendingReturn.returned, true));
    return;
  }
  $('notices').replaceChildren(...game.notices[0].map(notice => {
    if (notice.kind === 'trade') return tradeNotice(notice.other, notice.received, notice.sent);
    const line = node('div', null, 'notice');
    line.append(node('strong', t(notice.kind === 'kitty' ? 'revealed' : 'kittyReceived')),
      revealedCards(notice.cards, 'kitty-cards'));
    return line;
  }));
}

function fitTradeLabel() {
  const button = handActions.querySelector('[data-short-trade-label]');
  if (!button) return;
  button.textContent = button.getAttribute('aria-label');
  if (button.scrollWidth > button.clientWidth) button.textContent = button.dataset.shortTradeLabel;
}

if (typeof ResizeObserver === 'function') new ResizeObserver(fitTradeLabel).observe(handActions);

function renderHand(focusCard) {
  const hand = $('hand');
  const isHuman = game.turn === 0;
  const choosing = isHuman && ['trade', 'discard'].includes(game.phase);
  const limit = choosing ? game.phase === 'trade' ? activeTrade(game).count : 4 : 0;
  const ready = selection.size === limit;
  const legal = isHuman && game.phase === 'play' ? legalCards(game.hands[0], game.trick) : [];
  const returning = pendingTradeReturn(game);
  const received = ['kitty-summary', 'trade-summary'].includes(game.phase) ? game.notices[0].flatMap(notice =>
    notice.kind === 'own-kitty' ? notice.cards : notice.received ?? []) : [];
  const cards = game.hands[0];
  hand.style.setProperty('--gaps', Math.max(1, cards.length - 1));
  hand.classList.toggle('hand-with-kitty', cards.length > 16);
  hand.replaceChildren(...cards.map((card, index) => {
    const face = cardFace(card, true);
    const offset = cards.length > 1 ? 2 * index / (cards.length - 1) - 1 : 0;
    face.style.setProperty('--tilt', `${offset * 6}deg`);
    face.style.setProperty('--drop', `${Math.abs(offset) ** 2 * 5}px`);
    face.classList.toggle('return-card', returning?.returned.includes(card) ?? false);
    face.classList.toggle('received-card', received.includes(card));
    face.disabled = choosing ? ready && !selection.has(card) : !legal.includes(card);
    if (choosing) face.setAttribute('aria-pressed', String(selection.has(card)));
    face.onclick = () => {
      if (!choosing) return act({ type: 'play', card });
      if (!selection.delete(card)) selection.add(card);
      renderHand(card);
    };
    return face;
  }));
  handActions.replaceChildren();
  if (choosing) {
    const type = game.phase === 'trade' ? 'offer' : 'discard';
    const count = `${selection.size}/${limit}`;
    const label = `${t(game.phase)} · ${count}`;
    const button = actionButton(label,
      () => act({ type, cards: [...selection] }), 'primary gc-theme-action');
    button.disabled = !ready;
    handActions.append(button);
    if (type === 'offer') {
      button.setAttribute('aria-label', label);
      button.dataset.shortTradeLabel = `${t('tradeShort')} · ${count}`;
      fitTradeLabel();
    }
  } else if (returning) {
    const button = actionButton(t('returnTrade'), () => act({ type: 'return-trade' }), 'primary gc-theme-action');
    button.setAttribute('aria-describedby', 'notices');
    handActions.append(button);
  } else if (isHuman && game.phase === 'trump') {
    handActions.append(createTrumpPicker({
      label: t('chooseTrump'),
      language: prefs.language,
      onChoose(suit) {
        act({ type: 'trump', suit });
        if (game.phase === 'discard') hand.querySelector('button:enabled')?.focus({ preventScroll: true });
      },
    }));
  } else if (game.phase === 'finished') {
    hand.append(actionButton(t('new'), openNewMatch, 'primary gc-theme-action'));
  }
  if (focusCard) [...hand.children].find(button => button.dataset.card === focusCard)?.focus({ preventScroll: true });
}

function renderHeader() {
  const canadian = game.variant === canadianVariant;
  const finished = game.phase === 'finished';
  $('round').textContent = `${t('round')} ${game.round}${canadian ? ' · 9–5–2' : ''}`;
  $('dealer').textContent = finished ? t('dealer') : `${t('dealer')} · ${name(game.dealer)}`;
  $('trick-index').hidden = !['play', 'collect'].includes(game.phase);
  $('trick-index').textContent = `${t('trick')} ${game.tricks.length + 1} / 16`;
  $('trump').textContent = finished ? t('trump') : '';
  if (!finished && game.trump) {
    const symbol = node('strong', game.trump, ['♦', '♥'].includes(game.trump) ? 'red' : '');
    $('trump').append(`${t('trump')} `, symbol);
  }
  const trading = game.phase === 'trade' && game.turn === 0;
  let hint;
  if (finished) hint = game.winner === 0 ? t('youWinMatch') : `${t('endMatch')} · ${name(game.winner)}`;
  else if (game.phase === 'round') hint = t('nextDealHint');
  else if (game.phase === 'collect') hint = t(game.turn === 0 ? 'takeTrick' : 'giveTrick');
  else if (game.phase === 'trade-return') hint = t('returnPrompt');
  else if (game.phase === 'kitty-summary') hint = t(canadian ? 'continueGame' : 'afterKitty');
  else if (game.phase === 'trade-summary') hint = t('continueGame');
  else if (game.turn !== 0) hint = `${name(game.turn)} · ${t('thinking')}`;
  else if (game.phase === 'trump') hint = t('chooseTrump');
  else if (game.phase === 'discard') hint = t(canadian ? 'discard' : 'discardPrompt');
  else if (trading) hint = t('tradePrompt');
  else hint = t('yourPlay');
  const prompt = $('table-prompt');
  prompt.classList.toggle('trade-prompt', trading);
  if (trading) {
    prompt.replaceChildren(node('span', `${hint} · `, 'trade-prompt-label'),
      node('bdi', name(activeTrade(game).to), 'trade-prompt-name'));
  } else {
    prompt.textContent = hint;
  }
  $('table-action').hidden = !pauses.includes(game.phase);
  $('table-action').setAttribute('aria-label', hint);
  if (game.phase === 'kitty-summary' || game.phase === 'trade-summary') $('table-action').setAttribute('aria-describedby', 'notices');
  else $('table-action').removeAttribute('aria-describedby');
}

function renderScores() {
  const deals = game.history.slice().reverse();
  historyPanel.update('score', () => {
    scorecard.configure({
      categoryLabel: t('round'),
      columns: game.scores.map((_, player) => ({ label: name(player), truncateLabel: true })),
      categories: deals.map(({ round }) => ({ id: round, label: `${t('round')} ${round}` })),
      totalLabel: t('total'),
      totalPosition: 'top'
    });
    scorecard.update({
      categories: deals.map(({ round, delta }) => ({
        id: round,
        cells: delta.map(point => ({ text: signed(point) }))
      })),
      totals: game.scores.map(signed)
    });
  });
  const counts = progressCounts(progress);
  const rewardIds = Object.keys(themeRewards);
  const next = rewardIds.find(id => !themeAvailable(id));
  const rule = themeRewards[next];
  paintProgressOverview({
    language: prefs.language,
    primary: { kind: 'wins', count: counts.wins },
    rewards: {
      unlocked: rewardIds.filter(themeAvailable).length, total: rewardIds.length,
      next: rule && {
        name: themeName(next), count: counts[rule.metric], goal: rule.goal,
        detail: rule.metric === 'wins' ? t('wins') : GamesChestThemeGallery.completed
      }
    }
  });
}

function renderProgressDetails() {
  const numbers = numberFormat();
  const metrics = stats => Object.entries(stats).flatMap(([key, count]) =>
    [node('dt', t(key)), node('dd', numbers.format(count))]);
  $('metrics').replaceChildren(...metrics(progressCounts(progress)));
  const { byVariant, unclassified } = progressBreakdown(progress);
  $('progress-by-variant').replaceChildren(...[defaultVariant, canadianVariant].map(variant => {
    const table = node('table', null, 'gc-scorecard');
    const caption = node('bdi', [...variant].join('–'));
    caption.dir = 'ltr';
    table.createCaption().append(caption);
    const heading = table.createTHead().insertRow();
    for (const key of ['difficulty', 'completedShort', 'wins', 'losses']) {
      const cell = node('th', t(key));
      cell.scope = 'col';
      heading.append(cell);
    }
    const body = table.createTBody();
    for (const [difficulty, { matches, wins, losses }] of Object.entries(byVariant[variant])) {
      const row = body.insertRow();
      const label = node('th', t(difficulty));
      label.scope = 'row';
      row.append(label, ...[matches, wins, losses].map(count => node('td', numbers.format(count))));
    }
    return table;
  }));
  $('progress-unclassified').hidden = unclassified.wins + unclassified.losses === 0;
  $('metrics-unclassified').replaceChildren(...metrics(unclassified));
}

function historyTricks(round, tricks) {
  const list = node('ol', null, 'history-tricks');
  const numbers = numberFormat();
  for (const [index, trick] of [...tricks.entries()].reverse()) {
    const row = node('li');
    row.dataset.gcHistoryAnchor = `round-${round}-trick-${index + 1}`;
    const heading = node('p', `${t('trick')} ${numbers.format(index + 1)} · `);
    if (trick.winner === 0) heading.append(t('youWinTrick'));
    else heading.append(`${t('trickWinner')} `, node('bdi', name(trick.winner)));
    const cards = node('ul', null, 'history-cards');
    for (const { player, card } of trick.cards.slice().sort((a, b) => a.player - b.player)) {
      const item = node('li', null, player === trick.winner ? 'took-trick' : '');
      const face = cardFace(card);
      if (player === trick.winner) markTrickWinner(face);
      item.append(node('bdi', name(player)), face);
      cards.append(item);
    }
    row.append(heading, cards);
    list.append(row);
  }
  return list;
}

function fillHistoryDeal(section) {
  if (!section.open) return;
  const { tricks, labels } = historyDeals.get(section);
  const existing = section.children[1];
  const signature = JSON.stringify([labels, tricks]);
  if (existing?.dataset.signature === signature) return;
  const list = historyTricks(section.dataset.round, tricks);
  list.dataset.signature = signature;
  if (existing) existing.replaceWith(list);
  else section.append(list);
}

function renderTrickHistory() {
  historyPanel.setAvailable('trick-history', prefs.trickHistory);
  if (!prefs.trickHistory) return;

  const container = $('trick-history-list');
  const sections = new Map([...container.children].map(section => [section.dataset.round, section]));
  const keepOpen = [...sections.values()].some(section => section.open);
  const previousLatest = container.firstElementChild?.dataset.round;
  // A finished deal is already in both the current state and the archive.
  const deals = new Map(game.history.map(({ round, tricks }) => [round, tricks]));
  if (game.tricks.length) deals.set(game.round, game.tricks);
  const recorded = [...deals].filter(([, tricks]) => tricks?.length).reverse();
  const labels = [prefs.language, ...game.scores.map((_, player) => name(player))];
  const numbers = numberFormat();
  historyPanel.update('trick-history', () => {
    for (const [index, [round, tricks]] of recorded.entries()) {
      const key = String(round);
      let section = sections.get(key);
      if (section) sections.delete(key);
      else {
        section = node('details');
        section.dataset.round = key;
        section.open = index === 0 && key !== previousLatest && !keepOpen;
        const summary = node('summary');
        summary.dataset.gcHistoryAnchor = `round-${key}`;
        section.append(summary);
        section.addEventListener('toggle', () => fillHistoryDeal(section));
      }
      const title = `${t('round')} ${numbers.format(round)}`;
      if (section.firstElementChild.textContent !== title) section.firstElementChild.textContent = title;
      historyDeals.set(section, { tricks, labels });
      fillHistoryDeal(section);
      const current = container.children[index];
      if (current !== section) container.insertBefore(section, current ?? null);
    }
    for (const section of sections.values()) section.remove();
    $('trick-history-empty').hidden = recorded.length > 0;
  });
}

function renderFullscreen() {
  const active = document.body.classList.contains('focus-game');
  const title = t(active ? 'exitFullscreen' : 'fullscreen');
  $('fullscreen').setAttribute('aria-pressed', String(active));
  $('fullscreen').setAttribute('aria-label', title);
  $('fullscreen-label').textContent = title;
  refreshToolbar();
}

function render() {
  root.lang = prefs.language;
  root.dir = prefs.language === 'ar' ? 'rtl' : 'ltr';
  applyTheme(root, prefs.theme, prefs.contrast);
  document.body.classList.toggle('large', prefs.large);
  for (const element of document.querySelectorAll('[data-copy]')) element.textContent = t(element.dataset.copy);
  const ruleSuffix = game.variant === canadianVariant ? '952' : '';
  for (const element of $('help').querySelectorAll('[data-rule]')) element.textContent = t(element.dataset.rule + ruleSuffix);
  $('rules-source').hash = ruleSuffix;
  for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', t(element.dataset.label));
  $('toolbar-settings-label').textContent = settings.render(prefs.language);
  updateNewGame({
    label: t('new'),
    startLabel: `${t('new')} (${[...currentVariant()].join('–')})`,
    optionsLabel: t('pickVariant'),
    confirmStart: matchInProgress()
  });
  $('language').value = prefs.language;
  updateThemeTrigger(themeName(prefs.theme), t('theme'));
  $('difficulty').value = prefs.difficulty;
  $('speed').value = prefs.speed;
  $('large').checked = prefs.large;
  $('trick-history-enabled').checked = prefs.trickHistory;
  $('lock-avatar-editing').checked = prefs.avatarEditingLocked === true;
  $('lock-avatar-editing-label').textContent = avatarEditingText('label', prefs.language);
  $('lock-avatar-editing-note').textContent = avatarEditingText('detail', prefs.language);
  renderUndoButtons(undoButtons, undoHistory, prefs.undoRedo, game.phase === 'finished');
  $('contrast').setAttribute('aria-pressed', String(prefs.contrast));
  renderFullscreen();
  renderHeader();
  renderSeats();
  renderTrick();
  renderHand();
  renderScores();
  renderBackup();
  renderTrickHistory();
  window.GameVictory?.(game.phase === 'finished' && game.winner === 0, t('youWinMatch'), document.querySelector('.felt'));
  schedule();
}

function chooseTheme(id) {
  if (themeAvailable(id)) changePrefs({ theme: id });
  render();
}
const updateThemeTrigger = GamesChestThemeGallery.mountTrigger(themeButton, { dialog: $('theme-gallery'), open: openGallery });
function openGallery() {
  clearTimeout(timer);
  const counts = progressCounts(progress);
  GamesChestThemeGallery.open($('theme-gallery'), {
    entries: themes.map(id => {
      const rule = themeRewards[id];
      const reward = rule && {
        goal: rule.goal, count: counts[rule.metric],
        description: rule.metric === 'wins' ? t('wins') : GamesChestThemeGallery.completed
      };
      return { id, label: themeName(id), available: themeAvailable(id), reward };
    }),
    featured: featuredThemes, current: prefs.theme, trigger: themeButton, choose: chooseTheme,
    preview: ({ id, label }) => GamesChestThemeGallery.frame(`theme-preview.html?theme=${id}&v=1.2.8`, label)
  });
}
for (const key of ['language', 'large']) {
  $(key).onchange = ({ target }) => {
    changePrefs({ [key]: target.type === 'checkbox' ? target.checked : target.value });
    render();
  };
}
$('contrast').onclick = () => { changePrefs({ contrast: !prefs.contrast }); render(); };
function updateSetting(key, value) {
  settings.showSaveResult(saveProfile({ ...prefs, [key]: value }));
  render();
}
$('speed').onchange = ({ target }) => updateSetting('speed', target.value);
$('difficulty').onchange = ({ target }) => updateSetting('difficulty', normalizeDifficulty(target.value));
$('trick-history-enabled').onchange = ({ target }) => updateSetting('trickHistory', target.checked);
$('lock-avatar-editing').onchange = ({ target }) => updateSetting('avatarEditingLocked', target.checked);
undoButtons.undo.onclick = () => restore('undo');
undoButtons.redo.onclick = () => restore('redo');
$('fullscreen').onclick = () => {
  const fullscreen = document.body.classList.toggle('focus-game');
  document.body.toggleAttribute('data-gc-page-fullscreen', fullscreen);
  window.scrollTo(0, 0);
  renderFullscreen();
};
$('table-action').onpointerdown = () => { tablePress = game; };
$('table-action').onpointercancel = () => { tablePress = null; };
$('table-action').onclick = event => {
  const currentPress = tablePress === game;
  tablePress = null;
  if (event.detail !== 0 && !currentPress) return;
  if (pauses.includes(game.phase)) act({ type: { collect: 'collect', round: 'next' }[game.phase] ?? 'continue' });
};
newMatchDialog.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  const variant = new FormData(event.currentTarget).get('variant');
  newMatchDialog.close();
  newMatch(variant);
});
const settingsButton = $('settings-button');
const settingsDialog = $('settings');
const settings = mountSettingsDialog(settingsDialog, {
  opener: settingsButton,
  sharedWindow: true,
  onOpen: () => clearTimeout(timer),
  restoreFocus: () => GamesChestToolbar.focus(settingsButton),
  undoRedo: {
    read: () => prefs.undoRedo,
    write: checked => updateSetting('undoRedo', checked),
    description: language => undoRedoText('helpUndo', language)
  },
  backupScope: language => translate('backupScope', language)
});
const renderBackup = bindBackup({
  settings: settingsDialog, controls: settings.backup,
  getPrefs: () => prefs, getProgress: () => progress, getUnlocked: () => unlockedThemes, saveProfile, themes, t, render
});
const paintProgressOverview = GamesChestProgressOverview.mount({
  trigger: $('my-progress'), dialog: $('progress-dialog'),
  beforeOpen: renderProgressDetails,
});

const renderHelp = GamesChestHelpDialog.mount($('help'), {
  opener: $('help-button'),
  beforeOpen: () => {
    clearTimeout(timer);
    renderHelp({ heading: t('help'), closeLabel: t('close') });
  },
  restoreFocus: () => GamesChestToolbar.focus($('help-button')),
});
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', schedule);
$('game-picker-button').addEventListener('click', () => clearTimeout(timer));
if (unlockedThemes.length && !storedProfile.unlockedThemes) saveProfile(prefs);
const saved = saveMatch();
const savedDetailsKnown = savedMatch.difficulty === match.difficulty &&
  [defaultVariant, canadianVariant].includes(game.variant);
const scored = game.phase !== 'finished' || record(game.winner === 0 ? 'win' : 'loss', savedDetailsKnown);
checkSaved(saved && scored);
render();
