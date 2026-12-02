/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      colors: {
        canvas: '#F5F7FA',
        surface: '#FFFFFF',
        subtle: '#F8FAFC',
        optical: '#131B29',
        line: '#E2E8F0',
        ink: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#526075',
        },
        accent: {
          DEFAULT: '#2563EB',
          hover: '#1D4ED8',
          soft: '#EFF6FF',
          border: '#BFDBFE',
        },
        grade: {
          1: '#047857',
          '1-soft': '#ECFDF5',
          2: '#0369A1',
          '2-soft': '#F0F9FF',
          3: '#92400E',
          '3-soft': '#FFFBEB',
          4: '#C2410C',
          '4-soft': '#FFF7ED',
          5: '#DC2626',
          '5-soft': '#FEF2F2',
        },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans CJK SC"',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          '"SFMono-Regular"',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      borderRadius: {
        panel: '14px',
        card: '12px',
        control: '8px',
      },
    },
  },
  plugins: [],
};
