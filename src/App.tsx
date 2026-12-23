
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter as Router, Link, Routes, Route, useLocation, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import ErrorBoundary from '@/components/ErrorBoundary';
import Home from './pages/Home';
import { getRegionByCode } from '@/config/regions';
import { safeStorageGetItem } from '@/lib/safe-storage';
import { TOUR_SEEN_STORAGE_KEY } from '@/lib/onboarding';

const ComparisonPage = lazy(() => import('./pages/ComparisonPage'));
const Index = lazy(() => import('./pages/Index'));
const FaqPage = lazy(() => import('./pages/FaqPage'));
const NotFound = lazy(() => import('./pages/NotFound'));
const ImpressumPage = lazy(() => import('./pages/ImpressumPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const OnboardingTour = lazy(() => import('@/components/OnboardingTour'));
// Messages raised before it is there are kept in the toast state and shown then.
const Toaster = lazy(() => import('@/components/ui/toaster').then((module) => ({ default: module.Toaster })));

const SITE_ORIGIN = 'https://eepa.topsrek.top';

/** Keeps <link rel="canonical"> pointing at the current route (index.html ships the home URL). */
const CanonicalLink = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (link) link.href = `${SITE_ORIGIN}${pathname}`;
  }, [pathname]);

  return null;
};

const RegionRoute = () => {
  const { regionCode } = useParams();
  const region = getRegionByCode(regionCode);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [regionCode]);

  if (!region) {
    return <NotFound />;
  }

  return (
    <>
      <Index key={region.code} region={region} />
      {/* Don't even download the tour chunk once it has been seen. */}
      {!safeStorageGetItem(TOUR_SEEN_STORAGE_KEY) && <Suspense fallback={null}><OnboardingTour /></Suspense>}
    </>
  );
};

const CHUNK_LOAD_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .* failed/i;

const handleRouteError = (error: Error) => {
  if (CHUNK_LOAD_ERROR_RE.test(error.message)) window.dispatchEvent(new Event('eepa:importError'));
};

/** Keeps a crashed or missing page from taking the app down; navigating away clears the error. */
const RouteBoundary = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary
      resetKey={pathname}
      onError={handleRouteError}
      fallback={
        <p role="alert" className="p-6">
          Diese Seite konnte nicht geladen werden. <a className="underline" href={window.location.href}>Seite neu laden</a>
          {' '}oder <Link className="underline" to="/">zur Startseite</Link>
        </p>
      }
    >
      {children}
    </ErrorBoundary>
  );
};

/** Shown while a page's chunk loads. */
const PageLoading = () => (
  <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
    <Loader2 className="h-8 w-8 animate-spin" />
    <span>Seite wird geladen…</span>
  </div>
);

function App() {
  return (
    <Router>
      <CanonicalLink />
      <RouteBoundary>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/compare" element={<ComparisonPage />} />
            <Route path="/impressum" element={<ImpressumPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/:regionCode" element={<RegionRoute />} />
            <Route path="/:regionCode/faqs" element={<FaqPage />} />
            <Route path="/:regionCode/impressum" element={<ImpressumPage />} />
            <Route path="/:regionCode/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </RouteBoundary>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}><Toaster /></Suspense>
      </ErrorBoundary>
    </Router>
  );
}

export default App;
