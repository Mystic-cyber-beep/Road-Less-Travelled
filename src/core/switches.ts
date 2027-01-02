/**
 * Switches that take a while to do what they say. Each press is done after the one before it, none is lost, and
 * `wished` is where a switch was last put, for as long as that is still being done.
 */
export function slowSwitches<K extends string>(act: (which: K, on: boolean) => Promise<void>, changed: () => void) {
  const last = new Map<K, { on: boolean }>();
  let line: Promise<void> = Promise.resolve();
  return {
    wished: (which: K): boolean | undefined => last.get(which)?.on,
    press(which: K, on: boolean): Promise<void> {
      const mine = { on };
      last.set(which, mine);
      changed();
      line = line.then(async () => {
        try { if (last.get(which) === mine) await act(which, on); } // pressed again since: only the last one counts
        finally { if (last.get(which) === mine) { last.delete(which); changed(); } }
      }).catch(() => {});
      return line;
    },
  };
}
