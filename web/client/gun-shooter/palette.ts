/**
 * 群シューター's colours: a two-tone poster, printed in a handful of flat inks.
 *
 * The solids are told apart by colour alone, so the inks are chosen to stay apart from each other
 * on every ground the field takes, and the solids always sit on a plate of the same paper. Shade is
 * printed as dots over the ink rather than by darkening it: a face is the same colour whichever way
 * it looks, which is what makes two solids in the same pose look the same.
 */

export const PAPER = "#f6ecd8";
export const INK = "#1c1930";
export const RED = "#e5402b";
export const BLUE = "#2454c7";
export const YELLOW = "#f7b52b";
export const GREEN = "#17956f";
export const PINK = "#f49ab6";
export const WHITE = "#fffdf7";

/** What each course's faces are painted, by `Face.color`. */
export const FACE_INKS = {
  D4: [RED, BLUE],
  A4: [RED, YELLOW, GREEN, BLUE],
  // One to six, so that the pairs facing each other are white and pink, red and blue, yellow and green.
  S4: [WHITE, RED, YELLOW, GREEN, BLUE, PINK],
} as const;

/**
 * The mark printed on a face of each ink, dark on the light ones and light on the dark.
 *
 * White is the die's one, and a Japanese die's one is red.
 */
export function markInk(ink: string): string {
  if (ink === WHITE) return RED;
  return ink === YELLOW || ink === PINK ? INK : WHITE;
}

/** The field's ground and the ink its lines are drawn in, for each step of the chain's ×. */
export const GROUNDS: readonly { ground: string; line: string }[] = [
  { ground: "#e9dcc0", line: "#d3c29d" },
  { ground: "#f3c75d", line: "#e0ac34" },
  { ground: "#ee7157", line: "#d95138" },
  { ground: "#242046", line: "#3a3470" },
];
