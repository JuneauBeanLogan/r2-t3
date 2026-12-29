/** Use one simulator attempt per listed item. A result covers only its own recipient. */
export async function rehearse<T>(
  items: readonly T[], current: () => boolean, attempt: (item: T) => Promise<void>,
) {
  const sent: T[] = [];
  const missed: { item: T; reason: string }[] = [];
  for (const item of items) {
    if (!current()) {
      missed.push({ item, reason: "the simulator connection changed" });
      continue;
    }
    try {
      await attempt(item);
      sent.push(item);
    } catch (error) {
      missed.push({ item, reason: error instanceof Error ? error.message : "no confirmation" });
    }
  }
  return { sent, missed };
}
