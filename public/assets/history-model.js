// Public snapshots only. This module never accepts or stores a private hand.
const SUITS = ["spades", "hearts", "diamonds", "clubs"];
const SYMBOLS = { spades: "S", hearts: "H", diamonds: "D", clubs: "C", small_joker: "SJ", big_joker: "BJ" };
const GLYPHS = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
const RANKS = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
const text = (value) => typeof value === "string" ? value : null;
const number = (value) => Number.isFinite(value) ? value : null;
const bool = (value) => typeof value === "boolean" ? value : null;
const clone = (value) => JSON.parse(JSON.stringify(value));

export function emptyHistory(room) {
  return { version: 1, room, gameStatus: null, rounds: [] };
}

function card(raw) {
  if (!raw || typeof raw !== "object") return null;
  let suit = text(raw.suit), value = text(raw.value);
  if (["small_joker", "big_joker"].includes(value)) suit = value;
  if (["small_joker", "big_joker"].includes(suit)) value = suit;
  if (value === "T") value = "10";
  if (!(SUITS.includes(suit) && RANKS.includes(value)) && !["small_joker", "big_joker"].includes(suit)) return null;
  return {
    suit, value,
    id: ["string", "number"].includes(typeof raw.uniqueId) ? String(raw.uniqueId) : null,
  };
}

const cards = (raw) => Array.isArray(raw) ? raw.map(card).filter(Boolean) : [];
const idOf = (value) => text(value?.id) || text(value?._id);

function playersOf(round, game) {
  const result = {};
  for (const [id, raw] of Object.entries(round.players || {})) {
    const publicPlayer = game?.players?.[id] || {};
    result[id] = {
      id, name: text(raw.username) || text(raw.name) || text(publicPlayer.username) || "Unknown player",
      position: number(raw.position) ?? number(publicPlayer.position),
      team: number(raw.team), level: text(raw.level) || number(raw.level),
      isBot: publicPlayer.isBot === true,
    };
  }
  return result;
}

function playsOf(raw, players) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((play) => {
    const playerId = text(play?.playerId);
    if (!playerId || !Array.isArray(play.cards) || play.cards.length === 0) return [];
    const normalized = cards(play.cards);
    // Never silently turn an invalid card into a smaller, apparently valid play.
    return [{ playerId, seat: players[playerId]?.position ?? null, cards: normalized,
      invalid: normalized.length !== play.cards.length }];
  });
}

const signature = (plays) => JSON.stringify(plays.map((play) => [play.playerId,
  play.cards.map((c) => c.id || `${c.suit}:${c.value}`).sort()]));

function mergeTrick(round, index, plays, complete, winnerId = null) {
  if (!(index >= 1) || !plays.length) return;
  let trick = round.tricks.find((entry) => entry.number === index);
  if (!trick) {
    trick = { number: index, plays: [], complete: false, winnerId: null };
    round.tricks.push(trick);
  }
  // Completed authoritative tricks cannot be overwritten by stale partial data.
  if (trick.complete && !complete) return;
  trick.plays = plays;
  trick.complete ||= complete;
  if (winnerId) trick.winnerId = winnerId;
  round.tricks.sort((a, b) => a.number - b.number);
}

function publicLevelChanges(raw) {
  if (!raw || typeof raw !== "object") return null;
  const visit = (value, depth = 0) => {
    if (depth > 3) return null;
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value === "string" && RANKS.includes(value)) return value;
    if (Array.isArray(value)) return value.map((v) => visit(v, depth + 1));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !/token|hand|private|secret/i.test(key))
      .map(([key, v]) => [key, visit(v, depth + 1)]).filter(([, v]) => v !== null));
    return null;
  };
  return visit(raw);
}

