# for-her

An interactive portrait sculpted from `"I love you"` in 60 languages using Vite, React, TypeScript, and Three.js.

## Features
- **Single-draw-call word field**: renders 12,000–15,000 multilingual phrases packed into a `2048×2048` glyph atlas via one `THREE.InstancedMesh`.
- **Click/tap to zoom & inspect**: click any part of the portrait to smoothly zoom into that exact phrase and reveal its native script, language name, and script family.
- **Drag to pan, scroll to zoom**: explore freely while zoomed in, or click `Zoom out` / press `Esc` / click the same word again to return to the full portrait.
- **Background music**: loops `public/assets/bgm.mp3` with a `Sound` / `Muted` toggle.
- **Swap the photo**: pass `?photo=<url>` without rebuilding.

## Development
```bash
npm install
npm run dev
```

## Build & Deploy
Built with `npm run build` (`base: './'`). Automatically deployed to GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`.
