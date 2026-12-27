/*
 * Reconstructed, offline test harness from the conversation.
 * Reads only the supplied bundle; evaluates selected original validator functions in a
 * separate VM context, not the complete browser bundle. Does not connect to any server.
 * Test fixtures exercise only the count/shortage branches, with no need for the full
 * pair/tractor allocator or the imported lodash implementation.
 */
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname, '..', 'code', 'Room-DND2P5kG.js'), 'utf8');
function extract(start, end) {
  const i = source.indexOf(start);
  const j = source.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw new Error('Expected bundle fragment not found: ' + start);
  return source.slice(i, j);
}
const extracted = [
  // Imported joker-suit constant: these are the two observed joker names;
  // for the ordinary-suit scenario this only distinguishes spades from joker suits.
  'const nt=["small_joker","big_joker"];',
  extract('const bt=e=>', ',qo=') + ';',
  extract('const Yc=', ';var Qc') + ';',
  extract('const Hc=', ',Na=') + ';',
  'const ' + extract('Ca=(e,t,s,n)=>', ',ll=4096') + ';',
  'const ' + extract('Jc=({currentTrick:', ';function Kc') + ';',
].join('\n');
const fixtures = `
const mk=(uniqueId,suit,value,isTrumpSuit=false,isTrumpValue=false,isJoker=false,rank=1)=>({uniqueId,suit,value,isTrumpSuit,isTrumpValue,isJoker,rank});
const lead=mk('lead','hearts','K',true);
const joker=mk('j','big_joker','big_joker',false,false,true,18);
const rank=mk('r','spades','2',false,true,false,15);
const heart=mk('h','hearts','5',true,false,false,4);
const plain=mk('p','clubs','9');
const plain2=mk('q','diamonds','8');
const lead2=mk('lead2','hearts','K',true);
const lead3=mk('lead3','hearts','K',true);
const normalLead=mk('leadS','spades','K');
const first=Jc({currentTrick:[normalLead,heart],playerOrder:['A','B','C','D'],trickLeaderId:'A',currentPlayerId:'C'});
const misflagged={...heart,isTrumpSuit:false};
const cases=[
 ['single trump / retain ordinary trump',[plain],[plain,heart],[lead],false],
 ['single trump / retain trump value',[plain],[plain,rank],[lead],false],
 ['single trump / retain joker',[plain],[plain,joker],[lead],false],
 ['single trump / retain multiple trumps',[plain],[plain,heart,joker,rank],[lead],false],
 ['single trump / play other printed-suit trump value',[rank],[plain,rank],[lead],true],
 ['single trump / play joker',[joker],[plain,joker],[lead],true],
 ['single trump / genuinely void',[plain],[plain,plain2],[lead],true],
 ['pair trump / retain last trump',[plain,plain2],[plain,plain2,heart],[lead,lead2],false],
 ['pair trump / play last trump plus filler',[plain,heart],[plain,plain2,heart],[lead,lead2],true],
 ['pair trump / discard when holding two different trumps',[plain,rank],[plain,rank,joker],[lead,lead2],false],
 ['pair trump / play both single trumps',[rank,joker],[plain,rank,joker],[lead,lead2],true],
 ['triple trump / discard when holding two trumps',[plain,plain2,rank],[plain,plain2,rank,joker],[lead,lead2,lead3],false],
 ['triple trump / play two trumps plus filler',[plain,rank,joker],[plain,rank,joker,plain2],[lead,lead2,lead3],true],
 ['ordinary spades lead / void in effective spades, retain trump after earlier trump played',[plain],[plain,heart,rank],first,true],
 ['hypothetical incorrectly flagged heart / accepted as void',[plain],[plain,misflagged],[lead],true],
 ['same heart with correct flag / cannot discard',[plain],[plain,heart],[lead],false],
];
cases.map(([name,play,hand,led,expected])=>({name, expected, result:Ca(play,hand,led,[])}));
`;
const results = vm.runInNewContext(extracted + '\n' + fixtures, Object.create(null), { timeout: 3000 });
let passed = 0;
for (const r of results) {
  const pass = r.expected === r.result.valid;
  if (pass) passed++;
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + r.name + ' | ' + JSON.stringify(r.result));
}
console.log(passed + '/' + results.length + ' expected outcomes reproduced.');
if (passed !== results.length) process.exitCode = 1;
