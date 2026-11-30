import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        xuan: '#F7F4EC',
        'xuan-card': '#FFFDF8',
        sumi: '#1A1918',
        'sumi-ebony': '#141312',
        'sumi-muted': '#5C5852',
        cinnabar: '#B22222',
        'cinnabar-dark': '#8E1919',
        brass: '#C59B27',
        jade: '#2D6A4F',
        inkborder: '#E2DDD2',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        serif: ['var(--font-newsreader)', 'Georgia', 'serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
