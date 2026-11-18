import type { BlFormTemplate, SiBlFieldDef } from "@/core/models/compare/siBlField.model";

/**
 * The shipper on every TBH BL. The SI letterhead is an image, so the SI itself has no
 * readable shipper text; this is what the BL's shipper box is checked against.
 */
export const COMPANY_SHIPPER = "TECK BEE HANG CO.,LTD. 157 NIPHAT UTHIT 2 ROAD, HATYAI, SONGKHLA 90110, THAILAND";

/** "160 SHRINKWRAPPED UNITS", "160 PALLETS", "80 METAL BOXES": a count followed by a kind of package. */
const PACKAGES = /\b(\d[\d,]*\s+(?:(?!(?:KGS?|MTS?|CBM|LBS?|TONS?)\b)[A-Z-]+\s+)?(?:PALLETS?|SHRINK\s*-?\s*WRAP\w*|BALES?|BOX(?:ES)?|CARTONS?|BAGS?|CRATES?|BUNDLES?|PACKAGES?|PKGS?|CASES?|DRUMS?|ROLLS?|PIECES?|PCS|IBCS?|UNITS?))\b/i;

/**
 * Field dictionary: the headings each field may appear under in an SI and in
 * a BL. Only headings live here, never expected values, so a new shipment,
 * port or carrier needs no code change — add an alias if a carrier words a
 * heading differently.
 */
export const SI_BL_FIELDS: SiBlFieldDef[] = [
  { id: "shipper", label: "Shipper", kind: "text",
    si: { labels: ["SHIPPER"], defaultValue: COMPANY_SHIPPER },
    bl: { labels: ["SHIPPER EXPORTER", "SHIPPER"] } },
  { id: "consignee", label: "Consignee", kind: "text",
    si: { labels: ["CONSIGNEE"] }, bl: { labels: ["CONSIGNEE"] } },
  { id: "notify", label: "Notify party", kind: "text",
    si: { labels: ["NOTIFY PARTY", "NOTIFY"] }, bl: { labels: ["NOTIFY PARTY", "NOTIFY"] } },
  { id: "receipt", label: "Place of receipt", kind: "text", ignore: ["PORT"], optionalOnBl: true,
    si: { labels: ["PLACE OF RECEIPT"], sameAs: "loading" }, bl: { labels: ["PLACE OF RECEIPT"] } },
  { id: "loading", label: "Port of loading", kind: "text", ignore: ["PORT"],
    si: { labels: ["PORT OF LOADING"] },
    bl: { labels: ["PORT OF LOADING"], patterns: [/SHIPPED\s+ON\s+BOARD\s+BY\s+.+?\s+AT\s+(.+)$/i] } },
  { id: "vessel", label: "Vessel / voyage", kind: "vessel",
    si: { labels: ["PER", "VESSEL"] },
    bl: { labels: ["OCEAN VESSEL", "VESSEL VOYAGE NO", "VESSEL NAME"], patterns: [
      /^VESSEL\s*(?:\/\s*)?VOYAGE\s*(?:NO\.?)?\s*:\s*(.+?)(?:\s+B\s*\/\s*L\b.*)?$/i,
      /^M\s*\.?\s*V\s*\.?\s+(.+?)(?:\s+B\s*\/\s*L\b.*)?$/i,
      /SHIPPED\s+ON\s+BOARD\s+BY\s+(.+?)\s+AT\s+/i,
    ] } },
  { id: "discharge", label: "Port of discharge / destination", kind: "text", ignore: ["PORT"],
    si: { labels: ["DESTINATION", "PORT OF DISCHARGE"] }, bl: { labels: ["PORT OF DISCHARGE"] } },
  { id: "delivery", label: "Place of delivery", kind: "text", ignore: ["PORT"], optionalOnBl: true,
    si: { labels: ["PLACE OF DELIVERY"], sameAs: "discharge" }, bl: { labels: ["PLACE OF DELIVERY"] } },
  { id: "freight", label: "Freight term", kind: "choice",
    si: { labels: ["FREIGHT TERM", "FREIGHT"] }, bl: { patterns: [/\bFREIGHT\s+(PREPAID|COLLECT)\b/i] } },
  // The SI states the date it asks for; the carrier prints the date the cargo was actually laden.
  // Reviewers accept a later laden date (XN.214: SI 27 MAR, BL 28 MAR), so a difference is a question.
  { id: "onboard", label: "On board date", kind: "date",
    differenceNeedsReview: "วันที่ On board ใน BL ต่างจากที่ SI ระบุ (BL มักพิมพ์วันที่ขึ้นเรือจริง) โปรดยืนยันว่ายอมรับได้",
    si: { labels: ["B/LS TO SHOW \"ON BOARD\" DATE", "ON BOARD DATE"] },
    bl: { labels: ["DATE LADEN ON BOARD", "LADEN ON BOARD", "SHIPPED ON BOARD DATE", "ON BOARD DATE"] } },
  { id: "originals", label: "Original B/L copies", kind: "count",
    si: { labels: ["B/LS SIGNED", "NUMBER OF ORIGINAL"] },
    bl: { labels: ["NUMBER OF ORIGINAL", "NO OF ORIGINAL"], patterns: [/\[\s*(\d+)\s*\]\s*ORIGINAL/i, /\b(ONE|TWO|THREE)\s*(?:\(\d\))?\s*ORIGINAL/i] } },
  { id: "booking", label: "Booking number", kind: "text",
    si: { labels: ["BOOKING NO", "BOOKING NUMBER"] },
    bl: { labels: ["BOOKING NO", "BOOKING NUMBER"], searchSiValue: true }, optionalOnBl: true },
  // The SI's first goods line; on the BL the largest such count is the total (each container line has its share).
  { id: "packages", label: "Number of packages", kind: "number",
    si: { labels: [], patterns: [PACKAGES] }, bl: { patterns: [PACKAGES], pick: "maxNumber" } },
  { id: "gross", label: "Total gross weight (KGS)", kind: "number",
    si: { labels: ["GROSS"], exact: true },
    bl: { labels: ["GROSS WEIGHT"], patterns: [/\bG\s*\.\s*W\s*\.?\s*:?\s*([\d,.]+)\s*KGS?\b/i], pick: "maxNumber" } },
  { id: "net", label: "Total net weight (KGS)", kind: "number", optionalOnBl: true,
    si: { labels: ["NETT", "NET"], exact: true },
    bl: { labels: ["NET WEIGHT", "NETT WEIGHT"], pick: "maxNumber", patterns: [
      /\bN\s*\.\s*W\s*\.?\s*:?\s*([\d,.]+)\s*KGS?\b/i, /\bNET+\s+WEIGHT\s*:?\s*([\d,.]+)\s*KGS?\b/i,
    ] } },
];

