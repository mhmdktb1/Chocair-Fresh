import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { ThemeProvider } from './context/ThemeContext';
import { CartProvider } from './context/CartContext';
import { FavoritesProvider } from './context/FavoritesContext';
import { AdminProvider } from './context/AdminContext';
import { CMSProvider } from './context/CMSContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import Home from './pages/Home';
import Shop from './pages/Shop';
import Loading from './components/common/Loading';
import BottomNav from './components/layout/BottomNav';
import FloatingContact from './components/common/FloatingContact';
import { Seo } from './seo/useSeo';
import { privateSeo } from './seo/pageSeo';
import { prefetchCatalog } from './utils/resourceStore';

// Scroll window to top on route navigation
function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant'
    });
  }, [pathname]);

  return null;
}

function GlobalStoreOverlays() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin/accounts')) return null;
  return (
    <>
      <FloatingContact />
      <BottomNav />
    </>
  );
}

// Storefront entry pages (Home, Shop) ship in the main bundle; everything else is split
// so shoppers don't download the admin dashboard, maps and Firebase up front.
const CHUNK_RELOAD_KEY = 'cf_chunk_reload';

// After a redeploy, an open tab may request chunk files that no longer exist.
// Reload once to pick up the new build instead of showing an error screen.
const withReload = (loader) => () =>
  loader()
    .then((mod) => {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      return mod;
    })
    .catch((err) => {
      if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    });

const importProductDetails = () => import('./pages/ProductDetails');
const importCart = () => import('./pages/Cart');
const importCheckout = () => import('./pages/Checkout');

const ProductDetails = lazy(withReload(importProductDetails));
const Cart = lazy(withReload(importCart));
const Checkout = lazy(withReload(importCheckout));
const Login = lazy(withReload(() => import('./pages/Login')));
const Profile = lazy(withReload(() => import('./pages/Profile')));
const AdminDashboard = lazy(withReload(() => import('./pages/admin/AdminDashboard')));
const AccountingApp = lazy(withReload(() => import('./modules/accounting/pages/AccountingApp')));
const About = lazy(withReload(() => import('./pages/About')));
const Contact = lazy(withReload(() => import('./pages/Contact')));
const NotFound = lazy(withReload(() => import('./pages/NotFound')));

// Private / utility screens: "noindex, follow" so they never compete with real pages in search.
const PrivatePage = ({ title, children }) => (
  <>
    <Seo {...privateSeo(title)} />
    {children}
  </>
);

function AccountingAdminGate() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) navigate('/login', { replace: true });
    else if (!isAdmin) navigate('/', { replace: true });
  }, [user, isAdmin, navigate]);

  if (!user || !isAdmin) return <Loading text="Verifying administrator access..." />;
  return <AccountingApp />;
}

function AccountingRoute() {
  return (
    <AuthProvider>
      <AccountingAdminGate />
    </AuthProvider>
  );
}

// Warm the most likely next pages once the browser is idle so navigation stays instant.
const usePrefetchRoutes = () => {
  useEffect(() => {
    const prefetch = () => {
      [importProductDetails, importCart, importCheckout].forEach((load) => load().catch(() => {}));
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(prefetch, 2500);
    return () => clearTimeout(id);
  }, []);
};

function StorefrontRoutes() {
  usePrefetchRoutes();
  useEffect(() => {
    prefetchCatalog();
  }, []);
  return (
    <AuthProvider>
      <AdminProvider>
        <CMSProvider>
          <CartProvider>
            <FavoritesProvider>
              <Suspense fallback={<Loading />}>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/shop/:categorySlug?" element={<Shop />} />
                  <Route path="/category/:categorySlug" element={<Shop />} />
                  <Route path="/product/:id" element={<ProductDetails />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/cart" element={<PrivatePage title="Your Cart"><Cart /></PrivatePage>} />
                  <Route path="/checkout" element={<PrivatePage title="Checkout"><Checkout /></PrivatePage>} />
                  <Route path="/login" element={<PrivatePage title="Sign In"><Login /></PrivatePage>} />
                  <Route path="/profile" element={<PrivatePage title="My Account"><Profile /></PrivatePage>} />
                  <Route path="/loading" element={<PrivatePage title="Loading"><Loading /></PrivatePage>} />
                  <Route path="/admin/*" element={<PrivatePage title="Admin"><AdminDashboard /></PrivatePage>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
              <GlobalStoreOverlays />
            </FavoritesProvider>
          </CartProvider>
        </CMSProvider>
      </AdminProvider>
    </AuthProvider>
  );
}

function App() {
  return (
    <ThemeProvider>
      <Router>
        <ScrollToTop />
        <ToastContainer position="top-right" autoClose={3000} />
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/admin/accounts/*" element={<PrivatePage title="Accounting"><AccountingRoute /></PrivatePage>} />
            <Route path="*" element={<StorefrontRoutes />} />
          </Routes>
        </Suspense>
      </Router>
    </ThemeProvider>
  );
}

export default App;
