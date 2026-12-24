/**
 * Deterministic 1080×1920 @ 30fps MP4 exporter for "for-her".
 * Usage: npm run record
 *
 * Launches a local static server for dist/ (or Vite preview), opens Playwright
 * at 1080×1920, steps window.__forHer.renderAt(t) for 15.5s (465 frames),
 * writes PNGs, and muxes them with public/assets/bgm.mp3 via ffmpeg into out.mp4.
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(process.cwd());
const FRAMES_DIR = path.join(ROOT, '.render_frames');
const OUTPUT_MP4 = path.join(ROOT, 'out.mp4');
const AUDIO_PATH = path.join(ROOT, 'public', 'assets', 'bgm.mp3');
const FPS = 30;
const DURATION = 15.5;
const TOTAL_FRAMES = Math.round(DURATION * FPS);
const PORT = 4179;

function findFfmpeg() {
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {
    // Fallback to Python imageio_ffmpeg if installed
    try {
      const pyPath = execSync('python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"', {
        encoding: 'utf8',
      }).trim();
      if (pyPath && fs.existsSync(pyPath)) return pyPath;
    } catch {
      // ignore
    }
  }
  throw new Error('ffmpeg not found. Install ffmpeg or `pip install imageio-ffmpeg`.');
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      return require('playwright');
    } catch {
      throw new Error('Playwright is not installed. Run `npm i -D playwright && npx playwright install chromium`.');
    }
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const ffmpeg = findFfmpeg();
  const { chromium } = await loadPlaywright();

  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  console.log('[record] Building project...');
  execSync('npm run build', { stdio: 'inherit', cwd: ROOT });

  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    shell: true,
    stdio: 'ignore',
  });

  const url = `http://127.0.0.1:${PORT}/?capture=1&t=0`;
  try {
    await waitForServer(url);
    console.log(`[record] Capturing ${TOTAL_FRAMES} frames at 1080x1920 @ ${FPS}fps...`);

    const browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__forHer && window.__forHer.getInfo().ready), {
      timeout: 30000,
    });

    for (let i = 0; i < TOTAL_FRAMES; i++) {
      const t = i / FPS;
      await page.evaluate((time) => window.__forHer.renderAt(time), t);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const outPath = path.join(FRAMES_DIR, `frame_${String(i).padStart(5, '0')}.png`);
      await page.screenshot({ path: outPath });
      if ((i + 1) % 30 === 0 || i === TOTAL_FRAMES - 1) {
        console.log(`[record] Frame ${i + 1}/${TOTAL_FRAMES} (t=${t.toFixed(2)}s)`);
      }
    }

    await browser.close();
  } finally {
    server.kill();
  }

  console.log('[record] Encoding out.mp4 with ffmpeg...');
  const hasAudio = fs.existsSync(AUDIO_PATH);
  const args = ['-y', '-framerate', String(FPS), '-i', path.join(FRAMES_DIR, 'frame_%05d.png')];
  if (hasAudio) {
    args.push('-i', AUDIO_PATH, '-c:a', 'aac', '-b:a', '192k', '-shortest');
  }
  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', OUTPUT_MP4);

  await new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, args, { stdio: 'inherit' });
    proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
  });

  console.log(`[record] Done -> ${OUTPUT_MP4}`);
}

main().catch((err) => {
  console.error('[record] Failed:', err.message);
  process.exit(1);
});
