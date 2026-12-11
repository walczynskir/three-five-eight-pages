export const suits = ['♣', '♦', '♠', '♥'];
const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const deck = suits.flatMap(suit => ranks.map(rank => rank + suit));
export const suitOf = card => card.at(-1);
const rankOf = card => ranks.indexOf(card.slice(0, -1));
const nextSeat = player => (player + 1) % 3;
const sortHand = hand => hand.sort((a, b) => deck.indexOf(a) - deck.indexOf(b));

export const defaultVariant = '358';
export const canadianVariant = '952';
export const computerDifficulties = ['easy', 'medium', 'hard'];
export const normalizeDifficulty = value => computerDifficulties.includes(value) ? value : 'medium';

export function targetsFor(dealer, variant = defaultVariant) {
  const targets = variant === canadianVariant ? [9, 5, 2] : [8, 5, 3];
  return Array.from({ length: 3 }, (_, player) => targets[(player - dealer + 3) % 3]);
}

export function makeTrades(delta, targets) {
  const surplus = [0, 1, 2].filter(player => delta[player] > 0);
  const deficit = [0, 1, 2].filter(player => delta[player] < 0);
  if (surplus.length === 1) {
    const [from] = surplus;
    return [deficit.map(to => ({ from, to, count: -delta[to] }))];
  }
  if (surplus.length === 2) {
    const [to] = deficit;
    return surplus.sort((a, b) => targets[b] - targets[a])
      .map(from => [{ from, to, count: delta[from] }]);
  }
  return [];
}

export function startMatch(random = Math.random, variant = defaultVariant) {
  return deal({ round: 0, scores: [0, 0, 0], history: [], variant }, Math.floor(random() * 3), random);
}

function deal({ round, scores, history, variant = defaultVariant }, dealer, random) {
  const cards = [...deck];
  for (let index = cards.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [cards[index], cards[other]] = [cards[other], cards[index]];
  }
  const hands = [[], [], []];
  for (const [index, card] of cards.slice(0, 48).entries()) {
    hands[(dealer + 1 + index) % 3].push(card);
  }
  hands.forEach(sortHand);
  const targets = targetsFor(dealer, variant);
  const trades = makeTrades(history.at(-1)?.delta ?? [0, 0, 0], targets);
  return {
    round: round + 1, scores, history, variant, dealer, targets, hands, kitty: cards.slice(48),
    buried: [], trades, offers: [], exchanges: [], notices: [[], [], []], trump: null,
    leads: [0, 0, 0], trick: [], tricks: [], winner: null,
    phase: trades.length ? 'trade' : 'trump', turn: trades[0]?.[0].from ?? dealer,
  };
}

export function activeTrade(game) {
  return game.trades[0][game.offers.length];
}

function removeCards(hand, cards) {
  for (const card of cards) hand.splice(hand.indexOf(card), 1);
}

function validSelection(hand, cards, count) {
  return Array.isArray(cards) && cards.length === count && new Set(cards).size === count &&
    cards.every(card => hand.includes(card));
}

function cardsToReturn(hand, offered) {
  const available = [...hand, ...offered];
  return offered.map(card => {
    const highest = available.filter(candidate => suitOf(candidate) === suitOf(card))
      .reduce((best, candidate) => rankOf(candidate) > rankOf(best) ? candidate : best);
    removeCards(available, [highest]);
    return highest;
  });
}

export function pendingTradeReturn(game) {
  if (game.phase !== 'trade-return') return null;
  const { from, to, cards } = game.offers[0];
  return { from, offered: cards, returned: cardsToReturn(game.hands[to], cards) };
}

function exchangeCards(game, { from, to, cards: offered }) {
  const hand = game.hands[to];
  const received = cardsToReturn(hand, offered);
  hand.push(...offered);
  removeCards(hand, received);
  sortHand(hand);
  game.hands[from].push(...received);
  game.exchanges.push({ from, to, offered, received });
  if (from === 0) game.notices[0].push({ kind: 'trade', other: to, sent: offered, received });
}

