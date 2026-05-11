import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          '"SF Pro Text"',
          '"Segoe UI"',
          'sans-serif',
        ],
        display: [
          '"SF Pro Display"',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
      colors: {
        bg: '#fafaf9',
        fg: '#0a0a0a',
        muted: '#6b6b6b',
        line: '#e7e5e4',
        card: '#ffffff',
        accent: {
          DEFAULT: '#4f46e5',
          soft: '#eef2ff',
        },
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};

export default config;
