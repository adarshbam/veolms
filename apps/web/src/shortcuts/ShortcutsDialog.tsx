import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalOverlay } from "../components/layers/ModalOverlay";
import { sidebarNumberKeysNeedAlt } from "../keyboardShortcuts";
import { useShortcutPlatform } from "../useShortcutPlatform";
import {
  shortcutColumns,
  type ShortcutGroup,
  type ShortcutPlace,
} from "./shortcutGroups";

const LINE = "border-[color-mix(in_srgb,var(--text)_22%,transparent)]";

function Keys({ keys, mac }: { keys: string; mac: boolean }) {
  const label = (key: string) =>
    key === "Mod" ? (mac ? "⌘" : "Ctrl") : key === "Alt" && mac ? "⌥" : key;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keys.split("|").map((press, index) => (
        <Fragment key={press}>
          {index > 0 ? (
            <span className="px-0.5 text-[0.78rem] text-(--muted)">or</span>
          ) : null}
          {press.split("+").map((key) =>
            key === "Hold" ? (
              <span key={key} className="text-[0.8rem] text-(--muted)">
                Hold
              </span>
            ) : (
              <kbd
                key={key}
                className={`inline-flex h-6 min-w-[18px] items-center justify-center rounded-md border border-solid ${LINE} bg-[color-mix(in_srgb,var(--text)_4%,transparent)] px-1.5 font-sans text-[0.75rem] whitespace-nowrap text-(--text)`}
              >
                {label(key)}
              </kbd>
            ),
          )}
        </Fragment>
      ))}
    </span>
  );
}

function Group({
  group,
  here,
  mac,
}: {
  group: ShortcutGroup;
  here: boolean;
  mac: boolean;
}) {
  return (
    <section className="mb-6">
      <h3 className="m-0 mb-2 text-[0.9375rem] font-semibold text-(--text)">
        {group.title}
        {here ? (
          <span className="ml-2 text-[0.8125rem] font-normal text-(--muted)">
            You are here
          </span>
        ) : null}
      </h3>
      <ul className="m-0 grid list-none gap-[7px] p-0">
        {group.items.map(([what, keys]) => (
          <li
            key={what}
            className="flex items-center justify-between gap-4 text-[0.88rem] text-(--text-secondary)"
          >
            <span>{what}</span>
            <Keys keys={keys} mac={mac} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** All keyboard shortcuts of the app, those of the page you are on first. */
export function ShortcutsDialog({
  place,
  onClose,
}: {
  place: ShortcutPlace | null;
  onClose: () => void;
}) {
  const mac = useShortcutPlatform() === "mac";
  // As it was when the list opened: a lesson or a quiz behind it decides.
  const [columns] = useState(() =>
    shortcutColumns(place, sidebarNumberKeysNeedAlt()),
  );
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);

  return createPortal(
    <ModalOverlay className="z-[1200] bg-black/50" onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="flex max-h-[calc(100dvh-120px)] w-full max-w-[900px] flex-col rounded-2xl bg-(--surface) p-6 text-(--text) shadow-[0_24px_60px_rgb(0_0_0/0.45)]"
      >
        <h2 className="m-0 mb-4 shrink-0 text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <div className="grid min-h-0 items-start gap-x-10 overflow-y-auto overscroll-contain pr-3 [scrollbar-gutter:stable] [scrollbar-width:thin] md:grid-cols-2">
          {columns.map((groups) => (
            <div key={groups[0]!.id}>
              {groups.map((group) => (
                <Group
                  key={group.id}
                  group={group}
                  here={group.id === place}
                  mac={mac}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4 flex shrink-0 justify-end">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className={`h-10 cursor-pointer rounded-full border border-solid ${LINE} bg-transparent px-5 font-semibold text-(--accent-ink,var(--accent)) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)`}
          >
            Close
          </button>
        </div>
      </div>
    </ModalOverlay>,
    document.body,
  );
}
