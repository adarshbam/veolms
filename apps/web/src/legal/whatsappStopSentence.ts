/**
 * What the Privacy and Delete account pages say about the kept WhatsApp
 * stop, in one place: the built-in pages print it, and Platform → Legal
 * pages offers it to an academy whose own saved page lacks it. It follows
 * the sentence about the kept email "no" ("the same kind of code").
 */
export const WHATSAPP_STOP_KEPT_SENTENCE =
  "If you had stopped our WhatsApp offers, we keep the same kind of code made from your mobile number, with the time you stopped them, only so that we do not send you offers again.";

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Whether a page's Markdown shows the sentence, however it is wrapped. A
 * comment is not shown, and the address of a link is not part of the words.
 * shortcut: two patterns, not the rendered page, so comment marks shown as
 * code or a link written another way can give a hint too many or too few;
 * render the Markdown here if that ever misleads someone.
 */
export function hasWhatsAppStopSentence(markdown: string): boolean {
  const shown = markdown
    .replace(/<!--(?:(?!<!--)[^])*?-->/g, " ")
    .replace(/\]\([^()\s]*(?: "[^"\n]*")?\)/g, " ");
  return plain(shown).includes(plain(WHATSAPP_STOP_KEPT_SENTENCE));
}
