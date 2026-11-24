import React from 'react';
import ReactDOM from 'react-dom/client';

// html5-qrcode internally calls video.play() but doesn't catch the AbortError
// the browser throws when the video element is removed during scanner stop/restart
// (React StrictMode double-invoke, page refresh, navigation).
// Patch play() at the source so the rejection is always handled and never
// reaches React's dev overlay as an unhandled rejection.
const _origVideoPlay = HTMLVideoElement.prototype.play;
HTMLVideoElement.prototype.play = function () {
  return _origVideoPlay.apply(this, arguments).catch((err) => {
    if (err?.name === 'AbortError') return; // expected — video removed mid-play
    throw err;
  });
};

// Belt-and-suspenders: also suppress via unhandledrejection in case any other
// media element or third-party lib throws the same AbortError pattern.
window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason?.message ?? '';
  if (e.reason?.name === 'AbortError' || msg.includes('play()') || msg.includes('interrupted')) {
    e.preventDefault();
  }
}, true);
import { QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { queryClient } from './lib/query/client';
window.__qc = queryClient; // TEMP debug hook, remove after investigation
import { LocaleProvider } from './context/LocaleContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { ContactModalProvider } from './context/ContactModalContext';
import { LocationProvider } from './context/LocationContext';
import ErrorBoundary from './components/ErrorBoundary';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <LocaleProvider>
            <AuthProvider>
              <ContactModalProvider>
                {/* Module A — shared Area/Place/Nearby/Delivery state, read by
                    Header's persistent location bar and every location-driven
                    page (Home, Dashboard, Locations). Needs useMe() (AuthProvider)
                    for its active-address sync. */}
                <LocationProvider>
                  <App />
                </LocationProvider>
              </ContactModalProvider>
            </AuthProvider>
          </LocaleProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
