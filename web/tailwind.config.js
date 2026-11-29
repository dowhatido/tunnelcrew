/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F6F8',
        surface: '#FAFBFD',
        recessed: '#EAEFF3',
        ink: {
          primary: '#141B24',
          secondary: '#465260',
          muted: '#6D7A89',
        },
        accent: {
          DEFAULT: '#1D5A96',
          hover: '#164675',
          soft: '#E8F0F8',
        },
        grade: {
          1: '#2A7B5B',
          '1-soft': '#E8F4EE',
          2: '#2B7A8C',
          '2-soft': '#E7F3F6',
          3: '#B57614',
          '3-soft': '#FBF3E2',
          4: '#C75126',
          '4-soft': '#FCECE5',
          5: '#B42C32',
          '5-soft': '#FBE9EA',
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
        panel: '8px',
        control: '6px',
        tag: '4px',
      },
      boxShadow: {
        toolbar: '0 2px 8px rgba(20, 27, 36, 0.06), 0 1px 2px rgba(20, 27, 36, 0.04)',
        modal: '0 16px 40px rgba(20, 27, 36, 0.14), 0 4px 12px rgba(20, 27, 36, 0.06)',
      },
    },
  },
  plugins: [],
};