export function recordPublicSnapshot(previous, { room, game, round: raw, expectedHandSize }, now = Date.now()) {
  if (!room) return previous;
  if (!raw || !idOf(raw) || !Array.isArray(raw.playerOrder)) {
    if (previous && game?.status && previous.gameStatus !== game.status) return { ...previous, gameStatus: text(game.status) };
    return previous;
  }
  const next = clone(previous || emptyHistory(room));
  next.gameStatus = text(game?.status) || next.gameStatus;
  const id = idOf(raw);
  const gameHasResult = ["round-complete", "game-complete"].includes(game?.status);
  let round = next.rounds.find((entry) => entry.id === id);
  if (round?.finished && raw.status !== "complete") return previous;
  if (!round) {
    // A replacement round (restart/redeal) must not get merged into its predecessor.
    const unfinished = next.rounds.at(-1);
    if (unfinished && !unfinished.finished) unfinished.interrupted = true;
    const finished = raw.status === "complete";
    round = {
      id, gameId: text(raw.gameId), matchId: text(game?.publicMatchId),
      number: Math.max(1, (number(game?.numRoundsPlayed) || 0) + (finished && gameHasResult ? 0 : 1)),
      players: {}, order: [], status: raw.status, finished: false, interrupted: false,
      expectedHandSize: number(expectedHandSize), tricksCompleted: 0, tricks: [],
      declarations: [], friends: [], revealedKitty: [], startedRecordingAt: now,
      firstObservedTrick: Math.max(0, number(raw.tricksCompleted) || 0),
    };
    next.rounds.push(round);
  }
  const players = playersOf(raw, game);
  // The room's levels may change after the round. Preserve each participant's
  // starting level so an old summary cannot silently acquire a later level.
  for (const [playerId, player] of Object.entries(players)) player.level = round.players[playerId]?.level ?? player.level;
  round.players = { ...round.players, ...players };
  round.order = raw.playerOrder.filter((value) => typeof value === "string");
  round.status = round.finished ? "complete" : text(raw.status);
  round.finished ||= raw.status === "complete";
  round.expectedHandSize ??= number(expectedHandSize);
  round.tricksCompleted = Math.max(round.tricksCompleted, number(raw.tricksCompleted) || 0);
  const declarationNumber = number(raw.numTrumpDeclarations) || 0;
  const olderDeclaration = declarationNumber < (round.declarationCount || 0);
  if (!olderDeclaration) {
    round.trumpSuit = text(raw.trumpSuit);
    round.trumpValue = text(raw.trumpValue);
    round.declarerId = text(raw.trumpDeclarerId);
  }
  round.dealerId = text(raw.zhuangJia);
  round.findingFriends = raw.isFindingFriendsMode === true;
  round.score = number(raw.score?.points) ?? number(raw.score);
  round.pointsPerPlayer = Object.fromEntries(Object.entries(raw.score?.pointsPerPlayer || {})
    .filter(([, value]) => Number.isFinite(value)));
  round.attackingTeamWon = bool(raw.attackingTeamWon);
  round.attackingTeamWonLastTrick = bool(raw.attackingTeamWonLastTrick);
  round.kittyMultiplier = number(raw.diPaiMultiplier);
  round.levelChanges = publicLevelChanges(raw.levelChanges);
  if (!olderDeclaration && raw.trumpDeclarerId && raw.trumpSuit && declarationNumber > 0) {
    const declaration = { number: declarationNumber, playerId: text(raw.trumpDeclarerId),
      suit: text(raw.trumpSuit), count: number(raw.numCardsDeclared), cards: cards(raw.trumpDeclarationCards) };
    const existing = round.declarations.find((entry) => entry.number === declarationNumber);
    if (existing) Object.assign(existing, declaration);
    else round.declarations.push(declaration);
    round.declarations.sort((a, b) => a.number - b.number);
  }
  round.declarationCount = Math.max(round.declarationCount || 0, declarationNumber);
  round.friends = (Array.isArray(raw.friendCards) ? raw.friendCards : []).map((friend) => ({
    suit: text(friend.suit), value: text(friend.value), copy: number(friend.targetNumberOfTimesPlayed),
    found: friend.isFriendSet === true, playerId: text(friend.friend),
  }));
  const last = playsOf(raw.lastCompletedTrickPlays, round.players);
  const current = playsOf(raw.currentTrickPlays, round.players);
  const completed = Math.max(0, number(raw.tricksCompleted) || 0);
  // The next trick leader is the previous trick's winner (also used by native UI).
  if (last.length && completed) mergeTrick(round, completed, last, true, text(raw.trickLeaderId) || text(raw.currentPlayerId));
  if (current.length && (!last.length || signature(current) !== signature(last))) {
    // Some completion snapshots retain the final current trick after adjudication.
    const alreadyCompleted = round.tricks.find((entry) => entry.number === completed && entry.complete && signature(entry.plays) === signature(current));
    if (!alreadyCompleted) mergeTrick(round, completed + 1, current, false);
  }
  if (round.finished) {
    round.revealedKitty = cards(raw.revealedDipai || raw.revealedDiPai);
    // Public round and game queries can arrive separately. Snapshot the room's
    // result only when its completed-round counter matches this round, and only
    // once: later level edits / new rounds are not this round's advancement.
    const sameGame = !game?.publicGameId || !round.gameId || game.publicGameId === round.gameId;
    if (round.resultRecordedAt == null && sameGame && gameHasResult && game.numRoundsPlayed === round.number) {
      const finalLevels = Object.fromEntries(Object.entries(game.levels || {})
        .filter(([playerId, value]) => round.players[playerId] && RANKS.includes(String(value)))
        .map(([playerId, value]) => [playerId, String(value)]));
      if (Object.keys(finalLevels).length) {
        round.finalLevels = finalLevels;
        round.nextDealerId = text(game.nextZhuangJia);
        round.matchComplete = game.status === "game-complete";
        round.resultRecordedAt = now;
      }
    }
  }
  // Game heartbeats must not generate recorder renders or storage writes.
  if (previous && JSON.stringify(previous) === JSON.stringify(next)) return previous;
  return next;
}

