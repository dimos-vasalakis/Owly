import React from 'react';
import ReactDOM from 'react-dom/client';

import '@fontsource-variable/geist';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/space-mono/700.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import './styles/v2.css';
import './styles/case.css';
import './workspace.css';
import './landing.css';

import { App } from './App.tsx';

if (import.meta.env.DEV && new URLSearchParams(location.search).has('axe')) {
  void import('./dev/axe.ts');
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
