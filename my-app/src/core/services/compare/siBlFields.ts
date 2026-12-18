import type { CheckMethod, HeadingRule } from "@/core/models/compare/customerProfile.model";
import type { BlFormTemplate, SiBlFieldDef } from "@/core/models/compare/siBlField.model";

/**
 * The shipper on every TBH BL. The SI letterhead is an image, so the SI itself has no
 * readable shipper text; this is what the BL's shipper box is checked against.
 */
export const COMPANY_SHIPPER = "TECK BEE HANG CO.,LTD. 157 NIPHAT UTHIT 2 ROAD, HATYAI, SONGKHLA 90110, THAILAND";

/** "160 SHRINKWRAPPED UNITS", "160 PALLETS", "80 METAL BOXES": a count followed by a kind of package. */
export const PACKAGES = /\b(\d[\d,]*\s+(?:(?!(?:KGS?|MTS?|CBM|LBS?|TONS?|PER)\b)[A-Z-]+\s+)?(?:PALLETS?|SHRINK\s*-?\s*WRAP\w*|BALES?|BOX(?:ES)?|CARTONS?|BAGS?|CRATES?|BUNDLES?|PACKAGES?|PKGS?|CASES?|DRUMS?|ROLLS?|PIECES?|PCS|IBCS?|UNITS?))\b/i;

/**
 * Field dictionary: the headings each field may appear under in an SI and in
 * a BL. Only headings live here, never expected values, so a new shipment,
 * port or carrier needs no code change — add an alias if a carrier words a
 * heading differently.
 */