/** Every check a customer profile can switch on, in the order results are shown. */
export const SI_BL_CHECK_OPTIONS: { id: string; label: string }[] = [
  ...SI_BL_FIELDS.map(field => ({ id: field.id, label: field.label })),
  { id: "onboardNotation", label: "Shipped on board notation (vessel / port)" },
  { id: "blankFields", label: "Goods headings left without a value (e.g. PRODUCTION DATE:)" },
  { id: "marks", label: "Marks & numbers" },
  { id: "description", label: "Description of goods" },
];

/** "SHIPPED ON BOARD BY <vessel> AT <port>", possibly wrapped over several lines. */
export const SHIPPED_ON_BOARD = /SHIPPED\s+ON\s+BOARD\s+BY\s+(.+?)\s+AT\s+(.+?)(?:\s*$|\s+\*)/i;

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
];

/** Other BL box headings: never compared, but they bound the boxes around them. */
export const BL_OTHER_HEADINGS = [
  "PRE CARRIAGE BY", "FINAL DESTINATION",
  "BILL OF LADING NO", "B L NO", "EXPORT REFERENCES", "FORWARDING AGENT", "POINT AND COUNTRY OF ORIGIN",
  "ALSO NOTIFY", "DESCRIPTION OF GOODS", "MARKS", "CNTR NOS", "CONTAINER NO", "MEASUREMENT", "QUANTITY",
  "PLACE OF BILL", "PLACE AND DATE OF ISSUE", "PLACE OF B S L ISSUE", "DATED", "DATE CARGO RECEIVED",
  "FREIGHT CHARGES", "SERVICE CONTRACT", "TYPE OF MOVEMENT", "DECLARED", "TOTAL NUMBER OF",
  "PREPAID AT", "COLLECT AT", "EXCHANGE RATE", "SERVICE TYPE", "PARTICULARS",
];

/** BL headings that start the cargo particulars table; goods text is read below them. */
export const BL_GOODS_HEADINGS = ["DESCRIPTION OF GOODS", "MARKS", "CNTR NOS", "CONTAINER NO"];

/** SI goods lines that are internal to the SI and never printed on a BL. */
export const SI_GOODS_IGNORED_LINES = [/^TOTAL\s*:\s*[\d,.]+\s*BALES?$/i, /^[.\-=_\s]*$/];
