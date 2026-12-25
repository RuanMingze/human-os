import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  // 相对 base：产物既能在站点根（本地 preview）跑，也能在 GitHub Pages 的 /<repo>/ 子路径下跑。
  // 代价是单页应用不能再依赖根绝对路径做路由，本项目只有一层 index.html，满足条件。
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-compat']
        }
      }
    }
  },
  worker: {
    format: 'es'
  }
});
