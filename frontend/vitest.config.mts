import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    // A suíte precisa rodar em qualquer máquina e no CI, sem depender de
    // variáveis reais do Supabase. Valores fictícios: nenhum teste deve
    // falar com o projeto de produção.
    env: {
      VITE_SUPABASE_URL: 'https://exemplo.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'chave-publica-de-teste',
    },
  },
});
