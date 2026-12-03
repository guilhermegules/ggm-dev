// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://astro.build/config
export default defineConfig({
  site: process.env.SITE_URL || 'https://ggm-dev-blog.web.app',
  output: 'static',
  integrations: [mdx(), sitemap(), react()],
  vite: {
    resolve: {
      alias: {
        '@components': path.resolve(__dirname, 'src/components'),
        '@content': path.resolve(__dirname, 'src/content'),
        '@layouts': path.resolve(__dirname, 'src/layouts'),
        '@pages': path.resolve(__dirname, 'src/pages'),
      },
    },
    plugins: [tailwindcss()],
    server: {
      proxy: {
        '/api/posts': {
          target: 'http://127.0.0.1:5001/ggm-dev-blog/southamerica-east1/getPosts',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/posts/, ''),
        },
      },
    },
  },
});