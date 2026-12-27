const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const root = path.resolve(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'src/history-model.js'), 'utf8');
  const model = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const { emptyHistory, recordPublicSnapshot: record, roundCoverage, formatGameSummary, seatsFor } = model;
  const ids = ['alice', 'bob', 'carol', 'david'];
  const players = Object.fromEntries(ids.map((id, position) => [id, { username: id, position, team: position % 2, level: '2' }]));
  const mkCard = (id, suit = 'spades', value = 'A') => ({ uniqueId: id, suit, value });
  const mkPlays = (index, count = 1) => ids.map((playerId) => ({ playerId,
    cards: Array.from({ length: count }, (_, offset) => mkCard(`${playerId}-${index}-${offset}`)) }));
  const raw = (fields = {}) => ({ id: 'round-one', gameId: 'game-one', players, playerOrder: ids,
    status: 'playing', trumpSuit: 'hearts', trumpValue: '2', zhuangJia: 'alice',
    tricksCompleted: 0, currentTrickPlays: [], lastCompletedTrickPlays: [], score: 0,
    numTrumpDeclarations: 1, trumpDeclarerId: 'alice', numCardsDeclared: 1,
    trumpDeclarationCards: [mkCard('declaration', 'hearts', '2')], friendCards: [], ...fields });
  const snapshot = (round, fields = {}) => ({ room: 'fixture-room', game: { status: 'playing', numRoundsPlayed: 0, players },
    round, expectedHandSize: 25, ...fields });

  let history = emptyHistory('fixture-room');
  history = record(history, snapshot(raw({ currentTrickPlays: mkPlays(1).slice(0, 2),
    myHand: [mkCard('PRIVATE-HAND')], myDiPai: [mkCard('PRIVATE-KITTY')],
    sessionToken: 'PRIVATE-TOKEN', revealedDipai: [mkCard('NOT-PUBLIC-YET')] })), 100);
  assert.equal(roundCoverage(history.rounds[0]).hands, null);
  assert.doesNotMatch(JSON.stringify(history), /PRIVATE|NOT-PUBLIC-YET/);
  assert.doesNotMatch(formatGameSummary(history), /Starting playable hands/);
  assert.match(formatGameSummary(history), /Hands are not reconstructed/);
  assert.equal(history.rounds[0].tricks[0].plays.length, 2);
  console.log('PASS: live record contains only public plays and never exports/reconstructs hands');

  for (let i = 1; i <= 25; i++) {
    history = record(history, snapshot(raw({ tricksCompleted: i,
      lastCompletedTrickPlays: mkPlays(i), currentTrickPlays: i === 25 ? mkPlays(i) : [],
      trickLeaderId: 'bob', status: i === 25 ? 'complete' : 'playing',
      revealedDipai: i === 25 ? [mkCard('kitty-one', 'diamonds', '5')] : undefined,
      attackingTeamWon: i === 25 ? false : null, diPaiMultiplier: i === 25 ? 2 : null })), 100 + i);
  }
  let round = history.rounds[0], coverage = roundCoverage(round);
  assert.equal(round.tricks.length, 25, 'The final retained current trick must not create a phantom trick');
  assert.equal(coverage.complete, true);
  assert.equal(coverage.hands[0].length, 25);
  assert.equal(round.tricks[0].winnerId, 'bob');
  assert.equal(history.rounds[0].revealedKitty.length, 1);
  assert.equal(history.rounds[0].declarations.length, 1);
  const summary = formatGameSummary(history);
  assert.match(summary, /N: S A{25} \| H —/);
  assert.match(summary, /1 \| >SA \| SA\* \| SA \| SA \| E \| 0/);
  assert.match(summary, /Final kitty \(底牌\): D5; multiplier ×2/);
  assert.match(summary, /Defending team wins/);
  assert.equal(model.formatCard(mkCard('ten', 'hearts', '10'), 'readable'), '10♥');
  assert.equal(model.formatCard(mkCard('ten', 'hearts', '10')), 'HT');
  assert.match(formatGameSummary(history, { notation: 'readable' }), />A♠/);
  assert.match(formatGameSummary(history, { notation: 'graphics' }), />A♠/);
  const duplicate = record(history, snapshot(raw({ tricksCompleted: 25, lastCompletedTrickPlays: mkPlays(25),
    currentTrickPlays: mkPlays(25), trickLeaderId: 'bob', status: 'complete',
    attackingTeamWon: false, diPaiMultiplier: 2, revealedDipai: [mkCard('kitty-one', 'diamonds', '5')] })), 999);
  assert.equal(duplicate, history, 'Repeated snapshots should be a no-op');
  console.log('PASS: complete reconstruction preserves physical duplicates, final trick, winner, kitty and results');

  const scoreDTO = record(emptyHistory('fixture-room'), snapshot(raw({ score: {
    points: 75, pointsPerPlayer: { alice: 20, bob: 55 }, privateToken: 'NEVER-SAVE',
  } })), 150);
  assert.equal(scoreDTO.rounds[0].score, 75);
  assert.equal(scoreDTO.rounds[0].pointsPerPlayer.bob, 55);
  assert.doesNotMatch(JSON.stringify(scoreDTO), /NEVER-SAVE/);

  let late = record(emptyHistory('fixture-room'), snapshot(raw({ tricksCompleted: 8, lastCompletedTrickPlays: mkPlays(8),
    currentTrickPlays: mkPlays(9).slice(0, 1), trickLeaderId: 'alice' })), 200);
  late = record(late, snapshot(raw({ status: 'complete', tricksCompleted: 25,
    lastCompletedTrickPlays: mkPlays(25), trickLeaderId: 'carol' })), 201);
  coverage = roundCoverage(late.rounds[0]);
  assert.equal(coverage.complete, false);
  assert.equal(coverage.missingTricks.length, 23);
  assert.match(formatGameSummary(late), /PARTIAL — observed cards only/);
  assert.match(formatGameSummary(late), /1 \| \[not recorded/);
  console.log('PASS: late joins and missing updates produce explicitly partial hands and gap markers');

  let multi = record(emptyHistory('fixture-room'), snapshot(raw({ status: 'complete', tricksCompleted: 1,
    lastCompletedTrickPlays: mkPlays(1, 2), trickLeaderId: 'alice' }), { expectedHandSize: 2 }), 300);
  assert.equal(roundCoverage(multi.rounds[0]).complete, true);
  assert.match(formatGameSummary(multi), />SA SA\*/);
  const broken = structuredClone(multi);
  broken.rounds[0].tricks[0].plays[1].cards[0].id = broken.rounds[0].tricks[0].plays[0].cards[0].id;
  assert.equal(roundCoverage(broken.rounds[0]).complete, false);
  assert.equal(roundCoverage(broken.rounds[0]).duplicateCards.length, 1);
  const invalid = record(emptyHistory('fixture-room'), snapshot(raw({ status: 'complete', tricksCompleted: 1,
    lastCompletedTrickPlays: [{ playerId: 'alice', cards: [{ suit: 'invalid', value: 'X' }] }] })), 301);
  assert.equal(roundCoverage(invalid.rounds[0]).complete, false);
  console.log('PASS: multi-card combinations retain their size; duplicate IDs and malformed plays are detected');

  history = record(history, snapshot(raw({ id: 'round-two', status: 'declaring-trump', numTrumpDeclarations: 0 }),
    { game: { status: 'declaring-trump', numRoundsPlayed: 1 } }), 400);
  history = record(history, snapshot(raw({ id: 'round-two-redeal', status: 'declaring-trump' }),
    { game: { status: 'declaring-trump', numRoundsPlayed: 1 } }), 401);
  assert.equal(history.rounds.length, 3);
  assert.equal(history.rounds[1].interrupted, true);
  assert.equal(history.rounds[0].finished, true);
  assert.match(formatGameSummary(history), /ROUND 1/);
  assert.match(formatGameSummary(history), /ROUND 2/);
  assert.match(formatGameSummary(history), /Interrupted\/redealt/);
  console.log('PASS: multi-round summaries retain prior hands and distinguish redeals');

  for (const count of [5, 6, 7]) {
    const order = Array.from({ length: count }, (_, index) => `p${index}`);
    const roster = Object.fromEntries(order.map((id, position) => [id, { username: id, position }]));
    const plays = order.map((playerId) => ({ playerId, cards: [mkCard(`${playerId}-joker`, 'big_joker', 'JOKER')] }));
    const large = record(emptyHistory('fixture-room'), snapshot(raw({ players: roster, playerOrder: order,
      status: 'complete', trumpSuit: 'big_joker', tricksCompleted: 1, lastCompletedTrickPlays: plays }), { expectedHandSize: 1 }), 500);
    assert.equal(seatsFor(large.rounds[0]).length, count);
    assert.equal(seatsFor(large.rounds[0])[count - 1].label, `P${count}`);
    assert.equal(roundCoverage(large.rounds[0]).complete, true);
    assert.match(formatGameSummary(large), /trump \(主牌\): NT/);
    assert.match(formatGameSummary(large), /JK BJ/);
  }
  console.log('PASS: 5–7 player seating, no-trump, and jokers are supported');

  const takeover = structuredClone(multi);
  takeover.rounds[0].players.replacement = { id: 'replacement', name: '<script>Trump</script>', position: 1, team: 1, level: '2', isBot: false };
  takeover.rounds[0].order[1] = 'replacement';
  assert.equal(seatsFor(takeover.rounds[0]).length, 4);
  assert.equal(roundCoverage(takeover.rounds[0]).hands[1].length, 2);
  assert.match(formatGameSummary(takeover), /bob \/ <script>Trump<\/script>/);
  console.log('PASS: changing occupants retains a single stable seat and its recorded cards');

  const startingLevels = { alice: '2', bob: '2', carol: '2', david: '2' };
  const completedLevels = { alice: '4', bob: '2', carol: '4', david: '2' };
  const game = (fields = {}) => ({ status: 'playing', publicGameId: 'game-one', numRoundsPlayed: 0,
    players, levels: startingLevels, nextZhuangJia: 'alice', ...fields });
  let roles = record(emptyHistory('fixture-room'), snapshot(raw({ trumpDeclarerId: 'bob' }), { game: game() }), 600);
  assert.equal(roles.rounds[0].dealerId, 'alice');
  assert.equal(roles.rounds[0].declarerId, 'bob', 'Trump declarer and assigned dealer are separate roles');
  roles = record(roles, snapshot(raw({ trumpDeclarerId: 'carol', trumpSuit: 'clubs', numTrumpDeclarations: 2 }), { game: game() }), 601);
  roles = record(roles, snapshot(raw({ trumpDeclarerId: 'carol', trumpSuit: 'clubs', numTrumpDeclarations: 2,
    numCardsDeclared: 2, trumpDeclarationCards: [mkCard('c1', 'clubs', '2'), mkCard('c2', 'clubs', '2')] }), { game: game() }), 602);
  assert.equal(roles.rounds[0].declarations.at(-1).count, 2, 'A changed declaration must refresh even when its counter is unchanged');
  roles = record(roles, snapshot(raw({ trumpDeclarerId: 'bob', numTrumpDeclarations: 1 }), { game: game() }), 603);
  assert.equal(roles.rounds[0].declarerId, 'carol', 'An older declaration snapshot cannot undo an overcall');
  const finished = raw({ status: 'complete', trumpDeclarerId: 'carol', trumpSuit: 'clubs', numTrumpDeclarations: 2,
    numCardsDeclared: 2, trumpDeclarationCards: [mkCard('c1', 'clubs', '2'), mkCard('c2', 'clubs', '2')],
    score: 20, attackingTeamWon: false, levelChanges: { alice: 2, bob: 0, carol: 2, david: 0 } });
  roles = record(roles, snapshot(finished, { game: game() }), 604);
  assert.equal(roles.rounds[0].resultRecordedAt, undefined, 'A completed round must wait for matching game results');
  roles = record(roles, snapshot(finished, { game: game({ status: 'round-complete', numRoundsPlayed: 1,
    levels: completedLevels, nextZhuangJia: 'carol' }) }), 605);
  assert.equal(roles.rounds[0].nextDealerId, 'carol');
  assert.deepEqual(roles.rounds[0].finalLevels, completedLevels);
  assert.equal(roles.rounds[0].resultRecordedAt, 605);
  roles = record(roles, snapshot(finished, { game: game({ status: 'round-complete', numRoundsPlayed: 1,
    levels: { alice: 'K' }, nextZhuangJia: 'david' }) }), 606);
  assert.deepEqual(roles.rounds[0].finalLevels, completedLevels, 'Manual edits between rounds must not rewrite the previous result');
  assert.equal(roles.rounds[0].nextDealerId, 'carol');
  assert.match(formatGameSummary(roles), /Trump declarer \(亮主者\): S/);
  assert.match(formatGameSummary(roles), /Next dealer \(下局庄家\): S/);
  assert.match(formatGameSummary(roles), /N: 2 → 4 \(\+2\)/);
  const capped = structuredClone(roles.rounds[0]);
  capped.players.alice.level = 'K'; capped.finalLevels.alice = 'A'; capped.levelChanges.alice = 3;
  assert.equal(model.advancementFor(capped)[0].change, 1, 'Displayed advancement reflects the actual capped level change');
  const lateCompletion = record(emptyHistory('fixture-room'), snapshot(raw({ id: 'late-completion', status: 'complete' }),
    { game: game({ numRoundsPlayed: 1 }) }), 607);
  assert.equal(lateCompletion.rounds[0].number, 2, 'A round-complete snapshot can arrive before its game counter advances');
  console.log('PASS: declarer, dealer, and next dealer remain distinct; reinforcement updates and advancement results survive stale snapshots and level edits');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