export const SI_BL_FIELDS: SiBlFieldDef[] = [
  { id: "shipper", label: "Shipper", kind: "text",
    si: { labels: ["SHIPPER"], defaultValue: COMPANY_SHIPPER },
    // Found by its SI value on a BL with no printed titles (the SI value is the company address when the SI has none).
    // DAHNAY titles the box "Consignor" (multimodal transport document).
    bl: { labels: ["SHIPPER EXPORTER", "SHIPPER", "CONSIGNOR"], searchSiValue: true } },
  { id: "consignee", label: "Consignee", kind: "text",
    si: { labels: ["CONSIGNEE"] }, bl: { labels: ["CONSIGNEE"] } },
  { id: "notify", label: "Notify party", kind: "text",
    si: { labels: ["NOTIFY PARTY", "NOTIFY"] }, bl: { labels: ["NOTIFY PARTY", "NOTIFY"] } },
  // "CY" (container yard) after the place is the service term some carriers print with it (RCL: "SONGKHLA, THAILAND CY").
  { id: "receipt", label: "Place of receipt", kind: "text", ignore: ["PORT", "CY"], optionalOnBl: true,
    si: { labels: ["PLACE OF RECEIPT"], sameAs: "loading" }, bl: { labels: ["PLACE OF RECEIPT"] } },
  { id: "loading", label: "Port of loading", kind: "text", ignore: ["PORT"],
    si: { labels: ["PORT OF LOADING"] },
    bl: { labels: ["PORT OF LOADING"], patterns: [/SHIPPED\s+ON\s+BOARD\s+BY\s+.+?\s+AT\s+(.+)$/i] } },
  { id: "vessel", label: "Vessel / voyage", kind: "vessel",
    si: { labels: ["PER", "VESSEL"] },
    // "VESSEL" alone: RCL titles the box "Vessel" and puts the voyage in a "Voyage No." box beside it.
    bl: { labels: ["OCEAN VESSEL", "VESSEL VOYAGE NO", "VESSEL VOYAGE FLAG", "VESSEL NAME", "VESSEL"], patterns: [
      /^VESSEL\s*(?:\/\s*)?VOYAGE\s*(?:NO\.?)?\s*:\s*(.+?)(?:\s+B\s*\/\s*L\b.*)?$/i,
      /^M\s*\.?\s*V\s*\.?\s+(.+?)(?:\s+B\s*\/\s*L\b.*)?$/i,
      /SHIPPED\s+ON\s+BOARD\s+BY\s+(.+?)\s+AT\s+/i,
    ] } },
  { id: "discharge", label: "Port of discharge / destination", kind: "text", ignore: ["PORT"],
    si: { labels: ["DESTINATION", "PORT OF DISCHARGE"] }, bl: { labels: ["PORT OF DISCHARGE"] } },
  { id: "delivery", label: "Place of delivery", kind: "text", ignore: ["PORT", "CY"], optionalOnBl: true,
    si: { labels: ["PLACE OF DELIVERY"], sameAs: "discharge" }, bl: { labels: ["PLACE OF DELIVERY"] } },
  { id: "freight", label: "Freight term", kind: "choice",
    // DAHNAY writes "FREIGHT TO COLLECT".
    si: { labels: ["FREIGHT TERM", "FREIGHT"] }, bl: { patterns: [/\bFREIGHT\s+(?:TO\s+)?(PREPAID|COLLECT)\b/i] } },
  // The SI states the date it asks for; the carrier prints the date the cargo was actually laden.
  // Reviewers accept a later laden date (XN.214: SI 27 MAR, BL 28 MAR), so a difference is a question.
  { id: "onboard", label: "On board date", kind: "date",
    differenceNeedsReview: "วันที่ On board ใน BL ต่างจากที่ SI ระบุ (BL มักพิมพ์วันที่ขึ้นเรือจริง) โปรดยืนยันว่ายอมรับได้",
    si: { labels: ["B/LS TO SHOW \"ON BOARD\" DATE", "ON BOARD DATE"] },
    bl: { labels: ["DATE LADEN ON BOARD", "LADEN ON BOARD", "SHIPPED ON BOARD DATE", "ON BOARD DATE"], patterns: [
      // MAERSK leaves the "Shipped on Board Date" box empty and dates the notation: "SHIPPED ON BOARD … ON 2026-11-30 AT …".
      /SHIPPED\s+ON\s+BOARD\b.*?\bON\s+(\d{4}-\d{1,2}-\d{1,2})\b/i] } },
  { id: "originals", label: "Original B/L copies", kind: "count",
    si: { labels: ["B/LS SIGNED", "NUMBER OF ORIGINAL"] },
    // MAERSK: "Number & Sequence of Original B(s)/L".
    bl: { labels: ["NUMBER OF ORIGINAL", "NO OF ORIGINAL", "NUMBER SEQUENCE OF ORIGINAL"], patterns: [/\[\s*(\d+)\s*\]\s*ORIGINAL/i,
      // Not the terms printed on most forms (KMTC: "wherever one original Bill of Lading has been surrendered",
      // MAERSK: "the Merchant is obliged to surrender one original, duly endorsed").
      /(?<!SURRENDER\s)\b(ONE|TWO|THREE)\s*(?:\(\d\))?\s*ORIGINAL(?!\s+BILLS?\s+OF\s+LADING\s+(?:HAS|HAVING|BEING)\b)/i,
      // OOCL: "In witness whereof 3 original bills of lading have been signed".
      /\bWHEREOF\s+(\d+|ONE|TWO|THREE)\s+ORIGINAL/i,
      // RCL: "In witness of the contract herein contained 3 originals have been issued".
      /\b(\d+|ONE|TWO|THREE)\s+ORIGINALS?\s+HAVE\s+BEEN\s+(?:ISSUED|SIGNED)/i] } },
  { id: "booking", label: "Booking number", kind: "text",
    si: { labels: ["BOOKING NO", "BOOKING NUMBER"] },
    bl: { labels: ["BOOKING NO", "BOOKING NUMBER"], searchSiValue: true }, optionalOnBl: true },
  // The SI's first goods line; on the BL the largest such count is the total (each container line has its share).
  { id: "packages", label: "Number of packages", kind: "number",
    si: { labels: [], patterns: [PACKAGES] }, bl: { patterns: [PACKAGES], pick: "maxNumber" } },
  { id: "gross", label: "Total gross weight (KGS)", kind: "number",
    si: { labels: ["GROSS"], exact: true },
    // "WEIGHT" alone: MAERSK titles the figure box "Weight" (beside "Measurement").
    bl: { labels: ["GROSS WEIGHT", "WEIGHT"], patterns: [/\bG\s*\.\s*W\s*\.?\s*:?\s*([\d,.]+)\s*KGS?\b/i], pick: "maxNumber" } },
  { id: "net", label: "Total net weight (KGS)", kind: "number", optionalOnBl: true, neededWhenOnSi: true,
    si: { labels: ["NETT", "NET"], exact: true },
    bl: { labels: ["NET WEIGHT", "NETT WEIGHT"], pick: "maxNumber", patterns: [
      // "WEIGHT." : a speck on a scan read as a dot (KMTC YY.163 OBL).
      /\bN\s*\.\s*W\s*\.?\s*:?\s*([\d,.]+)\s*KGS?\b/i, /\bNET+\s+WEIGHT\s*\.?\s*:?\s*([\d,.]+)\s*KGS?\b/i,
    ] } },
];

