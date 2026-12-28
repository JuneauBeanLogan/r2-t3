import type { ServerResponse } from "node:http";
import type { LabState, StudioEvent } from "@r2-t3/shared";
import type { StudioBus } from "./bus.ts";
import { redactEvent, redactState, type PublicDisplay } from "./views.ts";

const BACKLOG_BYTES = 1024 * 1024;

function studioFrame(event: StudioEvent, stateJson: string): string {
  return `id: ${event.id}\nevent: studio\ndata: {"event":${JSON.stringify(redactEvent(event))},"state":${stateJson}}\n\n`;
}

function isListRow(event: StudioEvent) {
  return event.type === "agent.state" && event.source === "t3-adapter" && event.payload.snapshot;
}

// A slow client resumes from its last cursor and a fresh snapshot, instead of
// letting an unread connection queue snapshots indefinitely.
function send(client: ServerResponse, data: string): void {
  if (client.destroyed || client.writableEnded) return;
  if (client.writableLength > BACKLOG_BYTES) client.destroy();
  else client.write(data);
}

// A synchronous replay cannot drain the socket between frames. If the client
// would immediately hit the backlog limit, resume at the current snapshot.
function resumeFrame(data: string, events: StudioEvent[]): string {
  const snapshot = `event: snapshot\ndata: ${data}\n\n`;
  const frames = [snapshot];
  let bytes = Buffer.byteLength(snapshot);
  for (const event of events) {
    if (isListRow(event)) continue;
    const frame = studioFrame(event, data);
    bytes += Buffer.byteLength(frame);
    if (bytes > BACKLOG_BYTES) return `id: ${events.at(-1)!.id}\n${snapshot}`;
    frames.push(frame);
  }
  return frames.join("");
}

export function createStreams(bus: StudioBus, display?: PublicDisplay) {
  const subscribers = new Set<ServerResponse>();
  const observers = new Set<ServerResponse>();
  let pending: NodeJS.Timeout | undefined;
  let lastRow: string | undefined;
  const encoded = new WeakMap<LabState, string>();

  function encode(state: LabState) {
    let data = encoded.get(state);
    if (!data) {
      data = JSON.stringify(redactState(state, display));
      encoded.set(state, data);
    }
    return data;
  }

  function broadcast(frame: string) {
    for (const client of subscribers) send(client, frame);
    for (const client of observers) send(client, frame);
  }

  function flush(state = bus.snapshot(), all = false) {
    clearTimeout(pending);
    pending = undefined;
    const cursor = lastRow ? `id: ${lastRow}\n` : "";
    lastRow = undefined;
    const frame = `${cursor}event: snapshot\ndata: ${encode(state)}\n\n`;
    if (all || cursor) broadcast(frame);
    else for (const client of observers) send(client, frame);
  }

  const unsubscribe = bus.subscribeEvent((event, getSnapshot) => {
    if (!subscribers.size && !observers.size) return;
    if (isListRow(event)) {
      // Hundreds of rows from one list are a single snapshot, not hundreds
      // of distinct milestones. Keep the cursor of the last row in the batch.
      lastRow = event.id;
    } else if (subscribers.size) {
      if (lastRow) flush(getSnapshot());
      const frame = studioFrame(event, encode(getSnapshot()));
      for (const client of subscribers) send(client, frame);
    }
    if ((observers.size || lastRow) && !pending) pending = setTimeout(flush, 50);
  });
  const unsubscribeMode = bus.subscribeMode((state) => flush(state, true));
  const heartbeat = setInterval(() => broadcast("event: heartbeat\ndata: {}\n\n"), 15_000);
  heartbeat.unref();

  return {
    open(res: ServerResponse, cursor: string | null, snapshotsOnly: boolean) {
      const clients = snapshotsOnly ? observers : subscribers;
      res.on("close", () => clients.delete(res));
      const data = encode(bus.snapshot());
      send(res, resumeFrame(data, snapshotsOnly ? [] : bus.eventsAfter(cursor)));
      if (!res.destroyed) clients.add(res);
    },
    dispose() {
      clearInterval(heartbeat);
      clearTimeout(pending);
      unsubscribe();
      unsubscribeMode();
      for (const client of subscribers) client.end();
      for (const client of observers) client.end();
    },
  };
}
