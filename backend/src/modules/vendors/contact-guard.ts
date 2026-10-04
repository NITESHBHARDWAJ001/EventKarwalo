/**
 * Everything between a customer and a vendor goes through Event Karwalo (chat, quotes, payment).
 * This finds phone numbers, emails, links and "message me elsewhere" hints in free text so profiles
 * (and, later, chat messages) cannot be used to take a deal off the platform. It is a deterrent, not a
 * proof: it errs towards catching obvious attempts without flagging prices or dates.
 */

export type ContactKind = 'email' | 'link' | 'handle' | 'app' | 'phone' | 'payment';

const PATTERNS: [kind: ContactKind, re: RegExp][] = [
  ['email', /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,})+/i],
  // UPI ids look like name@bank (no dot), so they need their own check.
  ['payment', /\b[a-z0-9._-]{3,}@[a-z]{2,}\b|\b(?:upi|gpay|google\s*pay|phone\s*pe|phonepe|paytm|bhim|bank transfer|account number|ifsc)\b/i],
  ['link', /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|co|net|org|io|me|app|link|xyz)\b/i],
  ['handle', /(?:^|\s)@[a-z0-9_.]{3,}/i],
  ['app', /\b(?:whats\s*app|whatsap|telegram|insta(?:gram)?\s*(?:id|handle|dm)|call me|dm me|text me)\b/i],
];

/** Spelled-out digits ("nine eight seven...") are turned into numbers before the phone check. */
const WORDS: Record<string, string> = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', oh: '0' };

function digitsOf(text: string): string {
  const spelled = text.toLowerCase().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|oh)\b/g, (w) => WORDS[w]!);
  // Join digits separated only by spaces, dots, dashes or brackets: "98765 43210", "+91-98765-43210".
  return spelled.replace(/(?<=\d)[\s.\-()]+(?=\d)/g, '');
}

/** A run of 9+ digits (an Indian mobile has 10). Prices such as 150000 stay below that. */
const PHONE = /(?:\+?91)?[6-9]\d{9}|\d{9,}/;

export function findContactDetails(text: string | null | undefined): ContactKind | null {
  if (!text) return null;
  for (const [kind, re] of PATTERNS) if (re.test(text)) return kind;
  if (PHONE.test(digitsOf(text))) return 'phone';
  return null;
}

export const CONTACT_MESSAGE = 'Please remove phone numbers, emails, links, social handles and payment details. Customers reach you through Event Karwalo.';
