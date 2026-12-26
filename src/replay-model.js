import { roundCoverage, seatsFor, seatForPlayer } from "./history-model.js";

export function replayMoves(round) {
  return [...round.tricks].sort((a, b) => a.number - b.number).flatMap((trick) => trick.plays.map((play, index) => ({
    trick: trick.number, playerId: play.playerId, cards: play.cards,
    seat: seatForPlayer(round, play.playerId)?.position, lead: index === 0,
    lastInTrick: index === trick.plays.length - 1 && trick.complete,
    winnerId: trick.winnerId,
  })));
}

export function replayFrame(round, step = 0) {
  const moves = replayMoves(round);
  step = Number.isFinite(step) ? Math.max(0, Math.min(Math.floor(step), moves.length)) : 0;
  const coverage = roundCoverage(round.finished ? round : { ...round, finished: true });
  const hands = Object.fromEntries(Object.entries(coverage.hands).map(([seat, list]) => [seat, [...list]]));
  let table = [], trick = null, winnerId = null;
  for (const move of moves.slice(0, step)) {
    if (trick !== move.trick) { table = []; trick = move.trick; winnerId = null; }
    const hand = hands[move.seat] || [];
    for (const card of move.cards) {
      const index = hand.findIndex((candidate) => card.id ? candidate.id === card.id : candidate.suit === card.suit && candidate.value === card.value);
      if (index >= 0) hand.splice(index, 1);
    }
    table.push(move);
    if (move.lastInTrick) winnerId = move.winnerId;
  }
  return { hands, table, trick, winnerId, moves, step,
    complete: round.finished && coverage.complete, seats: seatsFor(round) };
}

export function tableAtPlay(round, trickNumber, playerId) {
  if (!round.finished) return null;
  const moves = replayMoves(round);
  const index = moves.findIndex((move) => move.trick === trickNumber && move.playerId === playerId);
  if (index < 0) return null;
  return replayFrame(round, index);
}

export function handAtPlay(round, trickNumber, playerId) {
  const frame = tableAtPlay(round, trickNumber, playerId);
  if (!frame) return null;
  const seat = seatForPlayer(round, playerId);
  return { cards: frame.hands[seat?.position] || [], seat, complete: frame.complete, trick: trickNumber };
}
