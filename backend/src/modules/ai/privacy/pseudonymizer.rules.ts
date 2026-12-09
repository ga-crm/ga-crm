import { blankAddresses } from './address.rules.js';

/**
 * AI-19 to AI-21 (PDP-7): the provider never learns who a person is. People and policies become
 * tokens that stay the same for the whole conversation; numbers and addresses are blanked.
 * Pure, so the conversation stores its map and every turn rebuilds the same tokens.
 */

/** K client, L lead, N relative (not a client), A agent or colleague, P policy. */
export type PseudonymType = 'K' | 'L' | 'N' | 'A' | 'P';

export interface Pseudonym {
  type: PseudonymType;
  /** The record it stands for: an id, or the policy number for P. */
  ref: string;
  /** The real name (or policy number), shown in the browser only (AI-20). */
  name: string;
}

export type PseudonymMap = Record<string, Pseudonym>;

/** Letters and digits of any script, so a name never matches inside a longer word. */
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}])';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/** (+84 | 0) then 8-10 digits, with spaces, dots or dashes between them. */
const PHONE = new RegExp(
  `${EDGE_BEFORE}(?:\\+84|0)(?:[\\s.-]?\\d){8,10}${EDGE_AFTER}`,
  'gu',
);
/** Any other run of 9 or more digits (ID card, bank account, application number). */
const LONG_NUMBER = new RegExp(
  `${EDGE_BEFORE}\\d(?:[\\s.-]?\\d){8,}${EDGE_AFTER}`,
  'gu',
);

/** The forms of a name AI-19 replaces: the full name and its last two words. */
function nameForms(name: string): string[] {
  const words = name.normalize('NFC').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const forms = [words.join(' ')];
  if (words.length > 2) forms.push(words.slice(-2).join(' '));
  return forms;
}

export class Pseudonymizer {
  private readonly entries: PseudonymMap;

  constructor(map: PseudonymMap = {}) {
    this.entries = { ...map };
  }

  /** AI-19: the token of a record, the same one every time within the conversation. */
  tokenFor(type: PseudonymType, ref: string, name: string): string {
    const found = Object.entries(this.entries).find(
      ([, entry]) => entry.type === type && entry.ref === ref,
    );
    if (found) {
      // A renamed record keeps its token and shows the current name
      found[1].name = name;
      return `[${found[0]}]`;
    }
    const used = Object.keys(this.entries).filter((token) =>
      token.startsWith(type),
    ).length;
    const token = `${type}${used + 1}`;
    this.entries[token] = { type, ref, name };
    return `[${token}]`;
  }

  /**
   * AI-19: free text made safe to send: known names and policy numbers become their tokens
   * (longest first, on word edges, any case), then e-mails, phone numbers, other long numbers and
   * home addresses (`blankAddresses`) are blanked. AI-21: a name the CRM does not know cannot be recognised.
   */
  scrub(text: string): string {
    let out = text.normalize('NFC');
    const forms = Object.entries(this.entries)
      .flatMap(([token, entry]) =>
        nameForms(entry.name).map((form) => ({ token, form })),
      )
      .sort((a, b) => b.form.length - a.form.length);
    for (const { token, form } of forms)
      out = out.replace(
        new RegExp(`${EDGE_BEFORE}${escape(form)}${EDGE_AFTER}`, 'giu'),
        `[${token}]`,
      );
    return blankAddresses(
      out
        .replace(EMAIL, '[email]')
        .replace(PHONE, '[sđt]')
        .replace(LONG_NUMBER, '[số]'),
    );
  }

  /** What the conversation stores (AI-35). */
  get map(): PseudonymMap {
    return { ...this.entries };
  }

  /** AI-20: token -> real name, for the browser to show. */
  get names(): Record<string, string> {
    return Object.fromEntries(
      Object.entries(this.entries).map(([token, entry]) => [token, entry.name]),
    );
  }
}

/** Product names that mention health and are not about anyone's health (AI-19). */
export const PRODUCT_TERMS =
  /bảo hiểm sức khỏe|bảo hiểm sức khoẻ|thẻ sức khỏe|thẻ sức khoẻ|bệnh hiểm nghèo|quyền lợi sức khỏe|quyền lợi sức khoẻ/giu;

/** Words that make a sentence about someone's health (AI-19, PDP-2); shared with the memory rules (slice 7e). */
export const HEALTH =
  /bệnh|ốm|điều trị|nằm viện|nhập viện|xuất viện|phẫu thuật|mổ|thuốc|mang thai|có bầu|có thai|sảy thai|ung thư|khối u|tiểu đường|đái tháo đường|huyết áp|tim mạch|đột quỵ|hóa trị|xạ trị|chạy thận|xét nghiệm|chẩn đoán|tái khám|bác sĩ/iu;

export const HEALTH_HIDDEN = '[thông tin sức khỏe đã ẩn]';

/**
 * AI-19: CRM notes lose every sentence about someone's health before they reach a model;
 * product names such as "bảo hiểm sức khỏe" do not count.
 */
export function stripHealth(text: string): string {
  return text
    .normalize('NFC')
    .split(/(?<=[.!?…\n])/u)
    .map((sentence) =>
      HEALTH.test(sentence.replace(PRODUCT_TERMS, ''))
        ? sentence.replace(/^(\s*)[\s\S]*?(\s*)$/u, `$1${HEALTH_HIDDEN}$2`)
        : sentence,
    )
    .join('');
}