export function seatsFor(round) {
  const positions = [...new Set(Object.values(round.players).map((p) => p.position).filter((p) => p !== null))].sort((a, b) => a - b);
  // Fall back to the public order if a future DTO omits positions.
  if (!positions.length) return round.order.map((id, index) => ({
    position: index, label: round.order.length === 4 ? ["N", "E", "S", "W"][index] : `P${index + 1}`,
    name: round.players[id]?.name || "Unknown player", playerIds: [id],
  }));
  return positions.map((position, index) => {
    const players = Object.values(round.players).filter((p) => p.position === position);
    return { position, label: positions.length === 4 ? ["N", "E", "S", "W"][index] : `P${index + 1}`,
      name: [...new Set(players.map((p) => p.name))].join(" / "), playerIds: players.map((p) => p.id) };
  });
}

export function seatForPlayer(round, id) {
  return seatsFor(round).find((seat) => seat.playerIds.includes(id));
}

export function declarerFor(round) {
  // Older saved recordings did not include a separate declarerId field.
  return round.declarerId === undefined ? round.declarations?.at(-1)?.playerId || null : round.declarerId;
}

export function advancementFor(round) {
  if (!round.finished) return [];
  return seatsFor(round).map((seat) => {
    const playerId = [...seat.playerIds].reverse().find((id) => round.finalLevels?.[id] !== undefined) || seat.playerIds.at(-1);
    const from = String(round.players[playerId]?.level ?? ""), to = String(round.finalLevels?.[playerId] ?? "");
    const validFrom = RANKS.includes(from), validTo = RANKS.includes(to);
    const observedChange = round.levelChanges?.[playerId];
    const change = validFrom && validTo ? RANKS.indexOf(from) - RANKS.indexOf(to) :
      Number.isInteger(observedChange) ? observedChange : null;
    return { seat, from: validFrom ? from : null, to: validTo ? to : null, change };
  });
}

export function formatAdvancement(entry) {
  return `${entry.from || "?"} → ${entry.to || "?"}${entry.change === null ? "" : ` (${entry.change > 0 ? "+" : ""}${entry.change})`}`;
}

export function formatCard(c, notation = "bridge") {
  if (c.suit === "small_joker" || c.suit === "big_joker") return SYMBOLS[c.suit];
  return notation === "readable" ? `${c.value}${GLYPHS[c.suit] || "?"}` : `${SYMBOLS[c.suit] || "?"}${c.value === "10" ? "T" : c.value}`;
}

export function formatPlay(play, notation = "bridge") {
  return play?.cards?.length ? play.cards.map((c) => formatCard(c, notation)).join(" ") : "—";
}

export function formatHolding(list, suit, notation = "bridge") {
  const selected = list.filter((c) => c.suit === suit);
  if (!selected.length) return "—";
  return selected.sort((a, b) => RANKS.indexOf(a.value) - RANKS.indexOf(b.value))
    .map((c) => notation === "readable" ? formatCard(c, notation) : c.value === "10" ? "T" : c.value)
    .join(notation === "readable" ? " " : "");
}

