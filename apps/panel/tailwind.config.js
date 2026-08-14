/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Superfícies em escala, não em nomes soltos: 0 é o fundo da sala,
        // 3 é o cartão que precisa flutuar.
        surface: {
          0: '#0a0b0d',
          1: '#101216',
          2: '#161920',
          3: '#1d212a',
        },
        line: {
          DEFAULT: '#242932',
          strong: '#333a47',
        },
        ink: {
          DEFAULT: '#e8eaed',
          muted: '#98a0ae',
          faint: '#5f6775',
        },
        // Um acento só. Lima elétrica: energia de academia sem virar néon.
        accent: {
          DEFAULT: '#c7f94a',
          dim: '#9fc93a',
          ghost: 'rgba(199, 249, 74, 0.12)',
        },
        // Semânticos de operação: verde = em dia, âmbar = vence, vermelho =
        // vencido. Nunca use vermelho em dado de saúde (§7.2 do briefing).
        ok: '#3ddc97',
        warn: '#ffc857',
        danger: '#ff6b6b',
        info: '#5ac8fa',
      },
      fontFamily: {
        sans: ['Inter var', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.02em' }],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.6)',
        pop: '0 24px 64px -24px rgba(0,0,0,0.85)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.25s cubic-bezier(0.22,1,0.36,1) both',
      },
    },
  },
  plugins: [],
}
