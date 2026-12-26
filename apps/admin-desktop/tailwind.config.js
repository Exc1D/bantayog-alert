/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Every text colour below reads at 4.5:1 or better on `panel`.
      colors: {
        base: '#0a0d13',
        panel: '#121722',
        raised: '#1c2331',
        line: '#2b3446',
        ink: '#f4f7fb',
        soft: '#c0cad9',
        quiet: '#93a0b5',
        alarm: '#ff7a70',
        warn: '#ffb84d',
        good: '#5ddb8b',
        info: '#7fb2ff',
        act: '#2563eb',
        stop: '#c62828',
      },
    },
  },
  plugins: [],
}
