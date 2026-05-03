declare module "pdf-parse" {
  type PdfParseInfo = Record<string, unknown>;

  type PdfParseResult = {
    text: string;
    numpages: number;
    info?: PdfParseInfo;
  };

  export default function pdfParse(dataBuffer: Buffer): Promise<PdfParseResult>;
}
