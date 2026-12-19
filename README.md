<div align="center">

<br />

<img src="app/icon.svg" alt="Crossfade" width="72" height="72" />

# Crossfade

**A TIDAL upload formatter, audio quality control suite, and release workflow dashboard for RED.**

<p>
  <img src="https://img.shields.io/badge/Next.js-16-18181B?style=flat-square&labelColor=F4F4F5" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-8B5CF6?style=flat-square&labelColor=F5F3FF" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Docker-Multi--Stage-18181B?style=flat-square&labelColor=F4F4F5" alt="Docker Multi-Stage" />
  <img src="https://img.shields.io/badge/Audio-FFmpeg_%2B_SoX-6D28D9?style=flat-square&labelColor=F5F3FF" alt="FFmpeg + SoX" />
  <img src="https://img.shields.io/badge/Tooling-mkbrr_%2B_Salmon-8B5CF6?style=flat-square&labelColor=F5F3FF" alt="mkbrr + Salmon" />
</p>

<p>
  <a href="#features">Features</a> &nbsp;·&nbsp;
  <a href="#interface">Interface</a> &nbsp;·&nbsp;
  <a href="#workflow">Workflow</a> &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#configuration">Configuration</a> &nbsp;·&nbsp;
  <a href="#userscript">Userscript</a> &nbsp;·&nbsp;
  <a href="#local-development">Local Development</a>
</p>

<br />

<img src="assets/img/home.png" alt="Crossfade Dashboard Preview" width="880" />

</div>

<br />

Crossfade watches your incoming FLAC albums and guides every release from raw download to seeded upload. It validates audio integrity, generates spectrograms, sanitizes filenames, builds `.torrent` files, uploads cover artwork, injects and rechecks torrents in **qBittorrent**, and exports **RED-ready JSON metadata** for one-click form importing—all from a single self-hosted dashboard.

---

## Features

