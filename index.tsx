import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './i18n';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <React.Suspense
      fallback={
        <div className="flex flex-col justify-center items-center h-screen w-full bg-bg-primary gap-3">
          <div className="w-10 h-10 border-[3px] border-t-brand-primary border-border-primary rounded-full animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">
            Loading Ad Astra Clinical
          </p>
        </div>
      }
    >
      <App />
    </React.Suspense>
  </React.StrictMode>
);

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration skipped (e.g. Electron file://)
    });
  });
}
