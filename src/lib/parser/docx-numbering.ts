import JSZip from "jszip";

interface ListLevel {
  format: string;
  start: number;
}

const NUMBER_TOKEN =
  /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:(?:tab|br|cr|noBreakHyphen|softHyphen)\b[^>]*\/>/g;

function decodeXml(value: string) {
  return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (entity, hex, dec, name) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number.parseInt(dec, 10));
    switch (String(name).toLowerCase()) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      default:
        return "'";
    }
  });
}

function toLetter(value: number) {
  return String.fromCharCode(65 + ((value - 1) % 26));
}

function toRoman(value: number) {
  const pairs: Array<[number, string]> = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let rest = value;
  let result = "";
  for (const [amount, numeral] of pairs) {
    while (rest >= amount) {
      result += numeral;
      rest -= amount;
    }
  }
  return result;
}

function formatListNumber(value: number, level: ListLevel) {
  switch (level.format) {
    case "decimal":
      return `${value}.`;
    case "lowerLetter":
      return `${toLetter(value).toLowerCase()}.`;
    case "upperLetter":
      return `${toLetter(value)}.`;
    case "lowerRoman":
      return `${toRoman(value)}.`;
    case "upperRoman":
      return `${toRoman(value).toUpperCase()}.`;
    case "bullet":
      return "•";
    case "none":
      return "";
    default:
      return `${value}.`;
  }
}

function readLevel(xml: string, fallbackFormat = "decimal"): ListLevel | null {
  const start = xml.match(/<w:start w:val="(\d+)"/);
  const format = xml.match(/<w:numFmt w:val="([^"]+)"/);
  if (!start && !format) return null;
  return {
    format: format?.[1] ?? fallbackFormat,
    start: Number.parseInt(start?.[1] ?? "1", 10),
  };
}

function parseNumbering(xml: string) {
  const abstractLevels = new Map<string, ListLevel>();
  for (const block of xml.matchAll(
    /<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g,
  )) {
    const level = block[2]!.match(/<w:lvl\b[^>]*w:ilvl="0"[^>]*>([\s\S]*?)<\/w:lvl>/);
    if (!level) continue;
    const parsed = readLevel(level[1]!);
    if (parsed) abstractLevels.set(block[1]!, parsed);
  }

  const lists = new Map<string, ListLevel>();
  for (const block of xml.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
    const numId = block[1]!;
    const body = block[2]!;
    const abstractId = body.match(/<w:abstractNumId w:val="(\d+)"\/>/)?.[1];
    const base = abstractId ? abstractLevels.get(abstractId) : undefined;
    if (!base) continue;

    const override = body.match(
      /<w:lvlOverride\b[^>]*w:ilvl="0"[\s\S]*?<\/w:lvlOverride>/,
    )?.[0];
    const overrideLevel = override ? readLevel(override, base.format) : null;
    const startOverride = override?.match(/<w:startOverride w:val="(\d+)"/)?.[1];
    lists.set(numId, {
      format: overrideLevel?.format ?? base.format,
      start: startOverride
        ? Number.parseInt(startOverride, 10)
        : (overrideLevel?.start ?? base.start),
    });
  }

  return lists;
}

function paragraphText(body: string) {
  let text = "";
  for (const match of body.matchAll(NUMBER_TOKEN)) {
    if (match[1] !== undefined) {
      text += decodeXml(match[1]);
    } else if (match[0].startsWith("<w:br") || match[0].startsWith("<w:cr")) {
      text += "\n";
    } else if (match[0].startsWith("<w:noBreakHyphen") || match[0].startsWith("<w:softHyphen")) {
      text += "-";
    } else {
      text += " ";
    }
  }
  return text.replace(/[ \t]+\n/g, "\n").trim();
}

/**
 * Extracts DOCX body text while restoring Word list numbers. Mammoth drops automatic
 * numbering, which turns numbered questions and answer keys into anonymous lines.
 */
export async function extractDocxNumberedText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const documentFile = zip.file("word/document.xml");
  if (!documentFile) throw new Error("word/document.xml not found");

  const documentXml = await documentFile.async("string");
  const numberingFile = zip.file("word/numbering.xml");
  const lists = numberingFile ? parseNumbering(await numberingFile.async("string")) : new Map();
  const counters = new Map<string, number>();
  const paragraphs: string[] = [];

  for (const match of documentXml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const body = match[1]!;
    const text = paragraphText(body);
    if (!text) continue;

    const numId = body.match(/<w:numId w:val="(\d+)"\/>/)?.[1];
    const list = numId ? lists.get(numId) : undefined;
    if (list) {
      const next = counters.get(numId!) ?? list.start;
      counters.set(numId!, next + 1);
      const marker = formatListNumber(next, list);
      paragraphs.push(marker ? `${marker} ${text}` : text);
    } else {
      paragraphs.push(text);
    }
  }

  return paragraphs.join("\n\n");
}