function continueTrades(game) {
  while (game.offers.length) {
    if (game.offers[0].to === 0) {
      game.phase = 'trade-return';
      game.turn = 0;
      return;
    }
    exchangeCards(game, game.offers.shift());
  }
  sortHand(game.hands[game.trades.shift()[0].from]);
  game.turn = game.trades[0]?.[0].from ?? game.dealer;
  game.phase = game.trades.length ? 'trade' : game.notices[0].length ? 'trade-summary' : 'trump';
}

function finishTrade(game, cards) {
  const trade = activeTrade(game);
  removeCards(game.hands[trade.from], cards);
  game.offers.push({ ...trade, cards });
  if (game.offers.length === game.trades[0].length) continueTrades(game);
}

export function legalCards(hand, trick) {
  if (!trick.length) return hand.slice();
  const suit = suitOf(trick[0].card);
  const matching = hand.filter(card => suitOf(card) === suit);
  return matching.length ? matching : hand.slice();
}

function strength(card, lead, trump) {
  const suit = suitOf(card);
  if (suit === trump) return ranks.length + rankOf(card);
  return suit === lead ? rankOf(card) : -1;
}

export function trickWinner(trick, trump) {
  const lead = suitOf(trick[0].card);
  return trick.reduce((best, play) => strength(play.card, lead, trump) > strength(best.card, lead, trump) ? play : best).player;
}

function takeKitty(game) {
  const hand = game.hands[game.dealer];
  for (const { from, to, received } of game.exchanges) {
    if (to !== game.dealer || from !== 0) continue;
    const shown = game.kitty.filter(card => received.some(given =>
      suitOf(given) === suitOf(card) && rankOf(given) < rankOf(card)));
    if (shown.length) game.notices[0].push({ kind: 'kitty', other: game.dealer, cards: shown });
  }
  if (game.dealer === 0) game.notices[0].push({ kind: 'own-kitty', cards: game.kitty });
  hand.push(...game.kitty);
  sortHand(hand);
  game.kitty = [];
}

function beginPlay(game) {
  game.turn = nextSeat(game.dealer);
  game.phase = 'play';
}

function matchWinner(game) {
  if (game.variant !== canadianVariant) return game.leads.findIndex(count => count >= 12);
  const high = Math.max(...game.scores);
  if (high < 10 || game.scores.filter(score => score === high).length > 1) return -1;
  return game.scores.indexOf(high);
}

export function applyAction(game, action, random = Math.random) {
  const { phase, turn, hands } = game;
  const updated = structuredClone(game);
  const kittyFirst = game.variant === canadianVariant;
  if (phase === 'trade' && action.type === 'offer' && validSelection(hands[turn], action.cards, activeTrade(game).count)) {
    finishTrade(updated, action.cards.slice());
  } else if (phase === 'trade-return' && action.type === 'return-trade') {
    exchangeCards(updated, updated.offers.shift());
    continueTrades(updated);
  } else if (['trade-summary', 'kitty-summary'].includes(phase) && action.type === 'continue') {
    updated.notices[0] = [];
    updated.phase = phase === 'trade-summary' ? 'trump' : kittyFirst ? 'discard' : 'play';
  } else if (phase === 'trump' && action.type === 'trump' && suits.includes(action.suit)) {
    updated.trump = action.suit;
    updated.phase = 'discard';
    if (kittyFirst) {
      takeKitty(updated);
      if (updated.notices[0].length) updated.phase = 'kitty-summary';
    }
  } else if (phase === 'discard' && action.type === 'discard' && validSelection(hands[turn], action.cards, 4)) {
    removeCards(updated.hands[turn], action.cards);
    updated.buried = action.cards.slice();
    if (!kittyFirst) takeKitty(updated);
    beginPlay(updated);
    if (updated.notices[0].length) updated.phase = 'kitty-summary';
  } else if (phase === 'play' && action.type === 'play' && legalCards(hands[turn], game.trick).includes(action.card)) {
    removeCards(updated.hands[turn], [action.card]);
    updated.trick.push({ player: turn, card: action.card });
    if (updated.trick.length === 3) {
      updated.turn = trickWinner(updated.trick, updated.trump);
      updated.phase = 'collect';
    } else updated.turn = nextSeat(turn);
  } else if (phase === 'collect' && action.type === 'collect') {
    updated.leads[turn]++;
    updated.tricks.push({ winner: turn, cards: updated.trick });
    updated.trick = [];
    updated.phase = 'play';
    if (updated.tricks.length === 16) {
      const delta = updated.leads.map((count, player) => count - game.targets[player]);
      updated.scores = game.scores.map((score, player) => score + delta[player]);
      updated.history.push({ round: game.round, delta, tricks: updated.tricks, targets: game.targets,
        leads: updated.leads, trump: game.trump });
      const winner = matchWinner(updated);
      updated.winner = winner === -1 ? null : winner;
      updated.phase = winner === -1 ? 'round' : 'finished';
    }
  } else if (phase === 'round' && action.type === 'next') {
    return deal(updated, nextSeat(game.dealer), random);
  } else throw new RangeError(`Illegal ${action.type} in ${phase}`);
  return updated;
}

