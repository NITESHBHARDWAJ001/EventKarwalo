import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from '@/app/App';
import { isNative } from '@/native';
import { applyTheme, DEFAULT_THEME, watchAppearance } from '@/theme/theme-engine';

applyTheme(DEFAULT_THEME);
watchAppearance();

// Offline support (production builds only: a service worker fights the dev server's hot reload).
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => undefined); });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