/** Every check the comparison runs, in the order results are shown; a customer may set how each is checked. */
export const SI_BL_CHECK_OPTIONS: { id: string; label: string }[] = [
  ...SI_BL_FIELDS.map(field => ({ id: field.id, label: field.label })),
  { id: "onboardNotation", label: "SHIPPED ON BOARD BY (เรือ) AT (ท่า)" },
  { id: "blankFields", label: "หัวข้อในช่องสินค้าที่ไม่มีข้อมูล (เช่น PRODUCTION DATE: ว่าง)" },
  { id: "vesselConsistency", label: "ชื่อเรือใน BL เหมือนกันทุกจุด" },
  { id: "containerNumbers", label: "เลขตู้ถูกต้อง (เช็กหลักสุดท้ายของเลขตู้)" },
  { id: "containerTotals", label: "น้ำหนัก/จำนวนแต่ละตู้ รวมแล้วเท่ากับยอดรวม" },
  { id: "measurement", label: "Measurement (CBM) ไม่ว่าง และไม่ใช่น้ำหนักเป็นตัน" },
  { id: "freeTime", label: "จำนวนวัน free time ตามที่ SI ขอ" },
  { id: "weightWording", label: "การเขียนน้ำหนักในช่องสินค้า (NETT WEIGHT เต็ม ไม่มี G.W.)" },
  { id: "marksLabel", label: "หัวข้อ MARKS ก่อน marks ที่พิมพ์ต่อจากรายละเอียดสินค้า" },
  { id: "phoneCode", label: "รหัสพื้นที่เบอร์โทร/แฟกซ์ในช่องเดียวกันไม่ครบ (เช่น TEL 0111-… FAX 11-…)" },
  { id: "marks", label: "Marks & numbers" },
  { id: "description", label: "Description of goods" },
];

/** The notation with the port first: RCL prints "SHIPPED ON BOARD 19/11/2026 AT SONGKHLA, THAILAND BY PIRA BHUM V.657S". */
export const SHIPPED_ON_BOARD_PORT_FIRST = /SHIPPED\s+ON\s+BOARD\s+(?:(?:ON\s+|DATED\s+)?(?:\d\s?\d|\d|XX)[\s\-./]*(?:[A-Z]{3}|\d{1,2})[\s\-./]*\d{2,4}\s+)?AT\s+(.+?)\s+BY\s+(.+?)(?:\s*$|\s+\*)/i;
/** The notation without "BY": MAERSK prints "SHIPPED ON BOARD HE YUAN SHUN 89-648N ON 2026-11-30 AT PENANG, MALAYSIA". */
export const SHIPPED_ON_BOARD_NO_BY = /SHIPPED\s+ON\s+BOARD\s+(?!BY\b|ON\b|DATED\b|AT\b|\d)(.+?)\s+ON\s+(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\s\-./]*(?:[A-Z]{3}|\d{1,2})[\s\-./]*\d{2,4})\s+AT\s+(.+?)(?:\s*$|\s+\*)/i;
/**
 * "SHIPPED ON BOARD BY <vessel> AT <port>", possibly wrapped over several lines. Days may be read with a
 * space between the digits (ONE: "DATED 2 9 /10/2026").
 */
export const SHIPPED_ON_BOARD = /SHIPPED\s+ON\s+BOARD\s+(?:(?:ON\s+|DATED\s+)?(?:\d\s?\d|\d|XX)[\s\-./]*(?:[A-Z]{3}|\d{1,2})[\s\-./]*\d{2,4}\s+)?BY\s+(.+?)(?:\s+AT\s+(.+?))?(?:\s+ON(?:\s+\d{1,2}[\s\-./]*(?:[A-Z]{3}|\d{1,2})[\s\-./]*\d{2,4})?)?(?:\s*$|\s+\*)/i;

