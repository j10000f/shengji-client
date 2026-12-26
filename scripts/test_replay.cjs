const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const root = path.resolve(__dirname, '../src');
  const moduleURL = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const historyURL = moduleURL(fs.readFileSync(path.join(root, 'history-model.js'), 'utf8'));
  const { recordPublicSnapshot: record, emptyHistory } = await import(historyURL);
  const replay = await import(moduleURL(fs.readFileSync(path.join(root, 'replay-model.js'), 'utf8').replace('"./history-model.js"', JSON.stringify(historyURL))));
  const codec = await import(moduleURL(fs.readFileSync(path.join(root, 'replay-codec.js'), 'utf8')));
  const ids = ['n', 'e', 's', 'w'];
  const players = Object.fromEntries(ids.map((id, position) => [id, { username: `${id} 张三`, position, team: position % 2 }]));
  let history = emptyHistory('round trip');
  for (let number = 1; number <= 25; number++) {
    history = record(history, { room: history.room, game: { status: 'playing', players }, expectedHandSize: 25,
      round: { id: 'round', players, playerOrder: ids, status: number === 25 ? 'complete' : 'playing',
        tricksCompleted: number, trickLeaderId: 'e', currentTrickPlays: [],
        lastCompletedTrickPlays: ids.map((playerId) => ({ playerId, cards: [{ uniqueId: `${playerId}-${number}`, suit: 'spades', value: 'A' }] })) } }, number);
  }
  const round = history.rounds[0];
  const lengths = (frame) => Object.values(frame.hands).map((cards) => cards.length);
  assert.deepEqual(lengths(replay.replayFrame(round, 0)), [25, 25, 25, 25]);
  assert.deepEqual(lengths(replay.replayFrame(round, 1)), [24, 25, 25, 25]);
  assert.equal(replay.replayFrame(round, 4).winnerId, 'e');
  assert.equal(replay.replayFrame(round, 5).table.length, 1);
  assert.equal(replay.replayFrame(round, 5).trick, 2);
  assert.deepEqual(lengths(replay.replayFrame(round, 10000)), [0, 0, 0, 0]);
  assert.equal(replay.replayFrame(round, -5).step, 0);
  assert.equal(replay.replayFrame(round, NaN).step, 0);
  assert.equal(replay.replayFrame(round, 1.5).step, 1);
  assert.deepEqual(lengths(replay.tableAtPlay(round, 25, 'e')), [0, 1, 1, 1]);
  assert.equal(replay.handAtPlay(round, 25, 'e').cards[0].id, 'e-25');
  assert.equal(replay.tableAtPlay({ ...round, finished: false }, 1, 'n'), null);
  assert.equal(replay.handAtPlay(round, 99, 'n'), null);
  assert.deepEqual(round.tricks[0].plays[0].cards.map((card) => card.id), ['n-1'], 'frame generation must not mutate the recording');
  const unknownIds = structuredClone(round);
  for (const trick of unknownIds.tricks) for (const play of trick.plays) for (const card of play.cards) card.id = null;
  assert.deepEqual(lengths(replay.replayFrame(unknownIds, 1)), [24, 25, 25, 25]);
  const partial = { ...round, tricks: round.tricks.slice(1) };
  assert.equal(replay.replayFrame(partial).complete, false);
  assert.deepEqual(lengths(replay.replayFrame(partial)), [24, 24, 24, 24]);
  console.log('PASS: replay removes physical card copies in order, resets tricks, reconstructs every pre-move hand, and labels gaps');

  const before = JSON.stringify(history);
  const encoded = await codec.encodeReplay(history);
  assert.match(encoded, /^v1\.[A-Za-z0-9_-]+$/);
  assert.ok(encoded.length < before.length / 2, 'URL data should be compressed');
  assert.deepEqual(await codec.decodeReplay(encoded), history);
  assert.equal(JSON.stringify(history), before);
  global.window = { __SHENGJI_BASE_PATH__: '/Shengji/', location: { origin: 'https://example.github.io' } };
  const link = new URL(await codec.createReplayLink(history));
  assert.equal(link.pathname, '/Shengji/replay.html');
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('data'), encoded);
  assert.deepEqual(await codec.decodeReplay(new URLSearchParams(link.hash.slice(1)).get('data')), history);
  for (const invalid of ['', 'v2.invalid', 'v1.%broken', 'v1.notgzip', 'v1.' + 'A'.repeat(10 * 1024 * 1024)]) {
    await assert.rejects(codec.decodeReplay(invalid));
  }
  await assert.rejects(codec.encodeReplay({ version: 2, room: 'bad', rounds: [] }));
  const invalid = structuredClone(history);
  invalid.rounds[0].tricks[0].plays[0].cards[0].value = 'bogus';
  await assert.rejects(codec.encodeReplay(invalid), /Invalid play/);
  console.log(`PASS: gzip/base64url round trip preserves all data (${before.length} → ${encoded.length} characters), supports Pages prefixes, and rejects invalid data`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
