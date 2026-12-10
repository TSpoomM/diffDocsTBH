import { UserFacingError } from "@/core/errors/userFacingError";

/**
 * Words a BL commonly carries that an SI may not (the SI's marks can be a picture, free days are
 * agreed outside it). A BL word one keystroke away from one of these, and found nowhere in the SI,
 * is most likely a typo: TRAINGLE for TRIANGLE, DEMURAGE for DEMURRAGE (YY.156 revised draft 1).
 */
const SHIPPING_WORDS = `
ABOARD ADDRESS AGENCY AGENT AGENTS AGREEMENT ALSO ARRANGED ARRIVAL ATTACHED ATTACHMENT BALANCE BALES BILL BILLS BOARD BOOKING
BOXES BRANCH BUILDING BUNDLES CARGO CARRIER CARTONS CASES CHARGES CLAUSE CLEAN COLLECT COMBINED COMMERCIAL COMMODITY COMPANY
COMPLETE COMPLEX CONSIGNEE CONSIGNOR CONTAINER CONTAINERS CONTRACTED COUNTRY CRATES CUSTOMS DAMAGE DATE DAYS DECLARED DELIVERY
DEMURRAGE DESCRIPTION DESTINATION DETENTION DISCHARGE DOCUMENT DOCUMENTS DRUMS EMAIL ENTIRELY EXCHANGE EXPORT EXPORTER FINAL
FLOOR FORWARDING FREE FREIGHT FUNCTIONAL GOODS GROSS HARMONIZED HIGHRISE IMPORT IMPORTER INDUSTRIAL INLAND INSTRUCTIONS INVOICE
ISSUE ISSUED KILOGRAMS LADEN LADING LIMITED LOADING LOCATION LOGISTICS MARKS MARINE MEASUREMENT MERCHANT MERCHANTS METRIC
NATURAL NEGOTIABLE NETT NOTATION NOTIFY NUMBER NUMBERS OCEAN ONWARD ORIGIN ORIGINAL ORIGINALS PACKAGES PACKING PALLET PALLETS
PARTICULARS PARTY PERMIT PIECES PLACE PLASTIC PORT PREPAID PRODUCT PRODUCTION PRODUCTS PROOFREAD QUANTITY RECEIPT REFERENCE
REFERENCES RESIDENTIAL REVENUE ROLLS RUBBER SEALS SERVICE SHIPMENT SHIPPED SHIPPER SHIPPING SHRINKWRAPPED SIGNED STANDARD
STREET TERMS TIRE TIRES TOTAL TOWER TRADING TRANSHIPMENT TRANSSHIPMENT TRIANGLE UNITS VESSEL VOYAGE WARD WEIGHT WOODEN
DISTRICT PROVINCE VILLAGE
`.trim().split(/\s+/);

/**
 * Ports, cities and countries on this business's BLs. The SI can spell them wrong too (SHENGHAI for
 * SHANGHAI, ONE YY.221), so a word one edit from one of these is reported even when the SI has it.
 */
const PLACE_WORDS = `
SHANGHAI QINGDAO NINGBO TIANJIN XIAMEN SHENZHEN GUANGZHOU DALIAN SHANDONG ZHEJIANG JIANGSU HAISHU PUDONG LINGANG
PENANG MALAYSIA KLANG SONGKHLA HATYAI THAILAND BANGKOK VIETNAM CHENNAI PRADESH SINGAPORE INDONESIA KOREA JAPAN
`.trim().split(/\s+/);

/**
 * Ordinary English words one keystroke from a shipping word, printed in carriers' terms (MAERSK: "at all
 * times" next to TIRES, "eight" next to WEIGHT): correct as they are, never suggested.
 */
const ENGLISH_WORDS = ["TIMES", "EIGHT", "LIMITS", "PARTS", "PORTS", "BOARDS", "WARDS", "TOTALS"];

/** `inReference`: the SI has the same spelling, so the SI may be what is wrong. */
export type SpellingSuspect = { word: string; suggestion: string; inReference?: boolean };

export class BlSpelling {
  /** The words the system knows without anyone adding them, A to Z. */
  static builtIn(): string[] {
    return [...SHIPPING_WORDS, ...PLACE_WORDS].sort();
  }