export function roundCoverage(round) {
  const seats = seatsFor(round), missingTricks = [], incompleteTricks = [], duplicateCards = [];
  const hands = Object.fromEntries(seats.map((s) => [s.position, []]));
  const seen = new Set();
  for (let index = 1; index <= round.tricksCompleted; index++) {
    if (!round.tricks.some((trick) => trick.number === index && trick.complete)) missingTricks.push(index);
  }
  for (const trick of round.tricks) {
    const seatPositions = new Set(trick.plays.map((play) => seatForPlayer(round, play.playerId)?.position));
    const sizes = new Set(trick.plays.map((play) => play.cards.length));
    if (!trick.complete || trick.plays.length !== seats.length || seatPositions.size !== seats.length || sizes.size !== 1 || trick.plays.some((p) => p.invalid)) {
      incompleteTricks.push(trick.number);
    }
    for (const play of trick.plays) {
      const seat = seatForPlayer(round, play.playerId);
      if (!seat) continue;
      for (const c of play.cards) {
        if (c.id && seen.has(c.id)) { duplicateCards.push(c.id); continue; }
        if (c.id) seen.add(c.id);
        hands[seat.position].push(c);
      }
    }
  }
  const correctCounts = seats.length > 0 && round.expectedHandSize !== null &&
    seats.every((seat) => hands[seat.position].length === round.expectedHandSize);
  const complete = round.finished && round.tricksCompleted > 0 && correctCounts &&
    !missingTricks.length && !incompleteTricks.length && !duplicateCards.length;
  return { complete, missingTricks, incompleteTricks, duplicateCards,
    // Even our API refuses to reconstruct a live hand.
    hands: round.finished ? hands : null };
}

function cleanName(name) {
  return String(name).replace(/[\r\n\t|]/g, " ");
}

