import { Injectable } from '@angular/core';
import { drawPortrait } from './portrait-sample';

export type SampleKind = 'image' | 'pdf' | 'portrait';

/**
 * Builds small example files in the visitor's own browser so a tool can be tried without hunting for a file.
 * Nothing is downloaded or uploaded: the bytes are generated here. The images are synthetic (gradient, shapes
 * and fine grain so there is something to compress), and they say so on their face. Portrait samples (for the
 * background remover) are generated head-and-shoulders pictures of no real person, also labelled as such.
 */
@Injectable({ providedIn: 'root' })
export class SampleFileService {
  /** Picks the kind a tool can take from its `accept` string; null when neither an image nor a PDF is accepted. */
  kindFor(accept: string): 'image' | 'pdf' | null {
    const a = accept.toLowerCase();
    if (a.includes('image/')) return 'image';
    if (a.includes('pdf')) return 'pdf';
    return null;
  }

  async create(kind: SampleKind, count: number): Promise<File[]> {
    const files: File[] = [];
    for (let i = 1; i <= count; i++) {
      files.push(kind === 'image' ? await this.image(i) : kind === 'portrait' ? await this.portrait(i) : await this.pdf(i));
    }
    return files;
  }

  private async drawBlob(width: number, height: number, label: string, seed: number): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not create the sample image.');

    const hue = (seed * 67) % 360;
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, `hsl(${hue} 70% 55%)`);
    g.addColorStop(1, `hsl(${(hue + 70) % 360} 75% 40%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.fillStyle = `hsla(${(hue + i * 25) % 360} 80% ${40 + (i % 4) * 10}% / 0.35)`;
      ctx.arc(((i * 211 + seed * 97) % width), ((i * 137 + seed * 53) % height), 60 + ((i * 29) % 150), 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine grain, so the file is photo-like in size and compression has visible work to do.
    const img = ctx.getImageData(0, 0, width, height);
    let s = seed * 2654435761;
    for (let p = 0; p < img.data.length; p += 4) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const n = ((s >>> 24) - 128) / 6;
      img.data[p] = Math.max(0, Math.min(255, img.data[p] + n));
      img.data[p + 1] = Math.max(0, Math.min(255, img.data[p + 1] + n));
      img.data[p + 2] = Math.max(0, Math.min(255, img.data[p + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const bar = Math.round(height * 0.16);
    ctx.fillRect(0, height - bar, width, bar);
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${Math.round(bar * 0.38)}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, Math.round(width * 0.04), height - bar / 2);

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the sample image.'))), 'image/jpeg', 0.95),
    );
  }

  private async portrait(n: number): Promise<File> {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1125;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Your browser could not create the sample image.');
    drawPortrait(ctx, canvas.width, canvas.height, n);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the sample image.'))), 'image/jpeg', 0.92),
    );
    return new File([blob], `filezyro-sample-portrait-${n}.jpg`, { type: 'image/jpeg' });
  }

  private async image(n: number): Promise<File> {
    const blob = await this.drawBlob(1600, 1200, `FileZyro sample image ${n} (generated in your browser)`, n);
    return new File([blob], `filezyro-sample-${n}.jpg`, { type: 'image/jpeg' });
  }

  private async pdf(n: number): Promise<File> {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let page = 1; page <= 3; page++) {
      const jpg = await doc.embedJpg(await (await this.drawBlob(1000, 700, `Page ${page}`, n * 10 + page)).arrayBuffer());
      const p = doc.addPage([595, 842]);
      p.drawText(`FileZyro sample PDF ${n} - page ${page} of 3`, { x: 48, y: 790, size: 16, font, color: rgb(0.1, 0.1, 0.1) });
      p.drawText('Generated in your browser so you can try this tool.', { x: 48, y: 768, size: 10, font, color: rgb(0.35, 0.35, 0.35) });
      p.drawImage(jpg, { x: 48, y: 330, width: 499, height: 349 });
    }
    const bytes = await doc.save();
    return new File([bytes as BlobPart], `filezyro-sample-${n}.pdf`, { type: 'application/pdf' });
  }
}
