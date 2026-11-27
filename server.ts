import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, LATEST_RELEASE_NOTES } from './src/utils/appVersion.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

function computeAppBuildId(isDevVite: boolean): string {
  try {
    if (!isDevVite) {
      const distHtml = path.resolve(__dirname, 'dist', 'index.html');
      if (fs.existsSync(distHtml)) {
        const content = fs.readFileSync(distHtml);
        const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
        return `${APP_VERSION}-${hash}`;
      }
    } else {
      const srcRoot = path.resolve(__dirname, 'src');
      let latestMtime = 0;
      const scanDir = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            scanDir(full);
          } else {
            const st = fs.statSync(full);
            if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
          }
        }
      };
      if (fs.existsSync(srcRoot)) scanDir(srcRoot);
      const indexFile = path.resolve(__dirname, 'index.html');
      if (fs.existsSync(indexFile)) {
        const st = fs.statSync(indexFile);
        if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
      }
      return `${APP_VERSION}-${Math.floor(latestMtime)}`;
    }
  } catch {
    // Fallback to static version string
  }
  return APP_VERSION;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const isDevVite = process.env.NODE_ENV !== 'production';
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  // Hardened security headers compatible with Firebase Auth Google Sign-In popup
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()'
    );
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      persistence: 'firestore',
      version: APP_VERSION,
    });
  });

  app.get('/api/version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      version: APP_VERSION,
      buildId: computeAppBuildId(isDevVite),
      title: LATEST_RELEASE_NOTES.title,
      highlights: LATEST_RELEASE_NOTES.highlights,
    });
  });

  const server = http.createServer(app);

  if (isDevVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !hmrDisabled,
        ws: { server, path: '/vite-hmr' },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-store');
          }
        },
      })
    );
    app.get('/assets/*', (_req, res) => {
      res.status(404).end();
    });
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ordini IPC server active on http://0.0.0.0:${PORT} (persistence: Cloud Firestore)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
