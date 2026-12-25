/**
 * The sides of a tooth, in the letters dentists already write.
 *
 * Two names depend on the tooth: a front tooth has an edge where a back tooth
 * has a biting surface, and the inner side of an upper tooth faces the palate.
 */
export const surfacesFor = (fdi) => {
  const n = Number(fdi);
  const front = n % 10 <= 3;
  const upper = [1, 2, 5, 6].includes(Math.floor(n / 10));
  return [
    { id: 'M', letter: 'M', label: 'Mesial' },
    { id: 'O', letter: front ? 'I' : 'O', label: front ? 'Incisal' : 'Occlusal' },
    { id: 'D', letter: 'D', label: 'Distal' },
    { id: 'B', letter: 'B', label: front ? 'Labial' : 'Buccal' },
    { id: 'L', letter: upper ? 'P' : 'L', label: upper ? 'Palatal' : 'Lingual' },
  ];
};

/** "MOD", always in the same order however they were pressed. */
export const surfaceText = (fdi, chosen = []) =>
  surfacesFor(fdi)
    .filter((s) => chosen.includes(s.id))
    .map((s) => s.letter)
    .join('');