function randomCards(cards, count, random) {
  const pool = cards.slice();
  return Array.from({ length: count }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
}

function rolloutCard(hand, trick, unseen, trump) {
  const legal = legalCards(hand, trick);
  const value = card => rankOf(card) + (suitOf(card) === trump ? ranks.length : 0);
  const cheapest = legal.reduce((best, card) => value(card) < value(best) ? card : best);
  if (!trick.length) {
    const masters = legal.filter(card => suitOf(card) !== trump && !unseen.some(higher =>
      suitOf(higher) === suitOf(card) && rankOf(higher) > rankOf(card) && !hand.includes(higher)));
    return masters.reduce((best, card) => best === null || value(card) > value(best) ? card : best, null) ?? cheapest;
  }
  const lead = suitOf(trick[0].card);
  const best = Math.max(...trick.map(play => strength(play.card, lead, trump)));
  const beating = legal.filter(card => strength(card, lead, trump) > best);
  if (!beating.length) return cheapest;
  const honors = trick.length === 1 ? beating.filter(card => suitOf(card) === lead && rankOf(card) >= 9) : [];
  if (honors.length) return honors.reduce((highest, card) => value(card) > value(highest) ? card : highest);
  return beating.reduce((lowest, card) => value(card) < value(lowest) ? card : lowest);
}

function rollout(hands, trick, turn, trump, first, available) {
  let player = turn;
  let cards = trick.slice();
  let card = first;
  let tricksWon = 0;
  const unseen = available.slice();
  while (card) {
    removeCards(hands[player], [card]);
    removeCards(unseen, [card]);
    cards.push({ player, card });
    if (cards.length === 3) {
      player = trickWinner(cards, trump);
      if (player === turn) tricksWon++;
      cards = [];
    } else {
      player = nextSeat(player);
    }
    card = hands[player].length ? rolloutCard(hands[player], cards, unseen, trump) : null;
  }
  return tricksWon;
}

function chooseHardCard(hand, trick, tricks, turn, trump, legal, random) {
  if (legal.length === 1) return legal[0];
  // Sample hidden hands using only the cards seen and suits shown void in this deal.
  const playedTricks = [...tricks.map(taken => taken.cards), trick];
  const seen = new Set(playedTricks.flat().map(play => play.card));
  const available = deck.filter(card => !seen.has(card));
  const unseen = available.filter(card => !hand.includes(card));
  const voidSuits = Array.from({ length: 3 }, () => new Set());
  for (const [lead, ...following] of playedTricks) {
    if (!lead) continue;
    for (const { player, card } of following) {
      if (suitOf(card) !== suitOf(lead.card)) voidSuits[player].add(suitOf(lead.card));
    }
  }
  const opponents = [nextSeat(turn), nextSeat(nextSeat(turn))];
  const sizes = opponents.map(player => hand.length - Number(trick.some(play => play.player === player)));
  const [first, second] = opponents.map(player => voidSuits[player]);
  const onlyFirst = unseen.filter(card => !first.has(suitOf(card)) && second.has(suitOf(card)));
  const onlySecond = unseen.filter(card => first.has(suitOf(card)) && !second.has(suitOf(card)));
  const either = unseen.filter(card => !first.has(suitOf(card)) && !second.has(suitOf(card)));
  const scores = legal.map(card => ({ card, tricks: 0 }));
  for (let sample = 0; sample < 12; sample++) {
    // Place constrained cards first, then fill the remaining seats from the shared pool.
    const hands = [];
    hands[turn] = hand;
    hands[opponents[0]] = randomCards(onlyFirst, Math.min(onlyFirst.length, sizes[0]), random);
    hands[opponents[1]] = randomCards(onlySecond, Math.min(onlySecond.length, sizes[1]), random);
    const common = randomCards(either, either.length, random);
    for (const [index, player] of opponents.entries()) {
      hands[player].push(...common.splice(0, sizes[index] - hands[player].length));
    }
    for (const entry of scores) {
      entry.tricks += rollout(hands.map(cards => cards.slice()), trick, turn, trump, entry.card, available);
    }
  }
  return scores.reduce((best, entry) => entry.tricks > best.tricks ? entry : best).card;
}

export function computerAction(game, difficulty = 'medium', random = Math.random) {
  const { phase, turn, hands, trick, trump } = game;
  const hand = hands[turn];
  const easy = difficulty === 'easy';
  const hard = difficulty === 'hard';
  const values = card => rankOf(card) + (suitOf(card) === trump ? 16 : 0);
  const cheapest = cards => cards.slice().sort((a, b) => values(a) - values(b));
  if (phase === 'trade') {
    const { count } = activeTrade(game);
    return { type: 'offer', cards: easy ? randomCards(hand, count, random) : cheapest(hand).slice(0, count) };
  }
  if (phase === 'trump') {
    if (easy) return { type: 'trump', suit: randomCards(suits, 1, random)[0] };
    const power = suit => hand.filter(card => suitOf(card) === suit)
      .reduce((total, card) => total + 4 + Math.max(0, rankOf(card) - 6) * (hard ? 1.5 : 1), 0);
    return { type: 'trump', suit: suits.reduce((best, suit) => power(suit) > power(best) ? suit : best) };
  }
  if (phase === 'discard') {
    if (easy) return { type: 'discard', cards: randomCards(hand, 4, random) };
    if (hard) {
      const discardValue = card => values(card) + hand.filter(other => suitOf(other) === suitOf(card)).length;
      return { type: 'discard', cards: hand.slice().sort((a, b) => discardValue(a) - discardValue(b)).slice(0, 4) };
    }
    return { type: 'discard', cards: cheapest(hand).slice(0, 4) };
  }
  if (phase !== 'play') return null;

  const legal = cheapest(legalCards(hand, trick));
  if (easy) return { type: 'play', card: randomCards(legal, 1, random)[0] };
  if (hard) return { type: 'play', card: chooseHardCard(hand, trick, game.tricks, turn, trump, legal, random) };
  if (!trick.length) {
    const played = game.tricks.flatMap(taken => taken.cards.map(play => play.card));
    const top = legal.filter(card => suitOf(card) !== trump && deck.every(higher =>
      suitOf(higher) !== suitOf(card) || rankOf(higher) <= rankOf(card) || played.includes(higher) || hand.includes(higher)));
    return { type: 'play', card: top.at(-1) ?? legal[0] };
  }
  const beating = legal.filter(card => trickWinner([...trick, { player: turn, card }], trump) === turn);
  if (trick.length === 1) {
    const lead = suitOf(trick[0].card);
    const strongest = beating.at(-1);
    const goHigh = strongest && suitOf(strongest) === lead && rankOf(strongest) >= 9;
    return { type: 'play', card: goHigh ? strongest : beating[0] ?? legal[0] };
  }
  return { type: 'play', card: beating[0] ?? legal[0] };
}
