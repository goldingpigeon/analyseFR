import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/saira/wdth.css';
import './index.css';
import App from './App';
import { LEGAL, legalPage, LegalPage } from './components/LegalPages';

const page = legalPage();
if (page) document.title = `${LEGAL[page]} · analyseFR`;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {page ? <LegalPage id={page} /> : <App />}
  </React.StrictMode>,
);
