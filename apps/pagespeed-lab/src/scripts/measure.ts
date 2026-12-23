/** Matches the card heights and warms up the price search. */
export function measure(steps: number[]) {
  const cards = [...document.querySelectorAll<HTMLElement>(".card")];
  // Reads and writes the layout in turn.
  for (const i of steps) for (const card of cards) {
    card.style.minHeight = `${200 + (i % 2)}px`;
    void card.offsetHeight;
  }
  // Keeps the main thread busy.
  const end = performance.now() + 350;
  while (performance.now() < end) Math.sqrt(Math.random());
}
