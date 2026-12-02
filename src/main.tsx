import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applyDockLook, readDockLook } from './lib/dock-look';
import { installSquish } from './lib/squish';
import { watchAppUpdates } from './lib/updates';

applyDockLook(readDockLook());
installSquish();
watchAppUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
