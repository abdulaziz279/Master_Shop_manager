import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Clear any 404 redirect guard after a successful load on GitHub Pages
try {
  sessionStorage.removeItem('msm_404_redirect');
} catch {
  // Ignore storage restrictions
}

// Register service worker for offline functionality
try {
  registerSW({
    immediate: true,
    onRegisterError(err) {
      console.warn('Service worker registration skipped:', err);
    },
  });
} catch (err) {
  console.warn('Service worker unavailable:', err);
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
