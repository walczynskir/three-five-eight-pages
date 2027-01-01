import { bindGamePageFullscreen, bindGamePageOrientation } from './vendor/games-chest-ui/game-page.js?v=1.51.1-7352a0d09184';
import { createCardTableSeat } from './vendor/games-chest-ui/card-table.js?v=1.51.1-7352a0d09184';
import { activeTrade, applyAction, canadianVariant, computerAction, defaultVariant, legalCards, normalizeDifficulty, pendingTradeReturn, startMatch, suitOf } from './engine.js?v=0.17.0';
import { languages, translate } from './locale.js?v=1.13.1';
import { defaultPrefs, earnedThemes, mergeResults, profileKey, progressBreakdown, progressCounts, readProfileResults, validResults, writeProfileResults } from './profile.js?v=1.11.0';
import { bindBackup } from './backup-ui.js?v=1.11.0';
import { applyTheme, featuredThemes, themeRewards, themes } from './themes.js?v=0.12.4';
import { bindSettingsInfo, mountCardSettings, mountSeatSettings, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.1-7352a0d09184';
import { avatarEditingText, createAvatarEditor } from './vendor/games-chest-ui/shared-player-editor.js?v=1.51.1-7352a0d09184';
import { createUndoHistory, renderUndoButtons, undoRedoText } from './shared-undo-redo.js?v=1.13.1';
import { mountScorecard } from './vendor/games-chest-ui/scorecard.js?v=1.51.1-7352a0d09184';
import { createTrickHistoryCards, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.1-7352a0d09184';
import { createTrumpPicker } from './vendor/games-chest-ui/trump-picker.js?v=1.51.1-7352a0d09184';

bindGamePageOrientation(document.body);

const $ = id => document.getElementById(id);
const root = document.documentElement;
const scorecard = mountScorecard($('scores'));
const historyPanel = mountHistoryPanel($('game-history'), { layout: root });
const historyDeals = new WeakMap();
const matchKey = 'games-chest-358.match.v1';
const prefsKey = 'games-chest-358.prefs.v1';
const progressKey = 'games-chest-358.progress.v1';
const speeds = { slow: 1000, normal: 610, fast: 310 };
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
function createMatch(variant = defaultVariant, difficulty = prefs.difficulty) {
  return {
    id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
    game: startMatch(Math.random, variant),
    difficulty,
    started: false
  };
}

const storedProfile = load(profileKey, {});
let prefs = { ...defaultPrefs, ...(storedProfile.prefs ?? load(prefsKey, {})) };
delete prefs.avatarEditingLocked;
if (!languages.includes(prefs.language)) prefs.language = defaultPrefs.language;
if (!Object.hasOwn(speeds, prefs.speed)) prefs.speed = defaultPrefs.speed;
if (prefs.handLayout !== 'rows') prefs.handLayout = defaultPrefs.handLayout;
if (!themes.includes(prefs.theme)) prefs.theme = defaultPrefs.theme;
prefs.difficulty = normalizeDifficulty(prefs.difficulty);
const legacyResults = load(progressKey, {});
let progress = readProfileResults(storedProfile, validResults(legacyResults) ? legacyResults : {});
let unlockedThemes = earnedThemes(progress, storedProfile.unlockedThemes ?? [prefs.theme]);
const themeAvailable = id => themes.includes(id) && (!Object.hasOwn(themeRewards, id) || unlockedThemes.includes(id));
const themeName = id => GamesChestThemeGallery.catalogue.name(
  ({ herbal: 'sage', 'night-sky': 'navy' })[id] ?? id, prefs.language);
const storedMatch = load(matchKey, null);
const { undoHistory: savedHistory, ...savedMatch } = storedMatch ?? createMatch();
let match = { ...savedMatch, difficulty: normalizeDifficulty(savedMatch.difficulty) };
let game = match.game;
const undoHistory = createUndoHistory(savedHistory);
const undoButtons = { undo: $('undo'), redo: $('redo') };
const toolbar = document.querySelector('.game-toolbar');
const themeButton = $('theme');
const newGameControls = $('new-game-controls');
const newMatchDialog = $('new-dialog');
const newMatchForm = newMatchDialog.querySelector('form');
const matchOptions = $('match-options');
const matchLevel = GamesChestLevelSlider.mount($('match-difficulty'), { id: 'difficulty' });
const newMatchError = $('new-match-error');
const showNewMatchDialog = GamesChestNewGameDialog.mount(newMatchDialog, { sharedWindow: true });
bindSettingsInfo(newMatchDialog);
const updateNewGame = GamesChestNewGame.mount(newGameControls, {
  startId: 'new',
  onStart: opener => openNewMatch(opener),
  dialog: newMatchDialog,
  optionsId: 'pick-variant',
  onOptions: opener => openNewMatch(opener, true)
});
const refreshToolbar = GamesChestToolbar.mount(toolbar);
let timer;
let pendingMotion;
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
  const updatedPrefs = { ...defaultPrefs, ...(latest.prefs ?? prefs), ...settings };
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
  return saveProfile(undefined, { [match.id]: detailsKnown ? matchResult(outcome) : outcome });
}
function matchResult(outcome) {
  return { outcome, variant: currentVariant(), difficulty: match.difficulty };
}
function matchInProgress() {
  return match.started && game.phase !== 'finished';
}
function currentVariant() {
  return game.variant === canadianVariant ? canadianVariant : defaultVariant;
}
function newMatch(variant, difficulty) {
  const next = createMatch(variant, difficulty);
  const results = matchInProgress() ? { [match.id]: matchResult('abandoned') } : {};
  if (!save(matchKey, next)) {
    checkSaved(false);
    return false;
  }
  if (!saveProfile({ difficulty }, results)) {
    saveMatch();
    checkSaved(false);
    return false;
  }
  match = next;
  game = match.game;
  undoHistory.clear();
  checkSaved(true);
  selection.clear();
  historyPanel.reset();
  $('trick-history-list').replaceChildren();
  $('trick-history-empty').hidden = false;
  clearTimeout(timer);
  window.scrollTo(0, 0);
  renderChange(null, 'deal');
  return true;
}

function openNewMatch(opener, chooseOptions = false) {
  const inProgress = matchInProgress();
  if (!chooseOptions && !inProgress) return newMatch(currentVariant(), prefs.difficulty);

  clearTimeout(timer);
  matchOptions.hidden = !chooseOptions;
  $('replace-match').hidden = !inProgress;
  newMatchError.hidden = true;
  newMatchError.textContent = '';
  newMatchForm.elements.variant.value = currentVariant();
  matchLevel.set({
    label: t('difficulty'), value: prefs.difficulty,
    levels: ['easy', 'medium', 'hard'].map(value => ({ value, label: t(value) })),
    help: t('difficultyDetail'), helpLabel: t('info')
  });
  const selected = newMatchForm.querySelector('input[name="variant"]:checked');
  showNewMatchDialog({ opener, initialFocus: chooseOptions ? selected : undefined });
}

const avatars = createAvatarEditor({
  defaultPortraits: true,
  storageKey: 'games-chest-358.avatars.v1', playerName: name, defaultName,
  language: () => prefs.language, translate: t, getName: player => prefs.names[player] ?? '',
  saveName(player, name) {
    const names = prefs.names.slice();
    names[player] = name;
    return changePrefs({ names });
  },
  onOpen: () => clearTimeout(timer), onSave: render, onClose: schedule,
});

document.addEventListener('gc-welcome-open', () => clearTimeout(timer));
document.addEventListener('gc-welcome-close', schedule);
function schedule() {
  clearTimeout(timer);
  if (pendingMotion || game.turn === 0 || !['trade', 'trump', 'discard', 'play'].includes(game.phase) || document.querySelector('dialog[open]')) return;
  const position = game;
  timer = setTimeout(() => {
    if (game === position && !document.querySelector('dialog[open]')) act(computerAction(position, match.difficulty), false);
  }, speeds[prefs.speed] ?? speeds.normal);
}

const motion = GamesChestCardMotion.mount(document.querySelector('.gc-card-panel'));
const playerSeat = player => $('seats').querySelector(`[data-player="${player}"]`);

// Only one location per card. A reveal takes precedence over the highlighted
// copy in a hand until the player accepts the exchange or the kitty.
function shownCards(state) {
  if (state.phase === 'trade-return') return pendingTradeReturn(state).offered;
  if (state.phase === 'trade-summary' || state.phase === 'kitty-summary') {
    return state.notices[0].flatMap(notice => notice.received ?? notice.cards);
  }
  return [];
}

function cardZones(state) {
  const zones = [];
  const shown = shownCards(state);
  const backs = player => playerSeat(player).querySelectorAll('.gc-card-table__back');
  for (let i = 1; i <= 3; i++) {
    const player = (state.dealer + i) % 3;
    const hand = state.hands[player];
    const cards = hand.filter(card => !shown.includes(card));
    zones.push({
      id: 'hand-' + player, cards, back: player !== 0,
      nodes() {
        if (player) return backs(player);
        const faces = $('hand').querySelectorAll('.gc-pc-hand');
        return cards.map(card => faces[hand.indexOf(card)]);
      }
    });
  }
  // With two simultaneous offers the first selection is already out of
  // the sender's hand. Keep it covered until both offers are confirmed.
  for (const offer of state.offers) {
    const player = offer.to || offer.from;
    zones.push({
      id: 'hand-' + player, cards: offer.cards.filter(card => !shown.includes(card)),
      back: true, stack: true, nodes: () => backs(player)
    });
  }
  const revealed = () => $('notices').querySelectorAll('.gc-playing-card');
  if (shown.length) zones.push({ id: 'reveal', cards: shown, nodes: revealed });
  else if (state.kitty.length) zones.push({ id: 'kitty', cards: state.kitty, back: true, nodes: revealed });
  zones.push({ id: 'discard', cards: state.buried, back: true, stack: true, nodes: () => [$('discard-target')] });
  zones.push({ id: 'table', cards: state.trick.map(play => play.card), nodes: () => $('trick').children });
  state.tricks.forEach(({ winner, cards }, index) => zones.push({
    id: 'trick-' + index, cards: cards.map(play => play.card), back: true, stack: true,
    nodes: () => playerSeat(winner).querySelectorAll('.gc-player-value')
  }));
  return zones;
}

function renderChange(previous, mode) {
  const position = game;
  const deal = mode === 'deal' || (mode === 'redo' && previous.round < game.round);
  // Undo across a shuffle restores the old round without matching unrelated hands.
  if (!deal && previous.round !== game.round) return render();
  const finished = motion.transition(deal ? [] : cardZones(previous), cardZones(game), paint, {
    mode: deal ? 'deal' : mode,
    dealer: deal ? () => playerSeat(position.dealer).querySelector('.gc-player-seat__player') : null
  });
  pendingMotion = finished;
  // A tap on the last card in flight must not also collect the trick.
  $('table-action').disabled = position.phase === 'collect';
  finished.finally(() => {
    if (pendingMotion !== finished) return;
    pendingMotion = null;
    $('table-action').disabled = false;
    schedule();
  });
}

function act(action, human = true) {
  clearTimeout(timer);
  const previous = game;
  const next = applyAction(game, action);
  if (human) undoHistory.remember(game);
  game = next;
  match = { ...match, game, started: true };
  const saved = saveMatch();
  if (game.phase === 'finished') window.GamesChestCoins?.submit(match.id,{result:'natural',won:game.winner===0});
  const scored = game.phase !== 'finished' || record(game.winner === 0 ? 'win' : 'loss');
  checkSaved(saved && scored);
  selection.clear();
  if (action.type === 'next' && historyPanel.active === 'score') historyPanel.select(undefined);
  const mode = { next: 'deal', collect: 'collect' }[action.type] ?? 'move';
  renderChange(previous, mode);
  if (human && ['trade-summary', 'kitty-summary'].includes(game.phase)) {
    $('table-action').focus({ preventScroll: true });
  }
}

function restore(direction) {
  if (!prefs.undoRedo || game.phase === 'finished') return;
  const next = undoHistory[direction](game);
  if (!next) return;
  clearTimeout(timer);
  const previous = game;
  tablePress = null;
  game = next;
  match = { ...match, game };
  selection.clear();
  checkSaved(saveMatch());
  renderChange(previous, direction);
}

function describeCard(card) {
  return { id: card, rank: card.slice(0, -1), suit: suitOf(card), index: label(card).slice(0, -1), label: label(card) };
}

function tradeNotice(other, received, sent, returning = false) {
  const heading = node('span', t('received') + ' · ');
  heading.append(node('bdi', name(other)));
  return {
    heading,
    cards: received.map(describeCard),
    detail: t(returning ? 'returning' : 'sent') + ' · ' + sent.map(label).join(' ')
  };
}

function revealGroups() {
  const pending = pendingTradeReturn(game);
  if (pending) return [tradeNotice(pending.from, pending.offered, pending.returned, true)];
  if (!pauses.includes(game.phase)) return game.kitty.length ? [{ count: game.kitty.length }] : [];
  return game.notices[0].map(notice => {
    if (notice.kind === 'trade') return tradeNotice(notice.other, notice.received, notice.sent);
    return {
      heading: t(notice.kind === 'kitty' ? 'revealed' : 'kittyReceived'),
      cards: notice.cards.map(describeCard)
    };
  });
}

function renderSeats() {
  $('seats').replaceChildren(...[0, 1, 2].map(player => {
    const seat = createCardTableSeat({
      place: ['south', 'west', 'east'][player],
      cards: player ? Math.ceil(game.hands[player].length / 2) : 0,
      avatar: avatars.thumbnail(player), name: name(player),
      value: `${game.leads[player]} / ${game.targets[player]}`,
      valueLabel: `${t('tricks')} ${game.leads[player]} · ${t('target')} ${game.targets[player]}`,
      active: game.turn === player && ['play', 'collect', 'trade', 'trade-return', 'trump', 'discard'].includes(game.phase)
    });
    seat.className = 'seat';
    seat.dataset.player = player;
    return seat;
  }));
}

function renderTrick() {
  const groups = revealGroups();
  $('trick').hidden = groups.length > 0;
  GamesChestCardReveal.render($('notices'), groups);
  GamesChestCardTrick.render($('trick'), game.trick.map(({ player, card }) => ({
    place: ['south', 'west', 'east'][player],
    card: { ...describeCard(card), label: `${name(player)} · ${label(card)}` },
    winner: game.phase === 'collect' && game.turn === player
  })), { seats: 3 });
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
  GamesChestCardHand.render(hand, cards.map(card => ({
    ...describeCard(card),
    highlight: returning?.returned.includes(card) || received.includes(card),
    disabled: choosing ? ready && !selection.has(card) : !legal.includes(card),
    selected: choosing ? selection.has(card) : undefined
  })), {
    layout: prefs.handLayout,
    focusId: focusCard,
    onChoose(card) {
      if (!choosing) return act({ type: 'play', card });
      if (!selection.delete(card)) selection.add(card);
      renderHand(card);
    }
  });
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
    handActions.append(actionButton(t('new'), openNewMatch, 'primary gc-theme-action'));
  }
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
    const symbol = node('strong', game.trump);
    symbol.dataset.gcSuit = game.trump;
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
  if (trading) {
    prompt.replaceChildren(node('span', `${hint} · `),
      node('bdi', name(activeTrade(game).to)));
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
    const plays = trick.cards.map(({ player, card }) => ({
      player, name: name(player), card: describeCard(card)
    }));
    row.append(heading, createTrickHistoryCards(plays, trick.winner));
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
  motion.cancel();
  pendingMotion = null;
  $('table-action').disabled = false;
  paint();
  schedule();
}

function paint() {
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
  cardSettings.render({
    language: prefs.language, handLayout: prefs.handLayout, pace: prefs.speed,
    handHelp: t('handLayoutDetail')
  });
  updateNewGame({
    label: t('new'),
    startLabel: `${t('new')} (${[...currentVariant()].join('–')} · ${t(prefs.difficulty)})`,
    optionsLabel: t('newGameOptions'),
    confirmStart: matchInProgress()
  });
  $('language').value = prefs.language;
  updateThemeTrigger(themeName(prefs.theme), t('theme'));
  $('large').checked = prefs.large;
  $('trick-history-enabled').checked = prefs.trickHistory;
  seatSettings.render(prefs, [0, 1, 2]);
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
    preview: ({ id, label }) => GamesChestThemeGallery.frame(`theme-preview.html?theme=${id}&v=1.5.10`, label)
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
$('trick-history-enabled').onchange = ({ target }) => updateSetting('trickHistory', target.checked);
undoButtons.undo.onclick = () => restore('undo');
undoButtons.redo.onclick = () => restore('redo');
bindGamePageFullscreen(document.body, {
  useNative: () => false,
  onChange(active) {
    motion.cancel();
    document.body.classList.toggle('focus-game', active);
    window.scrollTo(0, 0);
    renderFullscreen();
  },
});
$('table-action').onpointerdown = event => { tablePress = event.currentTarget.disabled ? null : game; };
$('table-action').onpointercancel = () => { tablePress = null; };
$('table-action').onclick = event => {
  const currentPress = tablePress === game;
  tablePress = null;
  if (event.detail !== 0 && !currentPress) return;
  if (pauses.includes(game.phase)) act({ type: { collect: 'collect', round: 'next' }[game.phase] ?? 'continue' });
};
newMatchForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!newMatchDialog.open) return;
  const variant = matchOptions.hidden ? currentVariant() : newMatchForm.elements.variant.value;
  const difficulty = matchOptions.hidden ? prefs.difficulty : matchLevel.value;
  if (newMatch(variant, difficulty)) newMatchDialog.close();
  else {
    newMatchError.hidden = false;
    newMatchError.textContent = t('saveMatchError');
  }
});
const settingsButton = $('settings-button');
const settingsDialog = $('settings');
const seatSettings = mountSeatSettings($('settings'), {
  table: document.querySelector('.gc-card-panel > .gc-card-table'), editor: avatars, avatarEditingText,
  onVisible: value => updateSetting('showAvatars', value)
});
const cardSettings = mountCardSettings($('settings'), {
  onLayout: value => updateSetting('handLayout', value),
  onPace: value => updateSetting('speed', value)
});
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
if (storedMatch) render();
else renderChange(null, 'deal');

window.GamesChestCoins?.configure({
  sky:()=>({available:themeAvailable('starry-sky'),reward:{goal:themeRewards['starry-sky'].goal,count:progressCounts(progress).wins,description:t('wins')}}),
  saved:()=>load(profileKey,{}).unlockedThemes?.includes('starry-sky'),
  grant() { if (!themeAvailable('starry-sky')) { unlockedThemes.push('starry-sky'); saveProfile(); } },
  use:()=>chooseTheme('starry-sky')
});
