import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {loadPrefs} from './storage/localStore';

// Apply the saved theme before first paint to avoid a light/dark flash
document.documentElement.dataset.theme = loadPrefs().theme;

createRoot(document.getElementById('root')!).render(<App />);
