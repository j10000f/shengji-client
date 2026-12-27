// Exercise the actual pinned client's declaration and team helpers offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function main() {
  const source = fs.readFileSync(path.resolve(__dirname, '../upstream/assets/Room-DND2P5kG.js'), 'utf8');
  const between = (start, end) => {
    const first = source.indexOf(start), last = source.indexOf(end, first);
    assert.ok(first >= 0 && last > first, `Pinned helper boundaries: ${start}`);
    return source.slice(first, last);
  };
  const context = vm.createContext({ calls: [] });
  vm.runInContext(`
    const nt = ['small_joker', 'big_joker'], Zn = 2, mo = 2;
    const ke = suit => nt.includes(suit);
    const he = {countBy: (cards, key) => cards.reduce((counts, card) => {
      const value = key(card); counts[value] = (counts[value] || 0) + 1; return counts;
    }, {})};
    ${between('const Bs=', ',Hu=')};
    const ${between('ma=(e,t)', ',mi=')};
    const d = {useMemo: callback => callback()};
    const Dr = 'declare', Pr = 'bury', Br = 'friends', Fr = 'play';
    const V = operation => async args => { calls.push({operation, args}); };
    ${between('function Ei(', 'function Li(')}
    globalThis.helpers = {Uu, Vu, fa, Ei};
  `, context);
  const { Uu, fa, Ei } = context.helpers;
  const card = (suit, trump = true) => ({ suit, isTrumpValue: trump && !suit.includes('joker'), isJoker: suit.includes('joker') });
  const copies = (suit, count) => Array.from({ length: count }, () => card(suit));
  const allowed = (cards, suit, count, own) => [...Uu(cards, suit, count, own)].sort();
  assert.deepEqual(allowed([card('hearts'), card('spades', false), card('small_joker')], null, 0, false), ['hearts']);
  assert.deepEqual(allowed(copies('small_joker', 2), null, 0, false), ['small_joker']);
  assert.deepEqual(allowed([...copies('hearts', 2), ...copies('clubs', 3)], 'hearts', 1, true), ['hearts']);
  assert.deepEqual(allowed([...copies('hearts', 2), ...copies('clubs', 2)], 'hearts', 1, false), ['clubs']);
  assert.deepEqual(allowed(copies('clubs', 2), 'hearts', 2, false), []);
  assert.deepEqual(allowed(copies('small_joker', 2), 'hearts', 2, false), ['small_joker']);
  assert.deepEqual(allowed(copies('big_joker', 2), 'small_joker', 2, false), ['big_joker']);
  assert.deepEqual(allowed(copies('small_joker', 2), 'big_joker', 2, false), []);
  assert.deepEqual(allowed(copies('clubs', 3), 'big_joker', 2, false), ['clubs']);
  console.log('PASS: native declaration eligibility handles opening, reinforcement, overcalls, joker precedence, and 3-deck overrides');

  for (const count of [4, 6]) {
    const playerOrder = Array.from({ length: count }, (_, index) => `p${index}`);
    const players = Object.fromEntries(playerOrder.map((id, position) => [id, { team: position % 2, position }]));
    for (const dealer of playerOrder) {
      const attackers = [...fa({ playerOrder, players, zhuangJia: dealer, isFindingFriendsMode: false, friendCards: [] })];
      assert.deepEqual(attackers, playerOrder.filter((id) => players[id].team !== players[dealer].team));
    }
  }
  const order = ['dealer', 'one', 'two', 'three', 'four'];
  assert.deepEqual([...fa({ playerOrder: order, players: {}, zhuangJia: 'dealer', isFindingFriendsMode: true,
    friendCards: [{ isFriendSet: true, friend: 'two' }, { isFriendSet: false, friend: 'three' }] })], ['one', 'three', 'four']);
  assert.deepEqual([...fa({ playerOrder: order, players: {}, zhuangJia: 'dealer', isFindingFriendsMode: true,
    friendCards: [{ isFriendSet: true, friend: 'dealer' }, { isFriendSet: true, friend: 'dealer' }] })], ['one', 'two', 'three', 'four']);
  const actions = Ei({ sendSeated: callback => callback({ playerId: 'actual-declarer', sessionToken: 'offline-test-token' }) }, 'offline-room');
  await actions.declareTrumpSuit('clubs');
  assert.equal(context.calls[0].args.playerId, 'actual-declarer');
  assert.equal(context.calls[0].args.suit, 'clubs');
  console.log('PASS: native teams follow the dealer and revealed friends; declaration submission uses the acting player ID');
  console.log('NOTE: round advancement and next-dealer selection execute on the remote backend, which is not in this repository');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
