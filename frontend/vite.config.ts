import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'node:child_process'
import { defineConfig, type Plugin } from 'vite'

// Where the dev server forwards /api and /uploads: this machine's API by default; the API container in
// the Docker development setup (compose.dev.yaml sets VITE_DEV_API_TARGET=http://api:5000). Read by
// the dev server only; it never reaches the browser bundle.
const apiTarget = process.env.VITE_DEV_API_TARGET || 'http://localhost:5000'

// Which build a "Send feedback" message came from: the build day and the commit, such as
// 20261203.ab12cd3 ("local" when the commit is not known, for example a deploy without git).
function appVersion(): string {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  let commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || ''
  if (!commit) {
    try {
      commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    } catch {
      commit = ''
    }
  }
  return `${day}.${/^[0-9a-f]{7,}$/i.test(commit) ? commit.slice(0, 7) : 'local'}`
}

/**
 * Writes register-files.json: every file the register's pages need, so its service worker (public/register-sw.js)
 * can keep them for when the internet drops. The brand's own fonts are in it, in the Latin letters only.
 */
function registerFiles(): Plugin {
  return {
    name: 'zyro-register-files',
    generateBundle(_, bundle) {
      const files = new Set(['/theme-init.js', '/favicon.svg'])
      const add = (name: string) => {
        const chunk = bundle[name]
        if (chunk?.type !== 'chunk' || files.has(`/${name}`)) return
        files.add(`/${name}`)
        chunk.viteMetadata?.importedCss.forEach((css) => files.add(`/${css}`))
        chunk.imports.forEach(add)
      }
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && (item.isEntry || item.moduleIds.some((id) => id.replace(/\\/g, '/').includes('/src/pages/pos/')))) add(name)
        if (item.type === 'asset' && /(plus-jakarta-sans|instrument-serif)-latin-\d.*\.woff2$/.test(name)) files.add(`/${name}`)
      }
      this.emitFile({ type: 'asset', fileName: 'register-files.json', source: JSON.stringify([...files]) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), registerFiles()],
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  server: {
    port: 5173,
    // In the Docker development setup file events do not cross the mount, so the dev server polls.
    watch: process.env.VITE_DEV_POLLING === 'true' ? { usePolling: true, interval: 1000 } : undefined,
    proxy: {
      // Proxying makes the browser see the API as same-origin (localhost:5173), so the
      // httpOnly refresh-token cookie is sent unambiguously on every request; this
      // sidesteps cross-origin cookie edge cases entirely rather than working around them.
      // Found during Phase 1's frontend module: sessions didn't survive a page reload
      // until this was added, even with credentials:'include' and matching CORS config.
      '/api': apiTarget,
      '/uploads': apiTarget,
      // Served by the API (modules/seo), at the site's root as search engines expect; nginx does the same.
      '/robots.txt': { target: apiTarget, rewrite: () => '/api/v1/seo/robots.txt' },
      '/sitemap.xml': { target: apiTarget, rewrite: () => '/api/v1/seo/sitemap.xml' },
    },
  },
})
