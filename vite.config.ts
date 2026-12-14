import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {transform as esbuildTransform} from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const inlineMinifyCache = new Map<string, string>();

async function minifyInlineBlock(code: string, loader: 'css' | 'js'): Promise<string> {
  const key = `${loader}:${code}`;
  const cached = inlineMinifyCache.get(key);
  if (cached !== undefined) return cached;
  const result = await esbuildTransform(code, {
    loader,
    minify: true,
    target: loader === 'js' ? 'es2020' : undefined,
    legalComments: 'none',
  });
  const minified = result.code.trim();
  inlineMinifyCache.set(key, minified);
  return minified;
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'minify-inline-html-assets',
        async transformIndexHtml(html: string): Promise<string> {
          const styleMatches = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
          let out = html;
          for (const match of styleMatches) {
            const raw = match[1];
            if (!raw.trim()) continue;
            const minified = await minifyInlineBlock(raw, 'css');
            out = out.replace(match[0], `<style>${minified}</style>`);
          }
          const scriptMatches = [...out.matchAll(/<script>([\s\S]*?)<\/script>/g)];
          for (const match of scriptMatches) {
            const raw = match[1];
            if (!raw.trim()) continue;
            const minified = await minifyInlineBlock(raw, 'js');
            out = out.replace(match[0], `<script>${minified}</script>`);
          }
          return out;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
