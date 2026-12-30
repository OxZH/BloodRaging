import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { loadSavedGeometry } from './data/mapOverrides';
import { useStore } from './store/gameStore';
import App from './App';

loadSavedGeometry();

// Handy for manual debugging in the browser console during development.
if (import.meta.env.DEV) (window as unknown as { __br: unknown }).__br = { useStore };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
