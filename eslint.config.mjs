import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'build/**',
      'coverage/**',
      'next-env.d.ts',
      '.claude/**',
      '.agent/**',
      '.agents/**',
      '.superpowers/**',
      '.playwright-mcp/**',
    ],
  },
]

export default config
