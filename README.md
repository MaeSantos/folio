<div align="center">

<img src="assets/banner.png" alt="Folio" width="820" />

<br />

**Browser-local PDF editor and image metadata scrubber. Zero uploads, no backend server, works offline.**

[![TypeScript](https://img.shields.io/badge/TypeScript-React_19-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://img.shields.io/github/actions/workflow/status/MaeSantos/folio/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/MaeSantos/folio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-1E293B?style=flat-square)](LICENSE)
[![Offline PWA](https://img.shields.io/badge/Mode-Zero_Upload_·_Offline_PWA-C2410C?style=flat-square)](#privacy-model)

[Tools](#tools) · [Privacy Model](#privacy-model) · [Local Development](#local-development) · [Project Layout](#project-layout)

</div>

> [!NOTE]
> Every PDF operation and image conversion runs directly inside browser memory using `pdf-lib`, `pdfjs-dist`, `JSZip`, and the HTML5 Canvas API. No files are transmitted to a server, and the bundled service worker caches the app shell and PDF worker for offline use.

<p align="center">
  <img src="assets/app_preview.png" alt="Folio Redact and Metadata Scrubber workbench" width="900" />
</p>

---

## Tools

Each tool includes a one-click sample loader (`Load Sample PDF` or `Load Sample Photo`) generated client-side so you can try the workflow without picking local files first.

| Tool | What it does |
| :--- | :--- |
| **Merge & Organize** | Combine multiple PDFs, preview every page as a thumbnail, reorder, rotate 90°, or delete pages before exporting. |
| **Split & Extract** | Pick pages visually or via range notation (such as `1-2, 4`) to export a subset PDF, or burst every page into individual PDFs inside a ZIP archive. |
| **Watermark & Sign** | Apply centered or tiled text watermarks with configurable font size, opacity, angle, color, and `Page X of Y` footers, or draw a handwritten signature on a canvas pad and click to place it on any page. |
| **Redact & Scrub** | Inspect hidden PDF metadata (`Title`, `Author`, `Subject`, `Creator`, `Producer`, `Keywords`), strip all fields in one click, and drag redaction boxes across sensitive lines for permanent pixel burn-in. |
| **Images to PDF** | Pack PNG, JPEG, or WebP files into a multi-page PDF sized to `A4`, `US Letter`, or `Fit to Image` with configurable margins. |
| **EXIF Scrub & Compress** | Strip camera EXIF/GPS metadata by re-encoding images through Canvas, resize long edges, convert between `WebP`, `JPEG`, and `PNG`, and export individually or as a ZIP. |

---

## Privacy Model

- **Permanent burn-in redaction:** Drawing a black rectangle on top of a PDF vector layer leaves the underlying text selectable in the content stream. Folio rasterizes any page containing redaction boxes at 2× scale through `pdfjs-dist`, paints opaque black rectangles directly over the pixel buffer, and embeds the flattened PNG back into the output PDF while keeping untouched pages vectorized.
- **Strict PDF metadata scrubbing:** Documents are copied into a fresh `PDFDocument` initialized with `updateMetadata: false`, clearing `Title`, `Author`, `Subject`, `Creator`, `Producer`, `Keywords`, and creation/modification timestamps without re-injecting library identifiers.
- **Image EXIF/GPS removal:** Decoding images into an offscreen HTML5 Canvas and re-encoding drops EXIF tags, GPS coordinates, lens serial numbers, and embedded camera thumbnails by construction.
- **Offline PWA support:** `public/sw.js` precaches the static assets and `pdf.worker.min.mjs`, and `vite.config.ts` uses relative paths (`base: './'`) so static builds deploy directly to GitHub Pages or any static host.

---

## Local Development

Requires Node.js 20+.

```bash
git clone https://github.com/MaeSantos/folio.git
cd folio
npm install
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest suite covering PDF merge, split, watermark, sign, redaction, and metadata scrub
npm run lint        # oxlint static checks
npm run build       # Production static bundle in dist/
```

GitHub Pages deployment is preconfigured in [.github/workflows/pages.yml](.github/workflows/pages.yml).

---

## Project Layout

```text
folio/
├── .github/workflows/
│   ├── ci.yml                 # Typecheck, unit tests, lint, and build on push/PR
│   └── pages.yml              # Static GitHub Pages build and deploy
├── assets/
│   ├── banner.png
│   └── app_preview.png
├── public/
│   ├── favicon.svg
│   ├── manifest.webmanifest   # Installable PWA metadata
│   └── sw.js                  # Cache-first offline service worker
├── src/
│   ├── components/
│   │   ├── DropZone.tsx
│   │   ├── ImagePrivacyTool.tsx
│   │   ├── ImagesToPdfTool.tsx
│   │   ├── OrganizeTool.tsx
│   │   ├── RedactScrubTool.tsx
│   │   ├── SignaturePad.tsx
│   │   ├── SplitTool.tsx
│   │   └── WatermarkSignTool.tsx
│   ├── lib/
│   │   ├── download.ts        # Blob and JSZip download helpers
│   │   ├── imageEngine.ts     # Canvas EXIF stripping, resizing, format conversion
│   │   ├── pdfEngine.ts       # Pure pdf-lib document operations
│   │   └── pdfRenderer.ts     # Shared-worker pdfjs-dist rendering & burn-in rasterization
│   ├── styles/
│   │   ├── tokens.css         # Light & dark editorial color variables
│   │   └── app.css            # Vanilla CSS layout and component styles
│   ├── App.tsx
│   └── main.tsx
├── tests/
│   └── pdfEngine.test.ts      # 10 Vitest unit & integration tests
├── index.html
├── package.json
├── vite.config.ts
└── LICENSE
```

---

## License

MIT — see [LICENSE](LICENSE).
