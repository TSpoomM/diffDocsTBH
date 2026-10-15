export type BlTextNote = {
  id: string;
  page: number;
  text: string;
  /** Position relative to the visible PDF page, from 0 to 1. */
  x: number;
  y: number;
};
