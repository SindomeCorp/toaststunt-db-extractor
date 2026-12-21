import type { DbCursor } from "../reader/DbCursor.js";

// ToastStunt's recycled-object printf format pads nonnegative IDs with a space.
// Older checkpoints can omit that space. Live object headers stay unchanged.
export const recycledHeader = /^# ?(-?\d+) recycled$/;

export async function skipToObjectTable(cursor: DbCursor): Promise<number> {
  while (true) {
    const candidate = await cursor.nextLine("objects");
    if (!/^\d+$/.test(candidate)) continue;
    const next = await cursor.peekLine("objects");
    if (next === "#0" || recycledHeader.exec(next)?.[1] === "0") {
      return Number.parseInt(candidate, 10);
    }
  }
}
