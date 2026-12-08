/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#050807',
        emerald: { 450: '#18c58d' },
        lime: { 450: '#9adf28' },
      },
      fontFamily: {
        sans: ['DM Sans', 'ui-sans-serif', 'system-ui'],
        display: ['Space Grotesk', 'DM Sans', 'sans-serif'],
      },
      boxShadow: {
        glass: 'inset 0 1px 1px rgba(255,255,255,.25), 0 20px 50px rgba(0,0,0,.55)',
        glow: '0 0 28px rgba(16,185,129,.22)',
      },
    },
  },
  plugins: [],
};
