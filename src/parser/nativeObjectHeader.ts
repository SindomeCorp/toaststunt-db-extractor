import { ExtractorError } from "../errors/ExtractorError.js";
import type { DbCursor } from "../reader/DbCursor.js";

// ToastStunt's recycled-object printf format pads nonnegative IDs with a space.
// Older checkpoints can omit that space. Live object headers stay unchanged.
export const recycledHeader = /^# ?(-?\d+) recycled$/;

async function skipToObjectTable(cursor: DbCursor): Promise<number> {
  while (true) {
    const candidate = await cursor.nextLine("objects");
    if (!/^\d+$/.test(candidate)) continue;
    const next = await cursor.peekLine("objects");
    if (next === "#0" || recycledHeader.exec(next)?.[1] === "0") {
      return Number.parseInt(candidate, 10);
    }
  }
}

// ToastStunt writes permanent objects first, then any number of anonymous
// object batches. Only a zero count ends the table and precedes the programs.
export async function readNativeObjects(cursor: DbCursor, readObject: () => Promise<void>): Promise<number> {
  let count = await skipToObjectTable(cursor);
  let total = 0;
  while (count !== 0) {
    if (count < 0 || !Number.isSafeInteger(total + count)) {
      throw new ExtractorError(`Invalid object batch count at line ${cursor.lineNumber}`, {
        section: "objects", line: cursor.lineNumber
      });
    }
    for (let i = 0; i < count; i += 1) await readObject();
    total += count;
    count = await cursor.readInt("objects");
  }
  return total;
}