export function formatGameSummary(history, { notation = "bridge" } = {}) {
  // Pictures have a readable plain-text equivalent when copied to a clipboard.
  const textNotation = notation === "bridge" ? "bridge" : "readable";
  const lines = ["SHENGJI · 升级 — GAME SUMMARY · 牌局总结", `Room: ${history.room}`,
    `Recorded rounds: ${history.rounds.length}`, "",
    textNotation === "bridge" ? "Notation: S=spades (黑桃), H=hearts (红桃), D=diamonds (方块), C=clubs (梅花)." :
      "Notation: ranks with suits: ♠=spades (黑桃), ♥=hearts (红桃), ♦=diamonds (方块), ♣=clubs (梅花).",
    `${textNotation === "bridge" ? "T=10; " : "10 is written in full; "}BJ=big joker (大王); SJ=small joker (小王); —=void/no play.`,
    "Repeated ranks/cards are separate copies. > marks the lead (首引); * marks the winner (获胜).",
    "N/E/S/W are fixed public seat positions, not the viewer's orientation; 5–7 players use P1…Pn.",
    "Only observed public records are included; missed plays are not guessed."];
  for (const round of history.rounds) {
    const seats = seatsFor(round), coverage = roundCoverage(round);
    const label = (id) => seatForPlayer(round, id)?.label || "?";
    const trump = ["small_joker", "big_joker"].includes(round.trumpSuit) ? "NT (无主)" : SYMBOLS[round.trumpSuit] || "Not declared (未亮主)";
    lines.push("", `ROUND ${round.number} · 第${round.number}局 [${round.id}]`,
      `Status: ${round.finished ? "Complete (结束)" : round.interrupted ? "Interrupted/redealt (中断/重新发牌)" : "In progress (对局中)"}`,
      `Mode: ${round.findingFriends ? "Finding Friends (找朋友)" : "Shengji (升级)"}; level (级数): ${round.trumpValue || "?"}; trump (主牌): ${trump}; dealer (庄家): ${label(round.dealerId)}`);
    lines.push(`Trump declarer (亮主者): ${declarerFor(round) ? label(declarerFor(round)) : "Not recorded"}`);
    if (round.gameId) lines.push(`Game: ${round.gameId}`);
    for (const seat of seats) {
      const player = round.players[seat.playerIds.at(-1)];
      lines.push(`${seat.label}: ${cleanName(seat.name)}${player?.team !== null && player?.team !== undefined ? `; team ${player.team}` : ""}${player?.level ? `; starting level: ${player.level}` : ""}${seat.playerIds.some((id) => round.pointsPerPlayer?.[id] !== undefined) ? `; captured points: ${seat.playerIds.reduce((sum, id) => sum + (round.pointsPerPlayer[id] || 0), 0)}` : ""}`);
    }
    lines.push(`Attacking points (闲家得分): ${round.score ?? "?"}`);
    if (round.finished) {
      lines.push(`Result: ${round.attackingTeamWon === null ? "Unknown" : round.attackingTeamWon ? "Attacking team wins (闲家获胜)" : "Defending team wins (庄家方获胜)"}`);
      if (round.levelChanges) lines.push(`Level changes (级数变化): ${JSON.stringify(round.levelChanges)}`);
      if (Object.keys(round.finalLevels || {}).length) lines.push(`Final levels (最终级数): ${Object.entries(round.finalLevels).map(([id, value]) => `${label(id)}=${value}`).join(", ")}`);
      lines.push(`Next dealer (下局庄家): ${round.nextDealerId ? label(round.nextDealerId) : round.matchComplete ? "Match complete" : round.resultRecordedAt != null ? "Not assigned" : "Not recorded"}`, "Advancement (升级):");
      for (const entry of advancementFor(round)) lines.push(`  ${entry.seat.label}: ${formatAdvancement(entry)}`);
    }
    lines.push("Declarations (亮主):");
    if (!round.declarations.length) lines.push("  None observed.");
    for (const declaration of round.declarations) lines.push(`  #${declaration.number} ${label(declaration.playerId)}: ${SYMBOLS[declaration.suit] || declaration.suit} ×${declaration.count ?? "?"}${declaration.cards.length ? ` [${declaration.cards.map((c) => formatCard(c, textNotation)).join(" ")}]` : ""}`);
    if (round.declarations.length < round.declarationCount) lines.push("  Earlier declarations were not recorded.");
    for (const friend of round.friends) lines.push(`Friend call (叫朋友): ${SYMBOLS[friend.suit] || "?"}${friend.value === "10" ? "T" : friend.value}, copy #${friend.copy ?? "?"}${friend.found ? ` → ${label(friend.playerId)}` : " (not found yet)"}`);
    if (round.finished) {
      lines.push("", `Starting playable hands (起始手牌, after kitty / 扣底后): ${coverage.complete ? "complete reconstruction" : "PARTIAL — observed cards only; unknown cards remain"}`);
      for (const seat of seats) {
        const hand = coverage.hands[seat.position];
        const jokers = hand.filter((c) => c.suit === "big_joker" || c.suit === "small_joker").sort((a, b) => a.suit.localeCompare(b.suit)).map(formatCard).join(" ") || "—";
        lines.push(`${seat.label}: ${SUITS.map((suit) => `${textNotation === "bridge" ? SYMBOLS[suit] : GLYPHS[suit]} ${formatHolding(hand, suit, textNotation)}`).join(" | ")} | JK ${jokers} [${hand.length}/${round.expectedHandSize ?? "?"}]`);
      }
      lines.push(`Final kitty (底牌): ${round.revealedKitty.length ? round.revealedKitty.map((c) => formatCard(c, textNotation)).join(" ") : "Not publicly revealed"}${round.kittyMultiplier !== null ? `; multiplier ×${round.kittyMultiplier}` : ""}`);
      lines.push("Hands describe the cards held for trick play, not the original pre-kitty deal.");
    } else lines.push("", "Hands are not reconstructed while this round is in progress.");
    lines.push("", "Tricks (牌谱):", ["#", ...seats.map((seat) => seat.label), "Winner", "Pts"].join(" | "));
    for (let index = 1; index <= Math.max(round.tricksCompleted, ...round.tricks.map((trick) => trick.number), 0); index++) {
      const trick = round.tricks.find((entry) => entry.number === index);
      if (!trick) { lines.push(`${index} | [not recorded / 未记录]`); continue; }
      const lead = trick.plays[0]?.playerId;
      const cells = seats.map((seat) => {
        const play = trick.plays.find((entry) => seat.playerIds.includes(entry.playerId));
        return `${play?.playerId === lead ? ">" : ""}${formatPlay(play, textNotation)}${play && play.playerId === trick.winnerId ? "*" : ""}`;
      });
      const points = trick.plays.flatMap((play) => play.cards).reduce((sum, c) => sum + (c.value === "5" ? 5 : c.value === "10" || c.value === "K" ? 10 : 0), 0);
      lines.push([`${index}${trick.complete ? "" : " (live)"}`, ...cells, trick.winnerId ? label(trick.winnerId) : "?", points].join(" | "));
    }
    if (coverage.missingTricks.length) lines.push(`Missing tricks (未记录): ${coverage.missingTricks.join(", ")}`);
    if (coverage.duplicateCards.length) lines.push("Duplicate card IDs detected; reconstruction is partial.");
  }
  return lines.join("\n") + "\n";
}
