/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        papel: '#F6F6F4',
        tinta: { DEFAULT: '#1B1B21', 2: '#2A2A32' },
        apoio: '#62626B',
        suave: '#9A9AA3',
        linha: '#E6E5E1',
        wide: { DEFAULT: '#D0121B', escuro: '#A80E16', claro: '#FDECEC' },
        ok: { DEFAULT: '#12804F', claro: '#E4F4EC' },
        alerta: { DEFAULT: '#A6600A', claro: '#FDF1DE' },
      },
      fontFamily: {
        display: ['Fredoka', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: { bloco: '16px' },
      boxShadow: { bloco: '0 1px 2px rgba(27,27,33,.04), 0 10px 30px -18px rgba(27,27,33,.28)' },
    },
  },
  plugins: [],
};
