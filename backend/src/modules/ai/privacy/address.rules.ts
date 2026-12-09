/**
 * AI-19, PDP-7 (CLAUDE.md rule 5: AI never receives real identities): a home address typed into
 * free text (a note, a question) is blanked before the text reaches a model, as phone numbers
 * are. Pure regular expressions over Vietnamese address writing, so it errs on the side of hiding:
 *
 * - what points at one home is hidden: a house number with its street, a street, alley or lane
 *   ("đường", "ngõ", "hẻm", "kiệt"...), a ward or village ("phường", "xã", "thôn", "ấp", "tổ"...),
 *   a building or flat ("chung cư", "căn hộ", "block"...), and the district and province written
 *   after any of these in the same address;
 * - a district or province on its own ("khách ở quận 7", "sống ở Hà Nội") stays: it names no home
 *   and an agent needs it to plan a visit.
 */

const ADDRESS = '[địa chỉ]';

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const anyCase = (letter: string) =>
  /\p{L}/u.test(letter)
    ? `[${letter.toUpperCase()}${letter.toLowerCase()}]`
    : escapeRegex(letter);

/**
 * A keyword with a capital or not at the start of each word ("Phường", "phường"); an abbreviation
 * of up to three letters in any case ("TP.", "Tp.", "KP").
 */
const keyword = (text: string) =>
  text
    .split(' ')
    .map((part) =>
      part.replace('.', '').length <= 3
        ? [...part].map(anyCase).join('')
        : `${anyCase(part[0])}${escapeRegex(part.slice(1))}`,
    )
    .join('\\s+');

const anyOf = (words: string[]) =>
  `(?:${[...words]
    .sort((a, b) => b.length - a.length)
    .map(keyword)
    .join('|')})`;

/** After a keyword: a space, or nothing when it ends with a dot ("P.Bến Thành", "TP.HCM"). */
const after = (words: string[]) => {
  const spaced = words.filter((word) => !word.endsWith('.'));
  const dotted = words.filter((word) => word.endsWith('.'));
  return `(?:${[spaced.length ? `${anyOf(spaced)}\\s+` : '', dotted.length ? `${anyOf(dotted)}\\s*` : ''].filter(Boolean).join('|')})`;
};

/** A capitalised word ("Lê", "Bến", "HCM"); NFC keeps Vietnamese letters whole. */
const CAP = '\\p{Lu}[\\p{L}\\p{M}]*';
/** A proper name of up to six words, which may hold numbers ("Lê Văn Lương 2"). */
const NAME = `${CAP}(?:\\s+(?:${CAP}|\\d+))*`;
/** A house or unit number: 12, 12A, 45/3, 105-107, A1203. */
const NUM = '[A-Z]?\\d{1,5}[A-Za-z]?(?:[/-]\\d{1,5}[A-Za-z]?)*';

/** Streets and lanes, followed by a name or a number. */
const STREETS = ['đường', 'phố', 'ngõ', 'ngách', 'hẻm', 'kiệt', 'quốc lộ', 'tỉnh lộ', 'đại lộ'];
/** Wards, villages and buildings, followed by a name or a number. */
const NAMED_UNITS = ['phường', 'xã', 'thị trấn', 'thôn', 'xóm', 'ấp', 'khu phố', 'tổ dân phố', 'khu dân cư', 'khu đô thị', 'chung cư', 'tòa nhà', 'toà nhà', 'p.'];
/** Units that are ordinary words too ("tổ chức", "căn bản"): only with a number. */
const NUMBERED_UNITS = ['căn hộ', 'căn', 'tòa', 'toà', 'block', 'tổ', 'lô', 'kp', 'kp.'];
/** Districts and provinces: kept on their own, hidden as part of an address. */
const AREAS = ['quận', 'huyện', 'thị xã', 'thành phố', 'tỉnh', 'tp.', 'tp', 'q.', 'h.'];

// "thành phố" is an area, not a street called "phố ..."
const STREET = `(?<![Tt]hành\\s)${after(STREETS)}(?:${NUM}|${NAME})`;
const UNIT = `(?:${after(NAMED_UNITS)}(?:${NUM}|${NAME})|${after(NUMBERED_UNITS)}${NUM})`;
const AREA = `${after(AREAS)}(?:${NUM}|${NAME})`;
/** "số 12 Lê Lợi", "12 Lê Lợi", "12 đường Lê Lợi". */
const HOUSE = `(?:${keyword('số')}\\s+)?${NUM}\\s+(?:${STREET}|${NAME})`;

/** Parts that point at one home. */
const PINPOINT = new RegExp(`^(?:${STREET}|${UNIT})$`, 'u');
const SEGMENT = `(?:${STREET}|${UNIT}|${HOUSE}|${AREA})`;
/** One address: parts one after another, or a bare name (a ward, a province) after a comma. */
const RUN = new RegExp(
  `(?<![\\p{L}\\p{N}])${SEGMENT}(?:(?:\\s*,\\s*|\\s+-\\s+)(?:${SEGMENT}|${NAME})|\\s+${SEGMENT})*(?![\\p{L}\\p{N}])`,
  'gu',
);
const SPLIT = new RegExp(`\\s*,\\s*|\\s+-\\s+|\\s+(?=${SEGMENT})`, 'u');
/** Words that say an address follows: then a house number and a street name are enough. */
const CUE = new RegExp(
  `(?:${anyOf(['địa chỉ', 'đ/c', 'nhà ở', 'nhà tại', 'trú tại', 'thường trú', 'tạm trú', 'sống tại', 'sống ở', 'ở số', 'ở tại'])})\\s*:?\\s*$`,
  'u',
);
const HOUSE_ONLY = new RegExp(`^${HOUSE}$`, 'u');
const NUMBERED_HOUSE = new RegExp(`^${keyword('số')}\\s+${NUM}\\s+${NAME}$`, 'u');

/** Whether a run of address-like words is an address worth hiding. */
function pointsAtAHome(run: string, before: string): boolean {
  const parts = run.split(SPLIT).filter(Boolean);
  if (parts.some((part) => PINPOINT.test(part))) return true;
  const house = parts.some((part) => HOUSE_ONLY.test(part));
  // "12 Lê Lợi, Quận 1", "số 12 Lê Lợi", "nhà ở 12 Lê Lợi"; never a date such as "05/12 Thứ Sáu"
  return house && (parts.length > 1 || NUMBERED_HOUSE.test(parts[0]) || CUE.test(before));
}

/** AI-19: every address in the text becomes "[địa chỉ]"; districts and provinces alone stay. */
export function blankAddresses(text: string): string {
  return text.replace(RUN, (run: string, offset: number, whole: string) =>
    pointsAtAHome(run, whole.slice(Math.max(0, offset - 20), offset)) ? ADDRESS : run,
  );
}
