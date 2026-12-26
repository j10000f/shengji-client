const MAX_BYTES = 10 * 1024 * 1024;

function toBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16384) binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function validateReplay(value) {
  if (value?.version !== 1 || typeof value.room !== "string" || !Array.isArray(value.rounds) || !value.rounds.length) {
    throw new Error("This link does not contain a supported game recording.");
  }
  for (const round of value.rounds) {
    if (typeof round.id !== "string" || !Array.isArray(round.tricks) || !Array.isArray(round.order) ||
        !round.players || typeof round.players !== "object" || Array.isArray(round.players) || round.order.length > 7 || round.order.length < 1 ||
        round.order.some((id) => typeof id !== "string") || typeof round.finished !== "boolean" ||
        !Number.isInteger(round.tricksCompleted) || round.tricksCompleted < 0 || round.tricksCompleted > 200 || round.tricks.length > 200) {
      throw new Error("The recording contains an invalid round.");
    }
    if (Object.entries(round.players).some(([id, player]) => typeof player?.name !== "string" || player.id !== id ||
        !(player.position === null || (Number.isInteger(player.position) && player.position >= 0 && player.position < 1000)))) throw new Error("Invalid player data.");
    for (const trick of round.tricks) {
      if (!Number.isInteger(trick.number) || trick.number < 1 || trick.number > 200 || !Array.isArray(trick.plays) || trick.plays.length > 7) throw new Error("Invalid trick data.");
      for (const play of trick.plays) {
        if (typeof play?.playerId !== "string" || !Array.isArray(play.cards) || play.cards.length > 100 ||
            play.cards.some((card) => !["spades", "hearts", "diamonds", "clubs", "small_joker", "big_joker"].includes(card?.suit) ||
              !["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "small_joker", "big_joker"].includes(card.value) ||
              !(card.id === null || typeof card.id === "string"))) {
          throw new Error("Invalid play data.");
        }
      }
    }
  }
  return value;
}

export async function encodeReplay(history) {
  validateReplay(history);
  if (typeof CompressionStream === "undefined") throw new Error("This browser cannot create compressed replay links. Try a current Chrome, Edge, Firefox, or Safari.");
  const blob = new Blob([JSON.stringify(history)]);
  if (blob.size > MAX_BYTES) throw new Error("This recording is too large for a replay link. Copy the game summary instead.");
  const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
  return "v1." + toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodeReplay(encoded) {
  if (typeof encoded !== "string" || !encoded.startsWith("v1.") || encoded.length > MAX_BYTES) throw new Error("Missing, oversized, or unsupported replay link.");
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open compressed replays. Try a current browser.");
  let binary;
  try { binary = atob(encoded.slice(3).replace(/-/g, "+").replace(/_/g, "/")); }
  catch { throw new Error("The replay link is damaged."); }
  try {
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("The replay is too large."); }
      chunks.push(value);
    }
    return validateReplay(JSON.parse(await new Blob(chunks).text()));
  } catch (error) {
    if (error.message === "The replay is too large.") throw error;
    throw new Error("The replay data is damaged or incomplete.");
  }
}

export async function createReplayLink(history, basePath = window.__SHENGJI_BASE_PATH__ || "/") {
  const url = new URL(basePath + "replay.html", window.location.origin);
  url.hash = new URLSearchParams({ data: await encodeReplay(history) }).toString();
  return url.href;
}