- **Automated Pre-Flight Quality Control** — Runs `ffmpeg` corruption checks on every FLAC, detects MQA syncwords and 24-bit upconversions via [`smoked-salmon`](https://github.com/smokin-salmon/smoked-salmon), flags mixed bit depths or sample rates, and renders mono or stereo spectrograms using [`SoX`](https://github.com/rbouqueau/SoX).
- **Guided 7-Step & Auto 1–5 Release Pipeline** — Walk through sanitizing filenames, creating `.torrent` files with [`mkbrr`](https://github.com/autobrr/mkbrr), copying to your seed directory, uploading cover art to RED's image host, injecting and monitoring qBittorrent rechecks, generating the RED JSON template, and resuming seeding—or kick off steps 1–5 automatically.
- **Built-in Audio Preview & Spectrogram Viewer** — Stream tracks directly in the browser with HTTP range-request scrubbing alongside a full-album spectrogram inspection modal and per-track spectrogram previews.
- **Long-Filename Detection & Batch Renamer** — Automatically flags paths exceeding the 179-character limit and offers one-click bracket removal, parenthesis removal, combined cleanup, or smart truncation.
- **Integrated TIDAL Search** — Query the TIDAL catalog by region with quality badges (`HI-RES`, `LOSSLESS`, `MQA`, `ATMOS`, `360RA`), sorting, quality filtering, and one-click link/artist copying.
- **Lean Multi-Stage Docker Image** — Builds Next.js `standalone` output in a multi-stage `Dockerfile` and ships a minimal non-root runner bundling `node`, `ffmpeg`, `sox`, `mkbrr`, and `salmon`.

---

## Interface

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="assets/img/workflow.png">
        <img src="assets/img/workflow.png" alt="Crossfade Album Workspace and Release Pipeline" width="100%" />
      </a>
      <br />
      <strong>Album Workspace &amp; Release Pipeline</strong><br />
      <sub>Metadata inspection, audio preview, pre-flight checks &amp; 7-step workflow</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="assets/img/spectrogram.png">
        <img src="assets/img/spectrogram.png" alt="Crossfade Spectrogram Inspector" width="100%" />
      </a>
      <br />
      <strong>Spectrogram Inspector</strong><br />
      <sub>Full-album SoX spectrogram review prior to packaging</sub>
    </td>
  </tr>
</table>

---

## Workflow

Every album placed in the watch folder moves through pre-flight verification, packaging, client injection, and RED metadata export:

```mermaid
flowchart LR
  Watch["Watch Folder (FLAC)"] --> QC["Pre-Flight QC (ffmpeg · salmon · SoX)"]
  QC --> Steps["Steps 1–5 (Sanitize · mkbrr · Copy · Cover · Inject)"]
  Steps --> Recheck["qBittorrent Recheck (100%)"]
  Recheck --> Template["Step 6: RED JSON Template"]
  Template --> Upload["RED Upload (userscript.js)"]
  Upload --> Resume["Step 7: Resume Seeding"]
```

---

## Quick Start

1. **Configure [`docker-compose.yml`](docker-compose.yml)** — Copy [`docker-compose.yml`](docker-compose.yml) to your host and update the `environment` values and `volumes` mounts.
2. **Configure your `mkbrr` `red` preset** — Add your `red` preset to `./config/mkbrr/presets.yaml` (see the [mkbrr presets docs](https://mkbrr.com/features/presets)).
3. **Start Crossfade**:

   ```bash
   docker compose up -d
   ```

   Open `http://localhost:3000` in your browser. The container includes a built-in `HEALTHCHECK` against `/api/system/check-tools`.

> [!TIP]
> All environment variables are read at runtime—after changing values in [`docker-compose.yml`](docker-compose.yml), apply them with `docker compose up -d` (no image rebuild required). If a secret contains literal `$` characters, escape each `$` as `$$` so Compose does not interpolate it.

<details>
<summary><strong>Build the image yourself (optional)</strong></summary>

Clone the repository, replace `image:` with `build: .` in [`docker-compose.yml`](docker-compose.yml), and build locally:

```bash
git clone https://github.com/anon28410/crossfade.git
cd crossfade
docker compose up -d --build
```

</details>

---

## Configuration

For Docker deployments, configure variables under `environment:` in [`docker-compose.yml`](docker-compose.yml) and map your host media directories via `volumes:` (`WATCH_DIR` and `OUTPUT_DIR` are already set to `/data/watch` and `/data/output` inside the image). For local development, copy [`.example.env.local`](.example.env.local) to `.env.local`:

| Variable                     | Default                                        | Description                                                                                |
| ---------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `RED_IMAGE_API_KEY`          | —                                              | RED API key with torrent permissions enabled (used for cover art uploads)                  |
| `QUI_CLIENT_PROXY`           | —                                              | [QUI](https://github.com/autobrr/qui) qBittorrent proxy base URL                           |
| `TIDAL_CLIENT_ID`            | —                                              | TIDAL API client ID for the integrated search view                                         |
| `TIDAL_CLIENT_SECRET`        | —                                              | TIDAL API client secret for the integrated search view                                     |
| `GENERATE_MONO_SPECTROGRAMS` | `true`                                         | Set to `false` to render stereo spectrograms instead of mono                               |
| `DELETE_GENERATED_TORRENTS`  | `true`                                         | Also delete matching `.torrent` files when deleting an album                               |
| `SHOW_SYSTEM_LOG`            | `false`                                        | Display the collapsible system debug log in the UI                                         |
| `DELETE_HOLD_TIME_MS`        | `500`                                          | Hold duration in milliseconds before the delete button triggers                            |
| `SHOW_TRACK_BITRATE`         | `false`                                        | Show individual track bitrates in the tracklist                                            |
| `WATCH_DIR`                  | `/data/watch` _(Docker)_ / `./watch` _(local)_ | Input directory scanned for incoming albums _(local dev only; use volume mount in Docker)_ |
| `OUTPUT_DIR`                 | `/data/output` _(Docker)_                      | Destination directory for seeding copies _(local dev only; use volume mount in Docker)_    |

---

## Userscript

Crossfade includes a companion userscript at [`userscript.js`](userscript.js) for importing exported JSON templates straight into RED's upload form (supports both file upload and clipboard paste, alongside NWCD/OPS JSON files):

1. Install a userscript manager such as Tampermonkey or Violentmonkey.
2. Create a new script and paste the contents of [`userscript.js`](userscript.js).
3. In Crossfade, run **Step 6: Copy Template**, then click **Paste JSON** on the RED upload form.

---

## Local Development

Ensure the following CLI tools are installed and available on your `PATH` (with a configured `red` preset for `mkbrr`):

- [mkbrr](https://github.com/autobrr/mkbrr)
- [SoX](https://github.com/rbouqueau/SoX)
- [smoked-salmon](https://github.com/smokin-salmon/smoked-salmon)
- [ffmpeg](https://ffmpeg.org/)

Install dependencies and run the development server:

```bash
cp .example.env.local .env.local
npm install
npm run dev
```

For a local production build:

```bash
npm run build
npm run start
```

<details>
<summary><strong>Tech Stack &amp; Project Structure</strong></summary>

- **Framework & UI:** Next.js 16 (App Router, `output: "standalone"`), React 19, Tailwind CSS v4, Radix UI, `motion`, `lucide-react`
- **Media & Torrent Tooling:** `music-metadata`, `parse-torrent`, `ffmpeg`, `sox`, `mkbrr`, `smoked-salmon`
- **Integrations:** qBittorrent (via QUI proxy), RED Image Host API, TIDAL OpenAPI v2

```text
.
├── .github/
│   └── workflows/
│       └── docker.yml      # Multi-arch GHCR build & push workflow
├── app/
│   ├── api/                # Analysis, audio streaming, QC checks, torrent, qBittorrent, TIDAL
│   ├── globals.css         # Tailwind v4 theme variables
│   ├── icon.svg            # App logo and favicon
│   ├── layout.tsx          # Root layout wrapped in ToolChecker
│   └── page.tsx            # Entry point rendering Dashboard
├── components/
│   ├── ui/                 # Reusable Radix/Tailwind UI primitives
│   ├── album-selector.tsx  # Watch folder album grid
│   ├── album-view.tsx      # Tracklist, audio preview, pre-flight QC & 7-step workflow
│   ├── dashboard.tsx       # Main shell, polling & view switcher
│   ├── rename-dialog.tsx   # Long-filename batch rename modal
│   ├── status-log.tsx      # Optional system log panel
│   ├── tidal-search.tsx    # Integrated TIDAL search view
│   └── tool-checker.tsx    # Startup CLI prerequisite verification gate
├── lib/
│   ├── config.ts           # Runtime UI configuration helper
│   ├── qbittorrent.ts      # qBittorrent/QUI proxy API client
│   ├── tool-check.ts       # CLI dependency and mkbrr preset checker
│   └── utils/              # Audio metadata, quality analysis, file ops, path & name helpers
├── types/                  # Shared TypeScript interfaces
├── userscript.js           # RED upload form JSON importer
├── Dockerfile              # Multi-stage build (deps, builder, mkbrr, salmon, runner)
└── docker-compose.yml      # Production Compose deployment
```

</details>
