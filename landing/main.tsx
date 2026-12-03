/** MACROFASE 08 (D): entrada de la página pública. Aparte de la app: no comparte su arranque, sesión ni service worker. */
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { Landing } from '@/landing/Landing';

createRoot(document.getElementById('root')!).render(<Landing />);
