import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { ClerkProvider } from '@clerk/react';
import { lightTheme } from './theme/theme';
import './index.css';
import App from './App.tsx';
import { ClerkAuthProvider } from './auth/clerk';
import { ClerkAccountSettingsProvider } from './account/real';

// Real accounts when a Clerk key is configured; otherwise App falls back to demo auth.
const clerkKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const noNavigate = () => {};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={lightTheme}>
      <CssBaseline />
      {clerkKey ? (
        // The app routes itself (hash routes + its own "where you came from" logic), so
        // Clerk's after-sign-in/out navigations are no-ops instead of full-page reloads.
        <ClerkProvider publishableKey={clerkKey} routerPush={noNavigate} routerReplace={noNavigate}>
          <ClerkAuthProvider>
            <ClerkAccountSettingsProvider>
              <App />
            </ClerkAccountSettingsProvider>
          </ClerkAuthProvider>
        </ClerkProvider>
      ) : (
        <App />
      )}
    </ThemeProvider>
  </StrictMode>,
);