/** Lines that start like a heading but are content ("SHIPPER'S LOAD & COUNT"). */
export const BL_NOT_HEADINGS = [/^SHIPPER'?S\b/i];

/**
 * Printed BL forms recognised by position (see BlFormTemplate). Coordinates were measured
 * on a scanned Evergreen OBL read by OcrService; boxes are generous so a slightly shifted
 * scan still lands inside, while staying clear of neighbouring boxes.
 */
export const BL_FORM_TEMPLATES: BlFormTemplate[] = [
  { carrier: "Evergreen", detect: /EVER\s*GREEN/i, page: 1, boxes: {
    shipper: { x: 0, y: 0.05, width: 0.52, height: 0.078 },
    consignee: { x: 0, y: 0.135, width: 0.52, height: 0.075 },
    notify: { x: 0, y: 0.21, width: 0.52, height: 0.085 },
    receipt: { x: 0.28, y: 0.305, width: 0.25, height: 0.03 },
    vessel: { x: 0, y: 0.335, width: 0.28, height: 0.025 },
    loading: { x: 0.28, y: 0.335, width: 0.25, height: 0.025 },
    discharge: { x: 0, y: 0.36, width: 0.28, height: 0.04 },
    delivery: { x: 0.28, y: 0.36, width: 0.25, height: 0.04 },
    gross: { x: 0.74, y: 0.405, width: 0.26, height: 0.04 },
    originals: { x: 0.22, y: 0.815, width: 0.33, height: 0.022 },
    onboard: { x: 0.18, y: 0.86, width: 0.32, height: 0.047 },
  } },
  // KMTC sends scans (draft and OBL alike). Its box titles are printed in green, which the OCR clean-up
  // removes with the colour, so the boxes cannot be found by their titles: they are read by position.
  // Measured on a KMTC draft and OBL; the gross box is the column under "Gross Weight (KGS)" down to the
  // end of the cargo table.
  { carrier: "KMTC", detect: /\bKMTC\b|KOREA\s+MARINE\s+TRANSPORT/i, page: 1, boxes: {
    shipper: { x: 0, y: 0.018, width: 0.5, height: 0.08 },
    booking: { x: 0.5, y: 0.019, width: 0.24, height: 0.018 },
    consignee: { x: 0, y: 0.117, width: 0.5, height: 0.085 },
    notify: { x: 0, y: 0.215, width: 0.5, height: 0.075 },
    receipt: { x: 0.5, y: 0.282, width: 0.5, height: 0.016 },
    delivery: { x: 0.5, y: 0.31, width: 0.5, height: 0.016 },
    vessel: { x: 0, y: 0.337, width: 0.5, height: 0.016 },
    loading: { x: 0, y: 0.366, width: 0.5, height: 0.016 },
    discharge: { x: 0.5, y: 0.366, width: 0.5, height: 0.016 },
    gross: { x: 0.72, y: 0.42, width: 0.13, height: 0.2 },
  } },
];

/**
 * Carriers whose BL forms the reader was built and tested on (fixtures in __fixtures__). Any other
 * form is still read by its box titles, but a doubtful value there goes to a person, not a red flag.
 */
export const BL_CARRIERS: { name: string; detect: RegExp }[] = [
  { name: "MAERSK", detect: /\bMAERSK\b/gi },
  { name: "Evergreen", detect: /EVER\s*GREEN/gi },
  { name: "ONE", detect: /OCEAN\s+NETWORK\s+EXPRESS/gi },
  { name: "OOCL", detect: /\bOOCL\b|ORIENT\s+OVERSEAS/gi },
  { name: "CANVAS", detect: /\bCANVAS\b/gi },
  { name: "RCL", detect: /\bRCL\b|REGIONAL\s+CONTAINER\s+LINES?/gi },
];

/** Other BL box headings: never compared, but they bound the boxes around them. */
export const BL_OTHER_HEADINGS = [
  "PRE CARRIAGE BY", "FINAL DESTINATION",
  "BILL OF LADING NO", "B L NO", "EXPORT REFERENCES", "FORWARDING AGENT", "POINT AND COUNTRY OF ORIGIN",
  "ALSO NOTIFY", "DESCRIPTION OF GOODS", "MARKS", "CNTR NOS", "CONTAINER NO", "MEASUREMENT", "QUANTITY",
  "PLACE OF BILL", "PLACE AND DATE OF ISSUE", "PLACE OF B S L ISSUE", "DATED", "DATE CARGO RECEIVED",
  "FREIGHT CHARGES", "SERVICE CONTRACT", "TYPE OF MOVEMENT", "DECLARED", "TOTAL NUMBER OF",
  "PREPAID AT", "COLLECT AT", "EXCHANGE RATE", "SERVICE TYPE", "PARTICULARS",
  // The destination agent's box beside the shipper (OEC): on a scan it is known only by these words.
  "FOR DELIVERY OF GOODS PLEASE APPLY TO", "FOR DELIVERY PLEASE APPLY TO", "DELIVERY AGENT",
];

/** BL headings that start the cargo particulars table; goods text is read below them. */
export const BL_GOODS_HEADINGS = ["DESCRIPTION OF GOODS", "MARKS", "CNTR NOS", "CONTAINER NO"];

/** SI goods lines that are internal to the SI and never printed on a BL. */
export const SI_GOODS_IGNORED_LINES = [/^TOTAL\s*:\s*[\d,.]+\s*BALES?$/i, /^[.\-=_\s]*$/];

/** A way to run one check, in the words of someone who reads SI and BL, not code. */
export type MethodOption<M extends string = CheckMethod> = { method: M; label: string; description: string };

/** What "auto" means for each kind of check. */
const AUTO_OPTIONS: Record<string, Omit<MethodOption, "method">> = {
  text: { label: "ตรงกัน", description: "ไม่สนเว้นวรรค จุด คอมม่า เช่น CAT LAI = CATLAI" },
  vessel: { label: "ชื่อเรือและ voyage ตรงกัน", description: "EVER OATH V.0576-105N = EVER OATH 0576-105N" },
  date: { label: "เป็นวันเดียวกัน", description: "03 SEP 2026 = 03.09.2026" },
  number: { label: "ตัวเลขเท่ากัน", description: "203360 = 203,360.000" },
  count: { label: "จำนวนเท่ากัน", description: "THREE = 3" },
  choice: { label: "PREPAID / COLLECT ตรงกัน", description: "ดูแค่ว่าเป็น PREPAID หรือ COLLECT" },
  goods: { label: "ตรงกันทีละบรรทัด", description: "ไม่สนเว้นวรรค จุด คอมม่า และบรรทัดที่ย้ายไปหน้าแนบ" },
  other: { label: "ให้ระบบตรวจ", description: "ตรวจจาก BL ให้อัตโนมัติ" },
};

const OTHER_OPTIONS: Record<Exclude<CheckMethod, "auto">, Omit<MethodOption, "method">> = {
  exact: { label: "ต้องพิมพ์เหมือนกันทุกตัว", description: "จุด คอมม่า เว้นวรรคต้องเหมือน SI แต่ขึ้นบรรทัดใหม่ตรงไหนก็ได้" },
  numberExact: { label: "ตัวเลขต้องพิมพ์เหมือนกัน", description: "203,360.000 เท่านั้น ถ้าเขียน 203360 ถือว่าผิด (ศูนย์ท้ายทศนิยมไม่นับ)" },
  present: { label: "แค่มีอยู่ใน BL ก็พอ", description: "อยู่ช่องไหนก็ได้ เช่น PREPAID ใน OCEAN FREIGHT PREPAID" },
  manual: { label: "ให้คนดูเอง", description: "ระบบชี้ตำแหน่งให้ คนเป็นคนตัดสิน และติ๊ก “ตรวจแล้ว”" },
  off: { label: "ไม่ต้องตรวจ", description: "งานนี้ไม่ต้องการหัวข้อนี้ เช่น BL ของสายเรือไม่พิมพ์ค่านี้" },
};

/** The ways one check can be run, the default ("auto") first. */
export function checkMethods(checkId: string): MethodOption[] {
  const field = SI_BL_FIELDS.find(candidate => candidate.id === checkId);
  const goods = checkId === "marks" || checkId === "description";
  const kind = field?.kind ?? (goods ? "goods" : "other");
  const extra: Exclude<CheckMethod, "auto">[] =
    kind === "text" || kind === "vessel" ? ["exact", "present"] :
    kind === "date" || kind === "goods" ? ["exact"] :
    kind === "number" ? ["numberExact"] :
    kind === "count" || kind === "choice" ? ["present"] : [];
  return [{ method: "auto", ...AUTO_OPTIONS[kind] }, ...[...extra, "manual" as const, "off" as const].map(method => ({ method, ...OTHER_OPTIONS[method] }))];
}

/** Ways to check an SI heading the system has no BL field for. */
export const HEADING_RULE_METHODS: MethodOption<HeadingRule["method"]>[] = [
  { method: "present", label: "ค่านี้ต้องมีอยู่ใน BL", description: "อยู่ช่องไหนก็ได้" },
  { method: "manual", ...OTHER_OPTIONS.manual },
];
