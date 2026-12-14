/** Which message's cards can still be used. A card stays live until a newer card replaces it: a question typed in
 *  between ("will it surely be approved?") or a text-only reply must not grey out the review card or the plan cards
 *  the customer still has to act on (demo rehearsal, 14 Dec). Quick replies are not cards and replace nothing. */
export function liveCardIndex(messages: { role: string; widgets: { kind: string }[] }[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "user" && messages[i].widgets.some((w) => w.kind !== "chips")) return i;
  }
  return -1;
}
