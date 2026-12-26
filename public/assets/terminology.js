// Presentation only: never translate card IDs, suit IDs, player names, or API data.
// Compact UI labels use a middle dot; prose annotates terms in parentheses.
const labels = {
  modeShengji: "升级",
  modeFindingFriends: "找朋友",
  teams: "队伍",
  partner: "队友",
  opponent: "对手",
  friend: "朋友",
  friends: "朋友",
  zhuangjia: "庄家",
  nextZhuangjia: "下局庄家",
  zhuangjiaTrailing: "庄家落后",
  friendTrailing: "朋友落后",
  level: "级数",
  levelLabel: "级数",
  trump: "主牌",
  noTrump: "无主",
  notDeclared: "未亮主",
  points: "得分",
  suit: "花色",
  value: "点数",
  currentTurn: "当前出牌",
  playCards: "出牌",
  buryKitty: "扣底",
  buryingKitty: "扣底中",
  callFriend: "叫朋友",
  callFriends: "叫朋友",
  nextFriend: "下一个朋友",
  copyPlayed: "第几张",
  restartRound: "重新发牌",
  roundResults: "本局结果",
  winGame: "赢得整场",
  winRound: "获胜",
  levelUp: "升级",
  lastTrick: "上一轮",
  bot: "机器人",
};

const terms = {
  "finding friends": "找朋友",
  shengji: "升级",
  "no trump": "无主",
  "no-trump": "无主",
  "trump cards": "主牌",
  "trump card": "主牌",
  trump: "主牌",
  "small jokers": "小王",
  "small joker": "小王",
  "big jokers": "大王",
  "big joker": "大王",
  jokers: "王牌",
  joker: "王牌",
  "led suit": "首引花色",
  "follow suit": "跟花色",
  "bury kitty": "扣底",
  burying: "扣底",
  bury: "扣底",
  kitty: "底牌",
  "declare trump": "亮主",
  "declared trump": "已亮主",
  declare: "亮主",
  reinforce: "加固",
  call: "叫牌",
  "fixed teams": "固定队伍",
  "other team": "对方",
  "defending team": "庄家方",
  defending: "庄家方",
  teams: "队伍",
  team: "队伍",
  partners: "队友",
  partner: "队友",
  opponents: "对手",
  opponent: "对手",
  friends: "朋友",
  friend: "朋友",
  dealer: "庄家",
  spades: "黑桃",
  spade: "黑桃",
  hearts: "红桃",
  heart: "红桃",
  clubs: "梅花",
  club: "梅花",
  diamonds: "方块",
  diamond: "方块",
  pairs: "对子",
  pair: "对子",
  triples: "三张",
  triple: "三张",
  tractors: "拖拉机",
  tractor: "拖拉机",
  singles: "单张",
  single: "单张",
  combinations: "组合",
  combination: "组合",
  shuai: "甩牌",
  throw: "甩牌",
  suit: "花色",
  suits: "花色",
  value: "点数",
  values: "点数",
  levels: "级数",
  level: "级数",
  points: "得分",
  tricks: "轮",
  trick: "轮",
  rounds: "局",
  round: "局",
  hand: "手牌",
  dealing: "发牌中",
  dealt: "发牌",
  "re-dealt": "重新发牌",
  follow: "跟牌",
  lead: "首引",
  play: "出牌",
};

const pattern = new RegExp(
  "\\b(?:" + Object.keys(terms).sort((a, b) => b.length - a.length).join("|") + ")\\b",
  "gi",
);

export function annotateGameplayTerms(text) {
  if (typeof text !== "string") return text;
  return text.replace(pattern, (term, offset) => {
    // Hints may pass through both the dictionary and the play-hint component.
    const annotated = /^\s*\([^)]*[\u3400-\u9fff][^)]*\)/.test(text.slice(offset + term.length));
    return annotated ? term : `${term} (${terms[term.toLowerCase()]})`;
  });
}

export function renderGameplayLabel(text, jsx) {
  if (typeof text !== "string") return text;
  const parts = text.split(" · ");
  if (parts.length !== 2 || !/[\u3400-\u9fff]/.test(parts[1])) return text;
  return jsx.jsxs("span", {
    className: "gameplay-label",
    children: [
      jsx.jsx("span", { className: "gameplay-label-english", children: parts[0] }),
      " ",
      jsx.jsx("span", { className: "gameplay-label-hanzi", lang: "zh-CN", children: parts[1] }),
    ],
  });
}

const proseKeys = [
  "botsShengjiOnly", "shengjiTeams",
  "findingFriendsTeams", "playInstructions", "showTrickWinner", "restartRoundConfirm",
  "restartRoundFailed", "botSeatsOpen",
  "takeOverBotInstead", "sitWhenRoundEnds", "declareHint", "reinforceNudge",
  "declareNoTrumpSmall", "declareNoTrumpBig", "noTrumpHintTitle", "kittyBookmarked",
  "fromKitty", "selectValidCard", "failedToPlayCards", "failedToDeclareTrump",
  "failedToBuryKitty", "failedToCallFriends", "friendAlreadyCalled",
  "levelsMustMatchWithoutZhuangjia", "joinWhenRoundEnds",
];

export function applyGameplayTerminology(english) {
  const original = { ...english };
  for (const [key, hanzi] of Object.entries(labels)) {
    if (typeof original[key] !== "string") throw new Error(`Missing gameplay label: ${key}`);
    english[key] = `${original[key]} · ${hanzi}`;
  }
  for (const key of proseKeys) english[key] = annotateGameplayTerms(original[key]);
  english.suitNames = Object.fromEntries(
    Object.entries(original.suitNames).map(([key, name]) => [key, annotateGameplayTerms(name)]),
  );
  // These messages contain only ranks, counts, suits, or fixed English text.
  for (const key of [
    "playInstruction", "losingTrumpHint", "levelValue", "levelVersus", "declareSuit",
    "reinforceSuit", "declareNudge", "noTrumpHint", "noTrumpTip", "secondsToDeclare",
    "buryProgress", "levelsGained", "selectingFriend",
  ]) {
    english[key] = (...args) => annotateGameplayTerms(original[key](...args));
  }
  // Interpolate player names after annotation so names such as 'Trump' survive.
  english.trumpDeclaredBy = (name) => `Trump (主牌) declared (亮主) by ${name}`;
  english.setAsZhuangjia = (name) => `Set ${name} as dealer (庄家)`;
  english.defendingTeam = (name) => `${name}, defending (庄家方)`;
  english.declaredTrumpCards = "Declared trump (已亮主) cards on the table";
  // 'Play with friends' and invitation prose concern people, rather than the
  // card-play action or the hidden 'friend' role, so leave that prose alone.
  english.inviteAfterRound = "A friend can join when this round (局) ends.";
  english.noTrumpHintTitle = "NT / no trump · 无主";
  english.noTrumpTip = (level) => annotateGameplayTerms(
    original.noTrumpTip(level).replace("NT (no trump)", "NT / no trump"),
  );
  english.trumpTag = " (trump · 主牌)";
  return english;
}
