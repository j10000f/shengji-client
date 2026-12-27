import { R as React, G as DOM } from "./index-BNgIl2kF.js";
import { MirrorCardFace as Card } from "./Room-DND2P5kG.js";
import { decodeReplay } from "./replay-codec.js";
import { replayFrame } from "./replay-model.js";
import { advancementFor, declarerFor, formatAdvancement, formatCard, seatForPlayer } from "./history-model.js";

const h = (tag, props, ...children) => React.createElement(tag, props, ...children.flat());
const glyphs = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };

function Pictures({ cards }) {
  return h("span", { className: "replay-cards" }, cards.map((card, index) => h("span", {
    className: "replay-card", key: card.id || index, title: formatCard(card, "readable"),
    "aria-label": formatCard(card, "readable"),
  }, h(Card, { suit: card.suit, value: card.value, dataCardKind: "replay" }))));
}

function ReplayApp() {
  const [history, setHistory] = React.useState(null), [error, setError] = React.useState("");
  const [roundIndex, setRoundIndex] = React.useState(0), [step, setStep] = React.useState(0);
  const [playing, setPlaying] = React.useState(false), [speed, setSpeed] = React.useState(1200);
  const [status, setStatus] = React.useState("");
  React.useEffect(() => {
    let cancelled = false, generation = 0;
    const load = () => {
      const ticket = ++generation;
      setPlaying(false); setHistory(null); setError(""); setStatus("");
      const hash = new URLSearchParams(location.hash.slice(1)), query = new URLSearchParams(location.search);
      const data = hash.get("data") || query.get("data");
      if (!data) { setError("Open a bookmarkable replay link from a completed game's summary."); return; }
      decodeReplay(data).then((recording) => {
        if (cancelled || ticket !== generation) return;
        setHistory(recording);
        const requestedRound = Number(hash.get("round") || query.get("round"));
        const index = Number.isFinite(requestedRound) ? Math.max(0, Math.min(Math.floor(requestedRound), recording.rounds.length - 1)) : 0;
        setRoundIndex(index);
        const requestedStep = Number(hash.get("step") || query.get("step"));
        setStep(Number.isFinite(requestedStep) ? Math.max(0, Math.floor(requestedStep)) : 0);
      }).catch((reason) => !cancelled && ticket === generation && setError(reason.message));
    };
    load();
    window.addEventListener("hashchange", load);
    return () => { cancelled = true; window.removeEventListener("hashchange", load); };
  }, []);
  const round = history?.rounds[roundIndex];
  const frame = React.useMemo(() => round ? replayFrame(round, step) : null, [round, step]);
  const total = frame?.moves.length || 0;
  const advance = React.useCallback(() => setStep((value) => Math.min(value + 1, total)), [total]);
  React.useEffect(() => {
    const onKey = (event) => {
      if (event.code !== "Space" || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest("input,select,textarea,button,a,[contenteditable=true]")) return;
      event.preventDefault(); setPlaying(false); advance();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance]);
  React.useEffect(() => {
    if (!playing) return;
    if (step >= total) { setPlaying(false); return; }
    const timer = setTimeout(advance, speed);
    return () => clearTimeout(timer);
  }, [playing, step, total, speed, advance]);
  React.useEffect(() => {
    if (!history) return;
    const hash = new URLSearchParams(location.hash.slice(1));
    if (!hash.has("data")) {
      const query = new URLSearchParams(location.search);
      if (!query.has("data")) return;
      hash.set("data", query.get("data"));
      query.delete("data"); query.delete("round"); query.delete("step");
      hash.set("round", String(roundIndex)); hash.set("step", String(Math.min(step, total)));
      globalThis.history.replaceState(null, "", location.pathname + (query.size ? "?" + query.toString() : "") + "#" + hash.toString());
      return;
    }
    hash.set("round", String(roundIndex)); hash.set("step", String(Math.min(step, total)));
    globalThis.history.replaceState(null, "", location.pathname + location.search + "#" + hash.toString());
  }, [history, roundIndex, step, total]);

  if (error) return h("main", { className: "replay-error" }, h("h1", null, "Shengji replay · 牌局回放"),
    h("p", { role: "alert" }, error), h("a", { href: window.__SHENGJI_BASE_PATH__ + "new" }, "Return to the game"));
  if (!frame) return h("main", { className: "replay-error", role: "status" }, "Opening replay…");
  const currentMove = frame.moves[frame.step - 1], next = frame.moves[frame.step];
  const name = (id) => seatForPlayer(round, id)?.name || "Unknown player";
  const label = (id) => seatForPlayer(round, id)?.label || "?";
  return h("main", { className: "replay-app", "data-testid": "replay-app" },
    h("header", { className: "replay-header" },
      h("div", null, h("p", { className: "replay-eyebrow" }, "SHENGJI · 升级"), h("h1", null, "Replay · 牌局回放")),
      h("label", null, "Round (局)", h("select", { value: roundIndex, "aria-label": "Replay round", onChange: (event) => {
        setPlaying(false); setRoundIndex(Number(event.target.value)); setStep(0);
      } }, history.rounds.map((entry, index) => h("option", { key: entry.id, value: index }, `${index + 1}. Round ${entry.number}`)))),
      h("button", { type: "button", onClick: async () => {
        try { await navigator.clipboard.writeText(location.href); setStatus("Link copied. It can be bookmarked or shared."); }
        catch { setStatus("Bookmark this page or copy its URL from the address bar."); }
      } }, "Copy replay link")),
    status && h("p", { className: "replay-status", role: "status" }, status),
    !frame.complete && h("p", { className: "replay-partial", role: "status" }, "Partial recording. All known cards are shown; other cards remain unknown. Missing moves are not invented."),
    h("details", { className: "replay-round-result", "data-testid": "replay-round-result" },
      h("summary", null, `Dealer (庄家): ${label(round.dealerId)} · Declarer (亮主者): ${label(declarerFor(round))} · Next dealer (下局庄家): ${round.nextDealerId ? label(round.nextDealerId) : round.matchComplete ? "match complete" : round.resultRecordedAt != null ? "not assigned" : "not recorded"}`),
      h("p", null, "The trump declarer (亮主者) may differ from an already assigned dealer (庄家). These are the recorded round roles and final levels."),
      h("ul", null, advancementFor(round).map((entry) => h("li", { key: entry.seat.position }, `${entry.seat.label} · ${entry.seat.name}: ${formatAdvancement(entry)}`)))),
    h("section", { className: "replay-table", "data-players": frame.seats.length, "aria-label": "Table with all hands revealed" },
      frame.seats.map((seat, index) => h("article", { key: seat.position, className: "replay-hand", "data-seat": index,
        "data-active": next?.seat === seat.position || undefined, "data-testid": "replay-hand" },
        h("header", null, h("strong", null, seat.label), h("span", null, seat.name), h("small", null, `${frame.hands[seat.position].length}${frame.complete ? "" : "+?"}`)),
        round.dealerId && seat.playerIds.includes(round.dealerId) && h("p", { className: "replay-role" }, "Dealer · 庄家"),
        declarerFor(round) && seat.playerIds.includes(declarerFor(round)) && h("p", { className: "replay-role" }, "Trump declarer · 亮主者"),
        h(Pictures, { cards: frame.hands[seat.position] }),
        frame.hands[seat.position].length === 0 && h("p", { className: "replay-empty-hand" }, frame.complete ? "—" : "Other cards unknown"))),
      h("section", { className: "replay-center", "aria-label": "Current trick" },
        h("div", { className: "replay-score" },
          h("span", null, "Trump (主牌) ", h("strong", null, `${glyphs[round.trumpSuit] || "NT"} · ${round.trumpValue || "?"}`)),
          h("span", null, "Final points (得分) ", h("strong", null, round.score ?? "?"))),
        h("p", { className: "replay-trick-title" }, frame.trick ? `Trick (轮) ${frame.trick}` : "Starting playable hands (手牌) · after kitty (扣底后)"),
        h("div", { className: "replay-trick", "data-testid": "replay-current-trick" }, frame.table.map((move) => h("article", { key: move.playerId, "data-winner": frame.winnerId === move.playerId || undefined },
          h("p", null, `${move.lead ? "> " : ""}${label(move.playerId)} · ${name(move.playerId)}${frame.winnerId === move.playerId ? " *" : ""}`),
          h(Pictures, { cards: move.cards })))),
        h("p", { className: "replay-move-description", "aria-live": "polite" },
          currentMove ? `${label(currentMove.playerId)} played (出牌) ${currentMove.cards.map((card) => formatCard(card, "readable")).join(" ")}` : "All recorded hands are revealed. Space advances one move."),
        frame.winnerId && h("p", { className: "replay-winner" }, `${label(frame.winnerId)} wins the trick (轮).`))),
    h("footer", { className: "replay-controls" },
      h("div", { className: "replay-progress" }, h("label", { htmlFor: "replay-progress" }, `Move ${frame.step} / ${total}`),
        h("input", { id: "replay-progress", "aria-label": "Replay position", type: "range", min: 0, max: total, value: frame.step,
          onChange: (event) => { setPlaying(false); setStep(Number(event.target.value)); } })),
      h("div", { className: "replay-buttons" },
        h("button", { type: "button", disabled: frame.step === 0, onClick: () => { setPlaying(false); setStep(0); } }, "Start"),
        h("button", { type: "button", disabled: frame.step === 0, onClick: () => { setPlaying(false); setStep((value) => Math.max(0, value - 1)); } }, "Previous"),
        h("button", { type: "button", className: "replay-next", "data-testid": "replay-next", disabled: frame.step === total, onClick: () => { setPlaying(false); advance(); } }, "Next · Space"),
        h("button", { type: "button", "data-testid": "replay-autoplay", "aria-pressed": playing, onClick: () => {
          if (!playing && frame.step === total) setStep(0);
          setPlaying((value) => !value);
        } }, playing ? "Pause" : "Autoplay"),
        h("label", null, "Speed ", h("select", { "aria-label": "Autoplay speed", value: speed, onChange: (event) => setSpeed(Number(event.target.value)) },
          [[600, "Fast"], [1200, "Normal"], [2400, "Slow"]].map(([value, title]) => h("option", { key: value, value }, title))))),
      h("p", { className: "replay-shortcuts" }, "Space: next move · > lead (首引) · * winner (获胜). The URL bookmarks this position.")));
}

DOM.createRoot(document.getElementById("replay-root")).render(h(ReplayApp));
