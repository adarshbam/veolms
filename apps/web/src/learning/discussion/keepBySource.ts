/** Whether two lists hold the very same items in the same order. */
export function sameItems(
  left: readonly unknown[],
  right: readonly unknown[],
): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) return false;
  }
  return true;
}

/**
 * `make`, remembering what it made from each source object. Asked again
 * with the same object and the same other arguments, it gives back the very
 * thing it made before instead of an equal new one.
 *
 * So that nothing kept is ever out of date:
 * - `make` may depend on its arguments only. Whatever can change what it
 *   gives is passed to it, the time of day included.
 * - a source is taken as unchanged only while it is the same object: the
 *   sources are cache entries, which are replaced, never written to.
 * - `markOf` is for what the user of the made thing looks up on its own,
 *   outside of it. It is asked again on every call, and the thing is made
 *   anew when the answer is not what it was.
 *
 * The sources are not held on to: what was made from one goes with it.
 */
export function keepBySource<
  Source extends object,
  Args extends readonly unknown[],
  Made,
>(
  make: (source: Source, ...args: Args) => Made,
  markOf?: (made: Made) => unknown,
): (source: Source, ...args: Args) => Made {
  const kept = new WeakMap<Source, { args: Args; made: Made; mark: unknown }>();
  return (source, ...args) => {
    const last = kept.get(source);
    if (
      last &&
      sameItems(last.args, args) &&
      (!markOf || Object.is(last.mark, markOf(last.made)))
    ) {
      return last.made;
    }
    const made = make(source, ...args);
    kept.set(source, { args, made, mark: markOf?.(made) });
    return made;
  };
}
