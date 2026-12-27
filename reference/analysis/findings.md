# Investigation notes

## Verified source locations in uploaded code

- Entry point: `code/index-BNgIl2kF.js` (minified, line 15), `playInstruction` displays the void, short, exact, any, pair, triple and tractor requirements. This describes intended play and is not itself the validator.
- Room bundle: `code/Room-DND2P5kG.js` (minified, line 1). Search by the following minified identifiers:
  - `bt` — isTrumpSuit OR isTrumpValue OR isJoker.
  - `Ge` — identifies cards matching the effective led suit, including all trumps when the lead consists of trumps.
  - `Yc` — enforces card count and suit availability.
  - `Ca` — validates a play against the hand, lead and structure; returns validity and possibly a rejection code.
  - `Hc` — checks matching structure when sufficient cards of the led suit remain.
  - `Jc` — reconstructs the first lead from the current flattened trick and player positions.
  - `ss.fromDTO` — constructs cards from backend-supplied suit and value flags.
  - `wl` — calculates allowed selection, card dimming and play instructions; calls `Ca`.
  - `Ei`, `Ol` — submit play through a backend mutation and reconcile optimistic UI with server response.
  - `Ri` — bot seat and difficulty management, not the AI algorithm.
  - `xi`, `Ni`, `zi` — transform public/authorized private round state and subscribe to backend data.
- The frontend relies on the card classification flags supplied by server data, with joker status also computed from value.

## Results

The recreated harness runs 16 cases. It confirms the original finding: the client's follow-suit validation rejects discards when a correctly classified trump remains, accepts legally mixed filler when the hand is short, and continues to follow the original non-trump suit after a later trump play. A synthetic falsely flagged heart demonstrates that incorrect server card flags could cause misclassification. It does not establish that such flags actually occur in the live game.

The harness assumes the observed small/big joker names for a shared imported constant, which suffices for these fixtures. It uses branches that do not call the full rank allocator. The initial exploratory script from the chat had one missing imported constant in its ordinary-suit case; the follow-up run fixed the fixture. The archived harness combines both runs with the fix.

The validator's rejection diagnostics sometimes use printed suit even when the initial legality decision already used effective suit. This can make an error message generic or misleading, not make a rejected play legal.

## Backend and access

The supplied bundles identify Convex as the backend and show bot management calls. Neither supplied file contains the decision-making algorithm for bots. Searches for a current public repository, the site name, the deployment identifier and distinctive validator strings did not reveal an accessible source repository. An older associated GitHub link returned 404. The actual server validator and bot behavior therefore remain unverified.

A custom companion client may be feasible using authorized, supported game operations, but cross-origin access/session compatibility and developer permission have not been established. The client cannot display server-only bot cards it has never received. A complete round recorder can reconstruct playable bot hands retrospectively from their played cards.

## Source links

- Official game: https://game.shengji.io/new
- Official rules: https://www.shengji.io/rules
- Supplied entry-point bundle: https://game.shengji.io/assets/index-BNgIl2kF.js
- Supplied room bundle: https://game.shengji.io/assets/Room-DND2P5kG.js
- Unobtained shared module: https://game.shengji.io/assets/NameField-DycKlmPN.js
- Earlier associated repository (inaccessible when checked): https://github.com/jinjennifer/shengji
- Distinct open-source implementation (not the same site): https://github.com/rbtying/shengji
- Convex backend functions: https://docs.convex.dev/functions/overview
- Convex internal functions: https://docs.convex.dev/functions/internal-functions
- Convex React client: https://docs.convex.dev/api/classes/react.ConvexReactClient
- Convex JavaScript client: https://docs.convex.dev/client/javascript/overview
- Convex deployment API: https://docs.convex.dev/deployment-api/overview
