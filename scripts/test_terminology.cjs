// Exercise the actual pinned English dictionary with the presentation override.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function main() {
  const root = path.resolve(__dirname, '..');
  const bundle = fs.readFileSync(path.join(root, 'upstream/assets/index-BNgIl2kF.js'), 'utf8');
  const start = bundle.indexOf('Ex={languageName:') + 3;
  const end = bundle.indexOf('},bx=', start) + 1;
  const original = vm.runInNewContext('(' + bundle.slice(start, end) + ')', { bv: { 1: '1st', 2: '2nd', 3: '3rd' } });
  const source = fs.readFileSync(path.join(root, 'src/terminology.js'), 'utf8');
  const { applyGameplayTerminology, annotateGameplayTerms } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const bilingual = applyGameplayTerminology({ ...original });

  assert.equal(bilingual.partner, 'Partner · 队友');
  assert.equal(bilingual.opponent, 'Opponent · 对手');
  assert.equal(bilingual.playCards, 'Play Cards · 出牌');
  assert.equal(bilingual.buryKitty, 'Bury kitty · 扣底');
  assert.equal(bilingual.startTitle, original.startTitle);
  assert.equal(bilingual.enterYourName, original.enterYourName);
  assert.equal(bilingual.next, original.next);
  assert.equal(bilingual.cancel, original.cancel);
  assert.equal(bilingual.feedbackQuestionIdea, original.feedbackQuestionIdea);
  assert.equal(bilingual.playWithFriends, original.playWithFriends);
  assert.equal(bilingual.playWithBots, original.playWithBots);
  assert.equal(bilingual.inviteHint, original.inviteHint);
  assert.equal(bilingual.iconName, original.iconName);
  for (const key of ['ready', 'readyConfirmed', 'notReady', 'allPlayersReady', 'everyoneReady',
    'waitingSeat', 'waitingOn', 'seated', 'away', 'joining', 'reconnect', 'reconnecting',
    'gameMode', 'createTable', 'newTable', 'joinRoom', 'joinTable', 'chooseSeat', 'sitHere',
    'allBots', 'botSettings', 'removeBot', 'letsPlay', 'botRanks']) {
    assert.equal(bilingual[key], original[key], key + ' is routine interface text');
  }
  console.log('PASS: gameplay labels are bilingual; general UI and names are preserved');

  const kinds = ['void', 'short', 'exact', 'any', 'pair', 'triple', 'tractor', 'pairs',
    'includePair', 'includePairs', 'includeTractor', 'includeTriple', 'tripleAndTractor', 'includeTripleAndPairs'];
  for (const suit of ['trump', 'spades', 'hearts', 'clubs', 'diamonds']) {
    for (const kind of kinds) {
      const input = { kind, suit, count: 4, inSuit: 2, missing: 2, pairCount: 2 };
      const actual = bilingual.playInstruction(input);
      assert.match(actual, /\([\u3400-\u9fff]+\)/);
      assert.equal(actual.replace(/ \([\u3400-\u9fff]+\)/g, ''), original.playInstruction(input));
      assert.equal(annotateGameplayTerms(actual), actual);
    }
  }
  assert.equal(bilingual.playInstruction({ kind: 'pair', suit: 'trump' }), 'Follow (跟牌) with a trump (主牌) pair (对子)');
  assert.equal(bilingual.playInstruction({ kind: 'tractor', suit: 'spades' }), 'Follow (跟牌) with a tractor (拖拉机) of spades (黑桃)');
  console.log('PASS: all 70 suit/structure hint combinations retain their English wording and gain inline terms');

  for (const copies of [1, 2, 3]) {
    for (const length of [1, 2, 3]) {
      const input = { copies, length, count: 2, isHigher: true };
      const hint = bilingual.losingTrumpHint(input);
      assert.equal(hint.replace(/ \([\u3400-\u9fff]+\)/g, ''), original.losingTrumpHint(input));
      assert.match(hint, /trick \(轮\)/);
    }
  }
  assert.equal(annotateGameplayTerms('Follow the led suit'), 'Follow (跟牌) the led suit (首引花色)');
  assert.equal(annotateGameplayTerms('Cannot shuai: an opponent can beat part of this throw.'),
    'Cannot shuai (甩牌): an opponent (对手) can beat part of this throw (甩牌).');
  assert.equal(bilingual.declareSuit(bilingual.suitNames.spades), 'Declare (亮主) spades (黑桃)');
  assert.equal(bilingual.trumpDeclaredBy('Trump Master'), 'Trump (主牌) declared (亮主) by Trump Master');
  assert.equal(bilingual.setAsZhuangjia('Dealer'), 'Set Dealer as dealer (庄家)');
  assert.equal(bilingual.defendingTeam('Partner'), 'Partner, defending (庄家方)');
  assert.equal(bilingual.waitingOn('Ready'), 'Waiting on Ready');
  assert.equal(bilingual.inviteAfterRound, 'A friend can join when this round (局) ends.');
  assert.match(bilingual.noTrumpTip('2'), /NT \/ no trump \(无主\)/);
  assert.doesNotMatch(bilingual.noTrumpTip('2'), /\(no trump \(/);
  console.log('PASS: warnings, declarations, and interpolated player names remain correct');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
