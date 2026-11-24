import React from 'react';
import { Home as HomeIcon, Compass, ScanLine, Activity as ActivityIcon, User } from 'lucide-react';
import '../styles/BottomNav.css';

const BottomNav = ({ currentPage, onNavigate }) => {
  // Coming Soon is a standalone marketing page — no fixed app navigation.
  if (currentPage === 'membership' || currentPage === 'coming-soon') return null;
  return (
    <nav className="lc-bottom-nav">

      {/* Home */}
      <button
        className={`lc-bottom-nav-item${currentPage === 'home' ? ' lc-bottom-nav-item--active' : ''}`}
        onClick={() => onNavigate('home')}
      >
        <HomeIcon size={22} strokeWidth={1.75} className="lc-bottom-nav-icon" aria-hidden="true" />
        <span className="lc-bottom-nav-label">Home</span>
      </button>

      {/* Discover */}
      <button
        className={`lc-bottom-nav-item${currentPage === 'locations' ? ' lc-bottom-nav-item--active' : ''}`}
        onClick={() => onNavigate('locations')}
      >
        <Compass size={22} strokeWidth={1.75} className="lc-bottom-nav-icon" aria-hidden="true" />
        <span className="lc-bottom-nav-label">Discover</span>
      </button>

      {/* Scan */}
      <button
        className={`lc-bottom-nav-item${currentPage === 'qr-scanner' ? ' lc-bottom-nav-item--active' : ''}`}
        onClick={() => onNavigate('qr-scanner')}
      >
        <ScanLine size={22} strokeWidth={1.75} className="lc-bottom-nav-icon" aria-hidden="true" />
        <span className="lc-bottom-nav-label">Scan</span>
      </button>

      {/* Activity */}
      <button
        className={`lc-bottom-nav-item${currentPage === 'activity' ? ' lc-bottom-nav-item--active' : ''}`}
        onClick={() => onNavigate('activity')}
      >
        <ActivityIcon size={22} strokeWidth={1.75} className="lc-bottom-nav-icon" aria-hidden="true" />
        <span className="lc-bottom-nav-label">Activity</span>
      </button>

      {/* My LC — the single entry point for everything account-related */}
      <button
        className={`lc-bottom-nav-item${currentPage === 'dashboard' ? ' lc-bottom-nav-item--active' : ''}`}
        onClick={() => onNavigate('dashboard')}
      >
        <User size={22} strokeWidth={1.75} className="lc-bottom-nav-icon" aria-hidden="true" />
        <span className="lc-bottom-nav-label">My LC</span>
      </button>

    </nav>
  );
};

export default BottomNav;
