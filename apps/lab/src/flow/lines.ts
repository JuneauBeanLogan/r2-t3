/** Split bounded UTF-8 streams on record boundaries, including across network chunks. */
export async function* lines(body: ReadableStream<Uint8Array>, limit: number) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let rest = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        rest += decoder.decode();
        if (rest.trim()) yield rest;
        return;
      }
      limit -= value.byteLength;
      if (limit < 0) throw new Error("provider");
      const records = (rest + decoder.decode(value, { stream: true })).split("\n");
      rest = records.pop()!;
      for (const record of records) {
        if (record.trim()) yield record;
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
