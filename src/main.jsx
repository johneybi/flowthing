import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './design-system/foundations/primitives.css';
import './design-system/site/tokens.css';
import './index.css';
import App from './site/SiteApp.jsx';

const ConnectedApp = lazy(() => import('./product/ConnectedApp.jsx'));
const DemoApp = lazy(() => import('./product/DemoApp.jsx'));
const SpecPreview = lazy(() => import('./product/assembly/SpecPreview.jsx'));
const parameters = new URLSearchParams(window.location.search);
const connectedMode = parameters.get('app') === 'home-assistant' || parameters.get('auth_callback') === '1';
const filePreview = parameters.get('preview') === 'local' || parameters.has('spec');
const content = filePreview ? <SpecPreview /> : connectedMode ? <ConnectedApp /> : parameters.get('app') === 'demo' ? <DemoApp /> : <App />;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Suspense fallback={<p role="status">화면을 불러오고 있습니다…</p>}>
      {content}
    </Suspense>
  </StrictMode>,
);
