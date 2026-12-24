import { useEffect, useState } from 'react';
import ProductScope from '../design-system/product/ProductScope.jsx';
import AirConditionerControl from '../product/screens/AirConditionerControl/AirConditionerControl.jsx';
import Dashboard from '../product/screens/Dashboard/Dashboard.jsx';
import LightingControl from '../product/screens/LightingControl/LightingControl.jsx';
import RefrigeratorControl from '../product/screens/RefrigeratorControl/RefrigeratorControl.jsx';
import SmartCurtainControl from '../product/screens/SmartCurtainControl/SmartCurtainControl.jsx';
import SpeakerControl from '../product/screens/SpeakerControl/SpeakerControl.jsx';
import WasherControl from '../product/screens/WasherControl/WasherControl.jsx';
import FloatingConcept from './pages/FloatingConcept.jsx';
import { LabPage, StoryPage, SystemPage } from './pages/PortfolioPages.jsx';

const knownPages = new Set([
  'home', 'system', 'story', 'lab', 'playground',
  'dashboard', 'lighting', 'curtain', 'airconditioner',
  'speaker', 'washer', 'refrigerator',
]);

function readPage() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('spec') || params.get('preview') === 'local') return 'lab';
  const page = new URLSearchParams(window.location.search).get('page');
  return knownPages.has(page) ? page : 'home';
}

function App() {
  const [page, setPage] = useState(readPage);
  const [locale, setLocale] = useState('ko');

  useEffect(() => {
    const onPopState = () => setPage(readPage());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [locale, page]);

  function navigate(nextPage) {
    const safePage = knownPages.has(nextPage) ? nextPage : 'home';
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('concept', 'floating');
    if (safePage !== 'home') url.searchParams.set('page', safePage);
    window.history.pushState({ page: safePage }, '', url);
    setPage(safePage);
  }

  const shared = { locale, onNavigate: navigate, onLocaleChange: setLocale };
  let content;
  if (page === 'system') content = <SystemPage {...shared}/>;
  else if (page === 'story') content = <StoryPage {...shared}/>;
  else if (page === 'lab' || page === 'playground') content = <LabPage {...shared}/>;
  else if (page === 'dashboard') content = <ProductScope><Dashboard onNavigate={navigate}/></ProductScope>;
  else if (page === 'lighting') content = <ProductScope><LightingControl onNavigate={navigate}/></ProductScope>;
  else if (page === 'curtain') content = <ProductScope><SmartCurtainControl onNavigate={navigate}/></ProductScope>;
  else if (page === 'airconditioner') content = <ProductScope><AirConditionerControl onNavigate={navigate}/></ProductScope>;
  else if (page === 'speaker') content = <ProductScope><SpeakerControl onNavigate={navigate}/></ProductScope>;
  else if (page === 'washer') content = <ProductScope><WasherControl onNavigate={navigate}/></ProductScope>;
  else if (page === 'refrigerator') content = <ProductScope><RefrigeratorControl onNavigate={navigate}/></ProductScope>;
  else content = <FloatingConcept {...shared}/>;

  return <div className="site-system" data-design-system="site">{content}</div>;
}

export default App;
