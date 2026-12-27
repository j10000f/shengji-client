# Shengji.io investigation — chat transcript

This is a user-facing transcript through the archive request, reconstructed from the messages in this conversation. The rich visual components are represented as readable Markdown, and citation widgets are replaced by their source links. Attachment-only turns are labeled. Private reasoning, internal instructions and raw tool metadata are not included.

---

## User
https://game.shengji.io/new
Analyze this game. It seems that when the trump suit is active for a trick, some play non-trump (suit/value/joker) as if they are out but later use trump suit. Is there a rule difderence about this?

## Assistant
I checked [Shengji.io’s official rules](https://www.shengji.io/rules). **Players cannot discard non-trump cards when trump is led if they still have trump cards in their hand.** The game follows the traditional Shengji rule in this respect.

However, there are a few situations that could explain what you're seeing.

### 1. Someone trumping a trick does not change the led suit

This is the most likely explanation.

Suppose hearts are trump and the current level is 2.

| Player | Card played | Explanation |
|---|---|---|
| A | K♠ | Leads spades |
| B | 5♥ | Trumps because they have no spades |
| C | 9♣ | Discards because they have no spades |
| D | A♠ | Follows spades |

Player C can legally retain their trump cards for later tricks. Even though Player B played a trump, spades remain the required suit for this trick.

### 2. All trump cards belong to the same effective suit

If hearts are trump and the level is 2, the trump hierarchy is:

- Highest strength
- Big Joker, Small Joker
- 2♥
- 2♠, 2♣, 2♦
- A♥, K♥, Q♥, …, 3♥
- Lowest strength

If any of these cards is led, everyone must follow with a trump card if they have one. There is no separate obligation to follow the printed suit, trump rank or joker type.

### 3. Pairs and tractors still require following suit

If someone leads a pair of trump cards, a player must:

- Play a trump pair if they have one.
- Otherwise, play two individual trump cards if available.
- Play one trump and one non-trump if they only have one trump remaining.
- Play two non-trumps if they have no trumps left.

Not having a matching pair does **not** excuse someone from playing their remaining trumps. [Official rules](https://www.shengji.io/rules)

### 4. No-trump rounds

If jokers were used to declare no-trump (NT), only jokers and cards of the current level count as trump. None of the four ordinary suits is designated trump.

### Is it a bug?

If a player discards an entirely non-trump card when **the first card of the trick is trump**, and then plays a genuine trump card in a subsequent trick of the same round, that contradicts the website's published rules and could be a game validation bug.

I've verified the documented rules, but haven't reproduced the behavior in a live game. If you send me a screenshot or the sequence of cards played, I can determine whether it was a legal move or a bug.

---

## User
Can you check code?

## Assistant — progress
I’ll check whether the site’s actual game logic is publicly available, especially the code that validates follow-suit plays.

## Assistant
I tried to inspect the actual implementation, not just the published rules.

Here's what I found:

- **GitHub source repository:** An older repository associated with Shengji.io returns a 404 error.
- **Live JavaScript:** I located the website's [deployed JavaScript bundle](https://game.shengji.io/assets/index-BNgIl2kF.js), but couldn't retrieve its contents through my browser.
- **Server-side code:** I haven't found a publicly accessible copy.

### What I would specifically check

The card validation logic should behave roughly like this (illustrative pseudocode, not the site's actual code):

```javascript
requiredTrumpCount = Math.min(trumpsInHand, leadCardCount);

if (trumpsPlayed < requiredTrumpCount) {
    return false; // Illegal play
}
```

Potential bugs that could explain your observation include:

- Checking the printed suit instead of the effective trump suit.
- Incorrectly treating trump-rank cards and jokers as separate suits.
- Allowing players without matching pairs or tractors to discard non-trumps while retaining trump cards.
- Bot players using a different validation path from human players.

**Were you playing against bots when you noticed this?** If so, the fourth possibility is particularly worth investigating.

If you download and upload the JavaScript bundle here, I can inspect its actual logic and look for the specific defect.

---

## User
[Attachment: index-BNgIl2kF.js]

## Assistant — progress
Thanks, I have the JavaScript bundle now. I’ll trace how it classifies trumps, validates plays, and handles bots.

## Assistant
I analyzed the uploaded `index-BNgIl2kF.js` file. There are some useful findings.

### 1. The code confirms the intended follow-suit rule

I found the actual `playInstruction` function, which handles these cases:

| Condition | Game instruction |
|---|---|
| `void` | Play any card because you're out of the required suit |
| `short` | Play all remaining cards in the required suit, then add other cards |
| `any` | Follow with the required number of cards in the suit |
| `pair` | Follow with a pair |
| `tractor` | Follow with a tractor |

The function explicitly treats `"trump"` as its own suit.

This reinforces that **there is no intended rule allowing players to save trump cards by discarding non-trumps when trump is led.**

### 2. I located the separate gameplay file

The uploaded JavaScript is primarily the application's entry point. It dynamically imports another file when entering the game room:

```javascript
import("./Room-DND2P5kG.js")
```

That is the next file I need to examine for card classification, move validation and bot behavior.

The application also uses a Convex backend, so some authoritative gameplay logic may reside on the server rather than in the browser.

### 3. Please upload this additional file

[Room-DND2P5kG.js](https://game.shengji.io/assets/Room-DND2P5kG.js)

Once you upload it, I can investigate whether there is an implementation bug involving:

- Trump suit, trump rank and joker classification.
- Multi-card follow-suit requirements.
- Bots discarding non-trumps while retaining trumps.
- Differences between client-side and server-side validation.

So far, I've confirmed the intended rule from the actual code, but haven't yet located the function that enforces it.

---

## User
[Attachment: Room-DND2P5kG.js]

## Assistant — progress
I’ll inspect the room bundle now and trace the actual move-validation logic, including whether bots use it too.

## Assistant — progress
I found the actual validator. It combines trump suit, trump rank, and jokers into one category. I’m testing several representative hands against the extracted functions now.

## Assistant
I've now analyzed both JavaScript files and tested the actual card-validation functions. **The client-side code correctly enforces trump-following rules.** However, I found a potential weakness that could explain what you're observing.

### 1. Trump classification is correct

The actual code in `Room-DND2P5kG.js` contains:

```javascript
const bt = e =>
    e.isTrumpSuit || e.isTrumpValue || e.isJoker;
```

A card qualifies as trump if it meets any of those three conditions. They are treated as a single effective suit.

### 2. I tested the actual validator

I extracted the validation functions and ran them locally with simulated hands, assuming hearts are trump and the level is 2.

| Scenario when trump is led | Code result |
|---|---|
| Discard while holding 5♥ | Rejected |
| Discard while holding 2♠ | Rejected |
| Discard while holding a joker | Rejected |
| Follow with 2♠ | Accepted |
| Follow with a joker | Accepted |
| Discard when genuinely out of trump | Accepted |
| Discard two cards against a trump pair while retaining one trump | Rejected |
| Play the last trump plus a non-trump against a pair | Accepted |
| Follow a trump pair with two individual trumps when no pair is available and only two trumps remain | Accepted |

All these outcomes are consistent with traditional Shengji rules.

### 3. A potential weakness in trump classification

The client relies on the server-supplied `isTrumpSuit` and `isTrumpValue` flags instead of independently calculating them from the current round's declared trump suit and rank.

I tested a hypothetical incorrectly flagged card:

| Card | Server flag | Discarding while holding it |
|---|---|---|
| 5♥ | `isTrumpSuit: true` | Rejected |
| 5♥ | `isTrumpSuit: false` | Accepted |

If the server incorrectly assigns or updates these flags, the client could mistakenly believe a player has run out of trump.

This is a confirmed weakness in how the client handles incorrect card data, but **not a confirmed occurrence in the live game**.

### 4. Bot behavior is handled by the server

The architecture appears to work like this:

- Human player — client-side validation.
- Bot player — server-side decisions.
- Both feed into the Convex backend — authoritative game state and play processing.
- Trick displayed to all players.

The bot decision-making algorithm isn't included in the downloaded JavaScript files. Therefore, I cannot verify whether bots are subjected to the same validation logic as humans on the server.

### My conclusion

There is **no intentional rule difference** regarding following trump.

If what you observed happened against bots, and trump was genuinely led, I would suspect one of the following:

- A server-side bot validation bug.
- Incorrect trump classification flags.
- A game-state synchronization issue.

The client-side validator itself passed the relevant tests. To establish the exact cause, I would need either the backend source code or a recording of the questionable plays in a live round.

---

## User
Can you find server side and or bot code?

## Assistant — progress
I’ll look for the project’s current public source repository and determine whether the Convex backend or bot implementation is published.

## Assistant
I searched GitHub for the current Shengji.io project, its deployment identifier, and distinctive strings from the validation code. **I couldn't locate a publicly accessible copy of its server-side or bot source code.**

However, I confirmed a few more details.

### Backend and bot architecture

| Component | Status |
|---|---|
| Frontend game engine | Located and analyzed |
| Client-side card validator | Located and tested |
| Backend | Identified as Convex |
| Server-side move validator | Not publicly available in the sources I found |
| Bot decision algorithm | Not located |

The website supports three bot difficulty levels: **Rookie, Apprentice, and Master**. The frontend contains functions to manage these bots, but not the algorithms that decide which cards they play.

Convex executes backend functions on its servers. Exposing an API to the browser does not expose the source code implementing that API. [Convex functions documentation](https://docs.convex.dev/functions/overview)

### We can still investigate without the source code

The best alternative is to analyze a complete game round:

1. Record the trump suit and rank.
2. Record every card played by each bot.
3. Identify cases where a bot discarded a non-trump against a trump lead.
4. Check if that same bot subsequently played a genuine trump.

That would establish whether the server actually permitted an illegal move, regardless of how the bot algorithm works.

**If you upload a screen recording of a round where this happens, I can audit the entire sequence against the game rules and the validator we've already extracted.**

---

## User
Any way to mod the game to expose the bots' hands?

## Assistant
**Possibly, but not simply by modifying the browser's JavaScript.**

From the code we analyzed, Shengji.io separates game data into two categories:

| Data | Available to your browser? |
|---|---|
| Your own hand | Yes |
| Cards played by other players | Yes |
| Trump suit and rank | Yes |
| Bot difficulty | Yes |
| Bots' unplayed cards | Apparently not |

The frontend receives a private `myHand` object for your player, rather than everyone's hands. A browser modification cannot reveal data it never receives.

### Alternatives

#### 1. Create a replay and debugging mod

We could build a browser userscript that records every card played throughout a round.

Once the round ends, it could reconstruct each bot's starting playable hand and show exactly which cards it held at every previous trick.

This would allow us to **automatically detect illegal discards**, without requiring access to the backend.

#### 2. Add a live card tracker

A browser overlay could track:

- Remaining trump cards.
- Remaining cards by suit and rank.
- Which bots have indicated they are out of a suit.
- Contradictions when bots subsequently play cards in a suit they appeared to have exhausted.

#### 3. Add an open-hand practice mode

If the developer provides access to the backend source, we could add a debug setting that reveals all bot hands in a private, bot-only practice game.

**I'd recommend option 1 for investigating your suspected bug.** It would give us definitive evidence of whether bots retained trump cards while illegally discarding, and it can be implemented entirely on the browser side.

---

## User
Can we self-host an app which interfaces with the shengji.io server?

## Assistant
**Yes, potentially.** We could self-host a custom companion app while continuing to use Shengji.io’s existing backend, provided the server permits third-party clients.

From the JavaScript files we've analyzed, we already know the game uses React and Convex. Convex provides official JavaScript libraries for real-time WebSocket communication with its backend. [Convex React client documentation](https://docs.convex.dev/api/classes/react.ConvexReactClient)

### Proposed architecture

Our self-hosted app — custom interface, card tracker, replay, bug detection

↕ Convex client · WebSocket

Existing Shengji.io backend — game state, validation, bot AI, scoring

### What could we implement?

| Feature | Feasibility |
|---|---|
| Custom game dashboard | Likely |
| Real-time trick tracking | Likely |
| Private bot game interaction | Subject to API access |
| Automatic rule-violation detection | Yes |
| Complete game history and replay | Yes, if recorded |
| Reconstruct bot hands after a round | Yes |
| Reveal hidden bot hands live | Requires backend support |
| Modify bot AI | Requires backend source |

### What's still missing?

The room JavaScript imports another shared module containing API references:

[NameField-DycKlmPN.js](https://game.shengji.io/assets/NameField-DycKlmPN.js)

If you upload this file, I can examine the API function references and determine more precisely what game operations are exposed to the client.

### My recommendation

Build a self-hosted **Shengji Debugger** with a distinct interface focused on card tracking, replay, statistics, and automatic detection of illegal bot moves.

We would retain the existing server's game engine rather than implement it from scratch. We would first need to verify whether the backend accepts authorized requests from an independently hosted client; I haven't verified that yet.

---

## User
Export an entire archive with the entire chat log and code files.

## Assistant — progress
I’ll package the conversation transcript, the JavaScript files you uploaded, and the validation-test findings into a single ZIP archive.
