import { createReadStream, type ReadStream } from "node:fs";

// Consume a chunk at a time. A checkpoint can contain millions of short lines
// and the parser may pause between them while it writes extracted records.
export class LineReader implements AsyncIterable<string> {
  private readonly input: ReadStream;

  constructor(path: string) {
    this.input = createReadStream(path, { encoding: "utf8" });
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<string> {
    let pending = "";
    for await (const chunk of this.input) {
      const lines = (pending + chunk).split(/\r\n|\n|\r(?=[^\n])/);
      pending = lines.pop()!;
      for (const line of lines) yield line;
    }
    if (pending) yield pending.replace(/\r$/, "");
  }

  close(): void {
    this.input.destroy();
  }
}
