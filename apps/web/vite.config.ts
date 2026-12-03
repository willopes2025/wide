import react from '@vitejs/plugin-react-swc';
import { defineConfig } from 'vite';

// Arquivos em /hub-assets para não esbarrar nas páginas estáticas que já existem em clientes.wideic.com.
export default defineConfig({
  plugins: [react()],
  build: { assetsDir: 'hub-assets' },
  server: { port: 5191, proxy: { '/v1': 'http://localhost:3000' } },
});
