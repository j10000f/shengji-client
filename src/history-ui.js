import { advancementFor, declarerFor, formatAdvancement, formatCard, formatGameSummary, formatHolding, formatPlay, roundCoverage, seatsFor, seatForPlayer } from "./history-model.js";
import { getHistorySnapshot, readHistoryNotation, readHistoryPreference, subscribeHistory, writeHistoryPreference } from "./history-store.js";
import { tableAtPlay } from "./replay-model.js";
import { createReplayLink } from "./replay-codec.js";

const suitTitles = [
  ["spades", "♠", "Spades · 黑桃"], ["hearts", "♥", "Hearts · 红桃"],
  ["diamonds", "♦", "Diamonds · 方块"], ["clubs", "♣", "Clubs · 梅花"],
];

export function createHistoryPanel(React, jsx, Card, createPortal = (node) => node) {
  const h = (tag, props, ...children) => React.createElement(tag, props, ...children.flat());
  const term = (en, zh) => h("span", { className: "history-term" }, en, " ", h("span", { lang: "zh-CN" }, zh));
  const seatName = (round, id) => seatForPlayer(round, id)?.label || "?";

  function CardList({ cards, notation }) {
    if (!cards?.length) return "—";
    if (notation === "bridge") return cards.map((card) => formatCard(card)).join(" ");
    if (notation === "readable") return h("span", { className: "history-readable-cards" }, cards.map((card, index) =>
      h("span", { key: index, "data-red": ["hearts", "diamonds", "big_joker"].includes(card.suit) || undefined }, formatCard(card, "readable"))));
    return h("span", { className: "history-card-pictures", "data-testid": "history-card-pictures" }, cards.map((card, index) =>
      h("span", { key: index, className: "history-card-picture", title: formatCard(card, "readable"), "aria-label": formatCard(card, "readable") },
        Card ? h(Card, { suit: card.suit, value: card.value, dataCardKind: "history" }) :
          h("span", { className: "history-card-fallback", "data-card-kind": "history", "data-red": ["hearts", "diamonds", "big_joker"].includes(card.suit) || undefined },
            h("strong", null, card.suit.includes("joker") ? formatCard(card) : card.value),
            h("span", { "aria-hidden": true }, suitTitles.find(([suit]) => suit === card.suit)?.[1] || "★")))));
  }

  function TrickTable({ round, notation, preview, onPreview }) {
    const seats = seatsFor(round);
    const max = Math.max(round.tricksCompleted, ...round.tricks.map((trick) => trick.number), 0);
    if (!max) return h("p", { className: "history-empty" }, "No plays yet. Public plays will appear here as they happen.");
    return h("div", { className: "history-table-scroll", tabIndex: 0, role: "region", "aria-label": "Trick record · 牌谱" },
      h("table", { className: "history-tricks", "data-testid": "history-tricks" },
        h("thead", null, h("tr", null, h("th", { scope: "col" }, "#"),
          seats.map((seat) => h("th", { key: seat.position, scope: "col", title: seat.name },
            h("strong", null, seat.label), h("span", { className: "history-player" }, seat.name))),
          h("th", { scope: "col" }, term("Won", "获胜")))),
        h("tbody", null, Array.from({ length: max }, (_, offset) => {
          const number = offset + 1, trick = round.tricks.find((entry) => entry.number === number);
          if (!trick) return h("tr", { key: number, className: "history-missing" }, h("th", { scope: "row" }, number),
            h("td", { colSpan: seats.length + 1 }, "Not recorded"));
          return h("tr", { key: number, "data-live": !trick.complete || undefined },
            h("th", { scope: "row" }, number, !trick.complete && h("span", { className: "history-live-dot", title: "In progress · 对局中" })),
            seats.map((seat) => {
              const play = trick.plays.find((entry) => seat.playerIds.includes(entry.playerId));
              const lead = play && trick.plays[0]?.playerId === play.playerId;
              const won = play && trick.winnerId === play.playerId;
              const expandable = round.finished && play;
              const expanded = preview?.trick === number && preview?.playerId === play?.playerId;
              return h("td", { key: seat.position, "data-winner": won || undefined },
                h(expandable ? "button" : "span", { className: "history-play", type: expandable ? "button" : undefined,
                  "data-testid": expandable ? "history-play-preview" : undefined,
                  "aria-haspopup": expandable ? "dialog" : undefined, "aria-expanded": expandable ? !!expanded : undefined,
                  onClick: expandable ? (event) => onPreview(number, play.playerId, event.currentTarget) : undefined,
                  "aria-label": `${seat.label}, trick ${number}: ${lead ? "Lead (首引): " : ""}${formatPlay(play, notation === "bridge" ? "bridge" : "readable")}${won ? ", winner (获胜)" : ""}${expandable ? ". Show all hands before this play" : ""}` },
                  lead && h("span", { className: "history-lead", "aria-hidden": true }, ">"), h(CardList, { cards: play?.cards, notation }),
                  won && h("span", { className: "history-star", "aria-hidden": true }, "*")));
            }), h("td", null, trick.winnerId ? seatName(round, trick.winnerId) : "—"));
        }))),
    );
  }

  function Hands({ round, notation }) {
    if (!round.finished) return null;
    const coverage = roundCoverage(round), seats = seatsFor(round);
    return h("section", { "data-testid": "history-hands", className: "history-hands" },
      h("p", { className: coverage.complete ? "history-note" : "history-warning" },
        coverage.complete ? "Starting playable hands, reconstructed from all plays (after kitty / 扣底后)." :
          "Partial reconstruction: only recorded cards are shown. Missing cards remain unknown."),
      seats.map((seat) => {
        const cards = coverage.hands[seat.position];
        const jokers = cards.filter((card) => card.suit === "big_joker" || card.suit === "small_joker")
          .sort((a, b) => a.suit.localeCompare(b.suit)).map((card) => card.suit === "big_joker" ? "BJ" : "SJ").join(" ") || "—";
        return h("article", { key: seat.position, className: "history-hand" },
          h("header", null, h("strong", null, seat.label), h("span", null, seat.name),
            h("small", null, `${cards.length}/${round.expectedHandSize ?? "?"}`)),
          h("dl", null, suitTitles.map(([suit, symbol, title]) => h("div", { key: suit, "data-red": ["hearts", "diamonds"].includes(suit) || undefined },
            h("dt", { title }, symbol), h("dd", null, notation === "bridge" ? formatHolding(cards, suit) :
              h(CardList, { cards: cards.filter((card) => card.suit === suit), notation })))),
          h("div", null, h("dt", { title: "Jokers · 王牌" }, "JK"), h("dd", null, notation === "bridge" ? jokers :
            h(CardList, { cards: cards.filter((card) => card.suit.includes("joker")), notation })))));
      }),
      round.revealedKitty.length > 0 && h("section", { className: "history-kitty" },
        h("h3", null, term("Final kitty", "底牌"), round.kittyMultiplier !== null && ` ×${round.kittyMultiplier}`),
        h(CardList, { cards: round.revealedKitty, notation })),
      h("p", { className: "history-note" }, "Repeated ranks are separate cards. These are the hands used for trick play, not the original deal before the kitty (底牌)."));
  }

  return function HistoryPanel({ room }) {
    const subscribe = React.useCallback((listener) => subscribeHistory(room, listener), [room]);
    const snapshot = React.useCallback(() => getHistorySnapshot(room), [room]);
    const { history, storageError } = React.useSyncExternalStore(subscribe, snapshot, snapshot);
    const [open, setOpen] = React.useState(false);
    const [selected, setSelected] = React.useState(null);
    const [tab, setTab] = React.useState("tricks");
    const [autoSummary, setAutoSummary] = React.useState(() => readHistoryPreference("auto_summary", true));
    const [notation, setNotation] = React.useState(readHistoryNotation);
    const [copyStatus, setCopyStatus] = React.useState("");
    const [textVisible, setTextVisible] = React.useState(false);
    const [preview, setPreview] = React.useState(null);
    const [replayLink, setReplayLink] = React.useState("");
    const [replayError, setReplayError] = React.useState("");
    const previewRef = React.useRef(null), previewNode = React.useRef(null);
    previewRef.current = preview;
    const trigger = React.useRef(null), close = React.useRef(null), summary = React.useRef(null), seenEnd = React.useRef(null);
    const latest = history.rounds.at(-1);
    const round = history.rounds.find((entry) => entry.id === selected) || latest;
    const coverage = round ? roundCoverage(round) : null;
    const summaryText = open ? formatGameSummary(history, { notation }) : "";

    React.useEffect(() => {
      if (!latest?.finished || seenEnd.current === latest.id) return;
      seenEnd.current = latest.id;
      if (autoSummary) { setOpen(true); setSelected(latest.id); setTab("hands"); }
    }, [latest?.id, latest?.finished, autoSummary]);
    React.useEffect(() => {
      if (!open) return;
      close.current?.focus({ preventScroll: true });
      const onKey = (event) => {
        if (event.key !== "Escape") return;
        if (previewRef.current) { const target = previewRef.current.target; target?.focus(); setPreview(null); }
        else { setOpen(false); trigger.current?.focus(); }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [open]);
    React.useEffect(() => {
      if (!preview) return;
      const outside = (event) => {
        if (!preview.target?.contains(event.target) && !previewNode.current?.contains(event.target)) setPreview(null);
      };
      window.addEventListener("pointerdown", outside);
      return () => window.removeEventListener("pointerdown", outside);
    }, [preview]);
    React.useLayoutEffect(() => {
      preview?.target?.scrollIntoView({ block: "start", inline: "nearest" });
    }, [preview]);
    React.useEffect(() => { setPreview(null); }, [selected, open, tab, notation]);
    React.useEffect(() => {
      setReplayLink(""); setReplayError("");
      if (!open || !round?.finished) return;
      let cancelled = false;
      createReplayLink(history).then((link) => {
        if (cancelled) return;
        const url = new URL(link), hash = new URLSearchParams(url.hash.slice(1));
        hash.set("round", String(history.rounds.indexOf(round))); url.hash = hash.toString();
        setReplayLink(url.href);
      }).catch((error) => !cancelled && setReplayError(error.message));
      return () => { cancelled = true; };
    }, [history, round?.id, round?.finished, open]);
    React.useEffect(() => { setCopyStatus(""); setTextVisible(false); }, [selected, open, notation]);
    React.useEffect(() => {
      if (textVisible && summary.current) { summary.current.focus(); summary.current.select(); }
    }, [textVisible]);

    const copy = async () => {
      try {
        await navigator.clipboard.writeText(formatGameSummary(history, { notation }));
        setCopyStatus("Entire recorded game copied, including completed-round hands (手牌).");
      } catch {
        setTextVisible(true);
        setCopyStatus("Clipboard unavailable. Select and copy the full summary below.");
      }
    };
    const onPreview = (trick, playerId, target) => setPreview((current) => {
      if (current?.trick === trick && current.playerId === playerId) return null;
      return { trick, playerId, target };
    });
    const position = preview && round ? tableAtPlay(round, preview.trick, preview.playerId) : null;

    return createPortal(h(React.Fragment, null,
      h("button", { ref: trigger, type: "button", className: "history-toggle", "data-testid": "history-toggle",
        "aria-expanded": open, "aria-controls": "game-history-panel", onClick: () => setOpen((value) => !value) },
        h("span", { "aria-hidden": true, className: "history-toggle-icon" }, "≡"),
        term(latest?.finished ? "Summary" : "History", latest?.finished ? "牌局总结" : "牌局记录")),
      open && h("aside", { id: "game-history-panel", className: "history-panel", "data-testid": "history-panel",
        "data-complete": round?.finished || undefined, "data-preview-open": !!preview || undefined, "aria-label": "Game history · 牌局记录" },
        h("header", { className: "history-heading" },
          h("div", null, h("p", { className: "history-eyebrow" }, round?.finished ? "ROUND SUMMARY · 本局总结" : "PUBLIC RECORD · 公开记录"),
            h("h2", null, term("Game history", "牌局记录"))),
          h("button", { ref: close, className: "history-close", type: "button", "aria-label": "Close history", onClick: () => {
            setOpen(false); trigger.current?.focus();
          } }, "×")),
        h("div", { className: "history-toolbar" },
          h("label", null, term("Round", "局"), h("select", { value: round?.id || "", "aria-label": "Select round · 选择局", onChange: (event) => {
            setSelected(event.target.value); setTab("tricks");
          } }, !history.rounds.length && h("option", { value: "" }, "Waiting for a round"),
          history.rounds.map((entry, index) => h("option", { key: entry.id, value: entry.id },
            `${index + 1}. Round ${entry.number} · ${entry.finished ? "Complete / 结束" : entry.interrupted ? "Redealt / 重新发牌" : "Live / 对局中"}`)))),
          h("button", { type: "button", className: "history-copy", "data-testid": "history-copy", disabled: !history.rounds.length, onClick: copy },
            "Copy entire game")),
        h("label", { className: "history-auto" }, h("input", { type: "checkbox", checked: autoSummary, onChange: (event) => {
          setAutoSummary(event.target.checked); writeHistoryPreference("auto_summary", event.target.checked);
        } }), "Open summary at round (局) end"),
        h("div", { className: "history-notation", role: "group", "aria-label": "History notation" },
          [["graphics", "Card pictures", "牌面"], ["readable", "Readable", "点数花色"], ["bridge", "Bridge", "桥牌记法"]].map(([value, label, chinese]) =>
            h("button", { key: value, type: "button", "data-testid": `history-notation-${value}`, "aria-pressed": notation === value,
              onClick: () => { setNotation(value); writeHistoryPreference("notation", value); } }, term(label, chinese)))),
        copyStatus && h("p", { className: "history-copy-status", role: "status" }, copyStatus),
        h("div", { className: "history-body" },
          storageError && h("p", { className: "history-warning", role: "status" }, storageError),
          round?.finished && h("section", { className: "history-replay-link", "aria-label": "Bookmarkable replay" },
            h("div", null, h("strong", null, term("Replay", "回放")),
              h("p", null, "All hands revealed. Space advances a move; autoplay is available.")),
            replayLink ? h(React.Fragment, null,
              h("a", { href: replayLink, target: "_blank", rel: "noopener", "data-testid": "history-replay-link" }, "Open replay ↗"),
              h("button", { type: "button", onClick: async () => {
                try { await navigator.clipboard.writeText(replayLink); setCopyStatus("Bookmarkable replay link copied, including the entire recording."); }
                catch { setCopyStatus("Copy the replay URL below, or open the replay and bookmark it."); }
              } }, "Copy replay link"),
              h("input", { type: "text", readOnly: true, value: replayLink, "aria-label": "Bookmarkable replay URL", onFocus: (event) => event.target.select() })) :
              h("p", { role: "status" }, replayError || "Preparing compressed replay link…")),
          !round ? h("p", { className: "history-empty" }, "Recording begins when the round starts. You can keep this panel closed while playing.") : h(React.Fragment, null,
            h("dl", { className: "history-metadata" },
              h("div", null, h("dt", null, term("Trump", "主牌")), h("dd", null,
                ["big_joker", "small_joker"].includes(round.trumpSuit) ? "NT · 无主" : suitTitles.find(([suit]) => suit === round.trumpSuit)?.[1] || "—", ` · ${round.trumpValue || "?"}`)),
              h("div", null, h("dt", null, term("Dealer", "庄家")), h("dd", null, seatName(round, round.dealerId))),
              h("div", { "data-testid": "history-declarer" }, h("dt", null, term("Declarer", "亮主者")), h("dd", null, seatName(round, declarerFor(round)))),
              round.finished && h("div", { "data-testid": "history-next-dealer" }, h("dt", null, term("Next dealer", "下局庄家")), h("dd", null,
                round.nextDealerId ? seatName(round, round.nextDealerId) : round.matchComplete ? "Match complete" : round.resultRecordedAt != null ? "Not assigned" : "Not recorded")),
              h("div", null, h("dt", null, term("Points", "得分")), h("dd", null, round.score ?? "—"))),
            round.dealerId && declarerFor(round) && round.dealerId !== declarerFor(round) && h("p", { className: "history-note" },
              "The trump declarer (亮主者) sets the suit. An already assigned dealer (庄家) keeps that role."),
            round.finished && h("p", { className: "history-result" },
              round.attackingTeamWon === null ? "Round complete · 本局结束" : round.attackingTeamWon ? "Attacking team wins · 闲家获胜" : "Defending team wins · 庄家方获胜"),
            round.finished && h("section", { className: "history-advancement", "data-testid": "history-advancement" },
              h("h3", null, term("Level advancement", "级数变化")),
              h("dl", null, advancementFor(round).map((entry) => h("div", { key: entry.seat.position },
                h("dt", null, `${entry.seat.label} · ${entry.seat.name}`), h("dd", null, formatAdvancement(entry))))),
              round.resultRecordedAt == null && h("p", { className: "history-note" }, "Final room levels and next dealer (下局庄家) were not recorded with this round's result. Unknown values are shown as ?.")),
            h("p", { className: coverage?.missingTricks.length || (round.finished && !coverage.complete) ? "history-warning" : "history-note" },
              coverage?.missingTricks.length ? `Missing tricks (轮): ${coverage.missingTricks.join(", ")}. Unknown plays will not be guessed.` :
                round.finished ? coverage.complete ? "All tricks (轮) recorded" : "Partial record. Some cards may remain unknown." :
                  "Live public plays only. Hands (手牌) are reconstructed after the round (局) ends."),
            (round.declarations.length > 0 || round.friends.length > 0) && h("details", { className: "history-events" },
              h("summary", null, "Declarations (亮主) / friend calls (叫朋友)"),
              h("ol", null, round.declarations.map((declaration) => h("li", { key: declaration.number },
                `#${declaration.number} ${seatName(round, declaration.playerId)} · `,
                declaration.cards.length ? h(CardList, { cards: declaration.cards, notation }) :
                  `${suitTitles.find(([suit]) => suit === declaration.suit)?.[1] || "NT"} ×${declaration.count ?? "?"}`)),
              round.friends.map((friend, index) => h("li", { key: `friend-${index}` },
                `Friend (朋友) #${friend.copy ?? "?"}: ${friend.value}${suitTitles.find(([suit]) => suit === friend.suit)?.[1] || "?"}`,
                friend.found ? ` → ${seatName(round, friend.playerId)}` : " · not found yet")))),
            h("div", { className: "history-tabs", role: "group", "aria-label": "History view" },
              h("button", { type: "button", "aria-pressed": tab === "tricks" || !round.finished, onClick: () => setTab("tricks") }, term("Tricks", "牌谱")),
              round.finished && h("button", { type: "button", "data-testid": "history-hands-tab", "aria-pressed": tab === "hands", onClick: () => setTab("hands") }, term("Hands", "手牌"))),
            tab === "hands" && round.finished ? h(Hands, { round, notation }) : h(TrickTable, { round, notation, preview, onPreview }),
            round.finished && tab === "tricks" && h("p", { className: "history-note" }, "Tap or click a play to see everyone's hand (手牌) immediately before that move. Tap again or outside to dismiss."),
            h("p", { className: "history-legend" }, `> Lead (首引) · * Winner (获胜) · ${notation === "bridge" ? "T = 10 · " : ""}BJ / SJ = 大王 / 小王. Seats stay fixed across tricks; extra players use P1…Pn.${notation === "graphics" ? " Copy uses readable text in card-picture view." : ""}`)),
          h("details", { className: "history-text", open: textVisible || undefined },
            h("summary", null, "Full text summary"),
            h("textarea", { ref: summary, readOnly: true, value: summaryText, "aria-label": "Entire game summary including completed hands", onFocus: (event) => event.target.select() })))),
      open && position && h("section", { ref: previewNode, className: "history-hand-preview", role: "dialog",
        "aria-label": `All hands before ${seatName(round, preview.playerId)} plays in trick ${preview.trick}`, "data-testid": "history-hand-preview" },
        h("header", null, h("div", null, h("strong", null, term("All hands", "全部手牌")),
          h("p", null, `Before ${seatName(round, preview.playerId)} plays · Trick (轮) ${preview.trick}. Highlighted player is about to act.`)),
          h("button", { type: "button", "aria-label": "Close hand preview", onClick: () => { preview.target?.focus(); setPreview(null); } }, "×")),
        h("div", { className: "history-position-hands" }, position.seats.map((seat) => h("article", {
          key: seat.position, "data-testid": "history-position-hand", "data-active": seat.playerIds.includes(preview.playerId) || undefined },
          h("header", null, h("strong", null, `${seat.label} · ${seat.name}`),
            h("small", null, `${position.hands[seat.position].length} ${position.complete ? "cards" : "known cards"}`)),
          h(CardList, { cards: position.hands[seat.position], notation })))),
        !position.complete && h("p", { className: "history-warning" }, "Partial record: unrecorded cards are unknown."))), document.body);
  };
}
