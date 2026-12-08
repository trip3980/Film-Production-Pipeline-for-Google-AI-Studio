// SPDX-License-Identifier: Apache-2.0
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { StudioErrorBoundary } from './components/StudioErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StudioErrorBoundary>
    <App />
  </StudioErrorBoundary>,
);