  /** A word someone adds: English letters only, 5 to 40 of them (shorter words are not checked), upper case. */
  static parseWord(value: unknown): string {
    const word = typeof value === "string" ? value.trim().toUpperCase() : "";
    if (!/^[A-Z]{5,40}$/.test(word)) throw new UserFacingError("ใส่คำภาษาอังกฤษคำเดียว ตัวอักษรอย่างน้อย 5 ตัว ไม่มีตัวเลข เว้นวรรค หรือเครื่องหมาย");
    return word;
  }

  /** The letters-only words of a text, upper case ("H2 (IN TRAINGLE)" -> IN, TRAINGLE). */
  static words(text: string): string[] {
    return text.toUpperCase().match(/[A-Z]+/g) ?? [];
  }

  /** One insertion, deletion, substitution or swap of neighbours apart (optimal string alignment ≤ 1). */
  static oneEditApart(a: string, b: string): boolean {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length;
    let endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
    const restA = a.slice(start, endA);
    const restB = b.slice(start, endB);
    if (restA.length + restB.length <= 1) return true;
    if (restA.length === 1 && restB.length === 1) return true;
    return restA.length === 2 && restB.length === 2 && restA[0] === restB[1] && restA[1] === restB[0];
  }

  /** "PALLET" / "PALLETS", "SHRINKWRAPPED" / "SHRINKWRAPPEDS": the same word with an ending, not a typo. */
  private static sameStem(a: string, b: string): boolean {
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (long.startsWith(short) && /^(S|D|R)$/.test(long.slice(short.length))) return true;
    // Two endings of one word: CHARGED / CHARGES ("will be charged" on the OOCL form), LOADED / LOADER.
    const stem = (word: string) => word.replace(/(S|D|R)$/, "");
    return a.length === b.length && stem(a) === stem(b) && stem(a) !== a && stem(b) !== b;
  }

  /**
   * The SI's misspellings the BL put right: each pair of words that differ, the SI's one keystroke from a
   * known word (5 letters or more) and the BL's being that word (SI "(SHENGHAI)", BL "(SHANGHAI)", ONE YY.221).
   * Null when the texts differ in anything else.
   */
  static corrected(siText: string, blText: string, added: string[] = []): { si: string; bl: string }[] | null {
    const known = new Set([...SHIPPING_WORDS, ...PLACE_WORDS, ...ENGLISH_WORDS, ...added.map(word => word.toUpperCase())]);
    const si = siText.replace(/[A-Z]+/gi, " ").trim();
    const bl = blText.replace(/[A-Z]+/gi, " ").trim();
    const siWords = BlSpelling.words(siText);
    const blWords = BlSpelling.words(blText);
    if (si !== bl || siWords.length !== blWords.length) return null;
    const pairs = siWords.map((word, index) => ({ si: word, bl: blWords[index] })).filter(pair => pair.si !== pair.bl);
    const fixes = pairs.every(pair => pair.bl.length >= 5 && known.has(pair.bl) && !known.has(pair.si) &&
      BlSpelling.oneEditApart(pair.si, pair.bl) && !BlSpelling.sameStem(pair.si, pair.bl));
    return pairs.length && fixes ? pairs : null;
  }

  /**
   * BL words (5 letters or more) that are not known words, yet one edit away from a known word. A word
   * the reference has too is the SI's own wording and left alone, unless it is one edit from a place
   * name: then it is reported with `inReference`. `added`: the words people added (they count as known
   * shipping words). Each word is reported once.
   */
  static suspects(blWords: string[], referenceText: string, added: string[] = []): SpellingSuspect[] {
    const dictionary = [...new Set([...SHIPPING_WORDS, ...PLACE_WORDS, ...added.map(word => word.toUpperCase())])];
    const known = new Set([...dictionary, ...ENGLISH_WORDS]);
    const reference = new Set(BlSpelling.words(referenceText));
    const seen = new Set<string>();
    const found: SpellingSuspect[] = [];
    const near = (word: string, candidates: string[]) => candidates.find(candidate => candidate.length >= 5 &&
      BlSpelling.oneEditApart(word, candidate) && !BlSpelling.sameStem(word, candidate));
    for (const word of blWords) {
      if (word.length < 5 || known.has(word) || seen.has(word)) continue;
      seen.add(word);
      if (reference.has(word)) {
        const place = near(word, PLACE_WORDS);
        if (place) found.push({ word, suggestion: place, inReference: true });
        continue;
      }
      const suggestion = near(word, dictionary);
      if (suggestion) found.push({ word, suggestion });
    }
    return found;
  }
}
