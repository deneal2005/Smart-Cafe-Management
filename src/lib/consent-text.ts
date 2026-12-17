/** Exact consent wording, stored with each consent record as evidence. */
export const CONSENT_TEXT = {
  transactional: (name: string) => `Send me booking and rewards updates from ${name} on WhatsApp.`,
  marketing: (name: string) => `Send me offers and news from ${name} on WhatsApp. I can reply STOP at any time.`,
};
