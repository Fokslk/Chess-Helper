import { Chess } from 'chess.js';

type Name = [eco: string, name: string];
export type Opening = { n?: Name; m: [uci: string, ...Name][] };
type Book = Record<string, Opening>;
let book: Promise<Book> | undefined;

export async function openingAt(fen: string): Promise<Opening | undefined> {
  book ??= fetch(chrome.runtime.getURL('openings.json'))
    .then((r) => {
      if (!r.ok) throw new Error('Opening database unavailable.');
      return r.json() as Promise<Book>;
    })
    .catch((error) => {
      book = undefined;
      throw error;
    });
  const key = new Chess(fen).fen().split(' ').slice(0, 4).join(' ');
  return (await book)[key];
}
