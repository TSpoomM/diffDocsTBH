/** A word someone added to the spelling check, shared by everyone who compares. */
export type SpellingWord = {
  id: number;
  word: string;
  createdBy: string;
  createdAt: string | null;
};
