import crypto from "node:crypto";

export async function downloadPdf(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": "paper-agent/0.1.0"
      },
      cache: "no-store",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`PDF download failed: ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function extractPdfText(buffer: Buffer) {
  const { default: pdfParse } = await import("pdf-parse");
  const parsed = await pdfParse(buffer);
  const normalizedText = parsed.text.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  return {
    rawText: parsed.text,
    normalizedText,
    pageCount: parsed.numpages,
    info: parsed.info ?? {}
  };
}

export function createSourceSnapshotHash(input: string) {
  return crypto.createHash("sha256").update(input).digest("hex");
}
