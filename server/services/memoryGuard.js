/**
 * Safety guard to prevent storing sensitive credentials, financial identifiers,
 * government IDs, or private secrets in personal memory without explicit user control.
 */
const SENSITIVE_PATTERNS = [
  { label: 'API key or token', regex: /\b(sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}|ghp_[a-zA-Z0-9]{20,}|xox[baprs]-[a-zA-Z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/ },
  { label: 'password or secret', regex: /\b(password|passcode|passwd|pin\s*code|secret\s*key|private\s*key|seed\s*phrase|recovery\s*phrase)\b\s*[:=is]/i },
  { label: 'Social Security Number', regex: /\b\d{3}-\d{2}-\d{4}\b/ },
  { label: 'payment card number', regex: /\b(?:\d[ -]*?){13,19}\b/ },
  { label: 'bank account or routing number', regex: /\b(routing\s*number|iban|swift\s*code|cvv|cvc)\b\s*[:=is]?\s*[A-Z0-9]/i },
];

export function checkSensitiveMemory(text) {
  if (!text || typeof text !== 'string') return { sensitive: false, reason: null };
  for (const { label, regex } of SENSITIVE_PATTERNS) {
    if (regex.test(text)) {
      // Avoid false positives on simple years/phone numbers for card regex
      if (label === 'payment card number') {
        const digits = text.match(/\d/g) || [];
        if (digits.length < 13 || digits.length > 19) continue;
        // Require a contiguous run of 13-19 digits/spaces/dashes
        const match = text.match(/\b(?:\d[ -]*?){13,19}\b/);
        if (match && !luhnCheck(match[0].replace(/\D/g, ''))) continue;
      }
      return { sensitive: true, reason: label };
    }
  }
  return { sensitive: false, reason: null };
}

function luhnCheck(numStr) {
  if (numStr.length < 13 || numStr.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = numStr.length - 1; i >= 0; i--) {
    let digit = Number.parseInt(numStr[i], 10);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}
