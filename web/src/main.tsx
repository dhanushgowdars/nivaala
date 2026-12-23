import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles/tokens.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(<App />);
// Safari does not focus a button that is clicked, so a closed dialog would have nowhere to give focus back to.
document.addEventListener('click', e => { const button = (e.target as Element).closest?.('button'); if (button && !button.contains(document.activeElement)) button.focus({ preventScroll: true }); }, true);
