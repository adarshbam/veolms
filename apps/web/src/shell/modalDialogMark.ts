/** On the root element while a modal dialog is in the page. */
export const MODAL_DIALOG_OPEN_ATTRIBUTE = "data-modal-dialog-open";

/** What the phone's bottom bar gives way to (mobile-navigation.css). */
const MODAL_DIALOG_SELECTOR =
  '[role="dialog"][aria-modal="true"], [data-modal-open], [data-lesson-video-modal]';
const WATCHED_ATTRIBUTES = [
  "role",
  "aria-modal",
  "data-modal-open",
  "data-lesson-video-modal",
];

type Change = Pick<MutationRecord, "type" | "addedNodes" | "removedNodes">;

const holdsModalDialog = (node: Node) =>
  node instanceof Element &&
  (node.matches(MODAL_DIALOG_SELECTOR) ||
    node.querySelector(MODAL_DIALOG_SELECTOR) !== null);

/**
 * Whether these changes to the page can have opened or closed a modal
 * dialog: one of the watched attributes changed, or what was added or taken
 * away is or holds such a dialog. Anything else (a comment, a lesson row)
 * leaves the answer as it was.
 */
export function canChangeModalDialogs(
  changes: readonly Change[],
  holds: (node: Node) => boolean = holdsModalDialog,
): boolean {
  for (const change of changes) {
    if (change.type === "attributes") return true;
    for (const node of change.addedNodes) if (holds(node)) return true;
    for (const node of change.removedNodes) if (holds(node)) return true;
  }
  return false;
}

/**
 * Keeps `data-modal-dialog-open` on the root while a modal dialog is in the
 * page, until the returned function is called.
 *
 * In place of `body:has([role=dialog][aria-modal=true]) ...`: that rule was
 * asked again at every element added anywhere in the page and had the whole
 * page looked through for what to restyle. This looks only at what was
 * added or taken away.
 */
export function watchModalDialogs(): () => void {
  if (
    typeof document === "undefined" ||
    typeof MutationObserver === "undefined"
  )
    return () => {};
  const root = document.documentElement;
  const update = () =>
    root.toggleAttribute(
      MODAL_DIALOG_OPEN_ATTRIBUTE,
      document.body.querySelector(MODAL_DIALOG_SELECTOR) !== null,
    );
  const observer = new MutationObserver((changes) => {
    if (canChangeModalDialogs(changes)) update();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: WATCHED_ATTRIBUTES,
  });
  update();
  return () => {
    observer.disconnect();
    root.removeAttribute(MODAL_DIALOG_OPEN_ATTRIBUTE);
  };
}
