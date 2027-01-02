// Run: node --test apps/web/src/learning/outOfSightMark.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { markOutOfSight, OUT_OF_SIGHT_ATTRIBUTE } from "./outOfSightMark.ts";

/** An element that only keeps its attributes. */
function fakeElement() {
  const attributes = new Set<string>();
  return {
    attributes,
    toggleAttribute(name: string, force?: boolean) {
      const on = force ?? !attributes.has(name);
      if (on) attributes.add(name);
      else attributes.delete(name);
      return on;
    },
    removeAttribute(name: string) {
      attributes.delete(name);
    },
  };
}

/** An observer the test reports to by hand. */
function fakeObserver() {
  const state = {
    report: (() => undefined) as (seen: boolean[]) => void,
    observed: [] as unknown[],
    disconnected: false,
  };
  class Observer {
    constructor(callback: IntersectionObserverCallback) {
      state.report = (seen) =>
        callback(
          seen.map(
            (isIntersecting) =>
              ({ isIntersecting }) as IntersectionObserverEntry,
          ),
          this as unknown as IntersectionObserver,
        );
    }
    observe(target: unknown) {
      state.observed.push(target);
    }
    disconnect() {
      state.disconnected = true;
    }
  }
  return {
    state,
    Observer: Observer as unknown as typeof IntersectionObserver,
  };
}

await test("the mark is there exactly while nothing of the element is seen", () => {
  const element = fakeElement();
  const { state, Observer } = fakeObserver();
  markOutOfSight(element, Observer);
  assert.deepEqual(state.observed, [element]);
  // Not marked before the observer has said anything: it starts as seen.
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), false);
  state.report([false]);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), true);
  state.report([true]);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), false);
});

await test("of several changes reported together, the last one counts", () => {
  const element = fakeElement();
  const { state, Observer } = fakeObserver();
  markOutOfSight(element, Observer);
  state.report([true, false]);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), true);
  state.report([false, true]);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), false);
  state.report([]);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), false);
});

await test("stopping ends the watching and takes the mark away", () => {
  const element = fakeElement();
  const { state, Observer } = fakeObserver();
  const stop = markOutOfSight(element, Observer);
  state.report([false]);
  stop();
  assert.equal(state.disconnected, true);
  assert.equal(element.attributes.has(OUT_OF_SIGHT_ATTRIBUTE), false);
});

await test("a browser without the observer leaves the element alone", () => {
  const element = fakeElement();
  const stop = markOutOfSight(element, undefined);
  assert.equal(element.attributes.size, 0);
  stop();
  assert.equal(element.attributes.size, 0);
});
