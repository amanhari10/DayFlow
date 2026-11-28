import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './auth/AuthContext';
import { AuthGate } from './components/AuthGate';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <AuthProvider>
      <AuthGate>
        <App />
      </AuthGate>
    </AuthProvider>
    <PwaUpdatePrompt />
  </>
);
