import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerSource from "pdfjs-dist/build/pdf.worker.min.js?raw";

let workerUrl: string | null = null;

function ensurePdfWorker(): void {
  if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    workerUrl = URL.createObjectURL(new Blob([pdfWorkerSource], { type: "text/javascript" }));
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  }
}

export async function extractDocx(file: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(file);
  const doc = zip.file("word/document.xml");
  if (!doc) throw new Error("不是有效的 Word 文档");
  const xml = await doc.async("string");
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  const paragraphs = dom.getElementsByTagName("w:p");
  const lines: string[] = [];
  for (let i = 0; i < paragraphs.length; i++) {
    const texts = paragraphs[i].getElementsByTagName("w:t");
    let line = "";
    for (let j = 0; j < texts.length; j++) line += texts[j].textContent || "";
    lines.push(line);
  }
  return lines.join("\n");
}

export async function extractPdf(file: Blob): Promise<string> {
  ensurePdfWorker();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer as unknown as Uint8Array }).promise;
  const lines: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const rows: Array<{ y: number; items: Array<{ str: string; transform: number[]; width: number }> }> = [];
    content.items.forEach((item) => {
      if (!("str" in item) || !item.str) return;
      const y = Math.round(item.transform[5]);
      let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 3);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ str: item.str, transform: item.transform, width: item.width });
    });
    rows.sort((a, b) => b.y - a.y);
    rows.forEach((row) => {
      row.items.sort((a, b) => a.transform[4] - b.transform[4]);
      let line = "";
      let previousX: number | null = null;
      row.items.forEach((item) => {
        const x = item.transform[4];
        if (previousX !== null && x - previousX > 6) line += "  ";
        line += item.str;
        previousX = x + (item.width || 0);
      });
      lines.push(line.trim());
    });
    lines.push("");
  }
  return lines.join("\n");
}
