import React, { useState } from "react";
import {
  ArrowLeft,
  User,
  Heart,
  Bell,
  CreditCard,
  MapPin,
  HelpCircle,
  Trash2,
  LogOut,
  ChevronRight,
} from "lucide-react";
import "../styles/Settings.css";
import { useQueryClient } from "@tanstack/react-query";
import { useLogout } from "../hooks/useAuth";
import { useCmsPage } from "../hooks/useCms";
import { useContactModal } from "../context/ContactModalContext";
import { setAccessToken } from "../lib/api";
import DeleteAccountModal from "../components/DeleteAccountModal";
import UnreadBadge from "../components/UnreadBadge";
import { useUnreadActivityCount } from "../hooks/useActivities";

const Settings = ({ onNavigate }) => {
  const t = useCmsPage("settings");
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const { open: openContactModal } = useContactModal();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const qc = useQueryClient();
  const { data: unreadCount = 0 } = useUnreadActivityCount();

  const SETTINGS_ITEMS = [
    { key: "profile",       Icon: User,        title: t("profile.title", "Profile"),             sub: t("profile.sub", "Name, photo and details"),           page: "profile" },
    { key: "likes",         Icon: Heart,       title: t("likes.title", "Likes"),                  sub: t("likes.sub", "Saved places and Benefits"),            page: "likes" },
    { key: "notifications", Icon: Bell,        title: t("notifications.title", "Notifications"),  sub: t("notifications.sub", "Benefits, invites and pass updates"), page: "activity" },
    { key: "payments",      Icon: CreditCard,  title: t("payments.title", "Payments"),            sub: t("payments.sub", "Payment methods and invoices"),      page: "payments" },
    { key: "preferences",   Icon: MapPin,      title: t("preferences.title", "Preferences"),      sub: t("preferences.sub", "Areas, categories and notifications"), page: "preferences" },
    { key: "support",       Icon: HelpCircle,  title: t("support.title", "Support"),              sub: t("support.sub", "Help and contact"),                   page: null, onClick: openContactModal },
  ];

  const handleNavigate = (item) => {
    if (item.onClick) { item.onClick(); return; }
    if (item.page && onNavigate) onNavigate(item.page);
  };

  const handleLogout = () => {
    logout(undefined, {
      onSettled: () => onNavigate && onNavigate("home"),
    });
  };

  // Account no longer exists server-side (404 from delete request) — treat as logged out
  const handleAccountNotFound = () => {
    setAccessToken(null);
    qc.clear();
    setShowDeleteModal(false);
    onNavigate && onNavigate("home");
  };

  return (
    <main className="set-page">
      <div className="set-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="set-head">
          <button
            type="button"
            className="set-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("my-pass")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="set-title">{t("page_title", "Settings")}</h1>
        </div>

        {/* ── SETTINGS LIST ─────────────────────────────────── */}
        <div className="set-list">
          {SETTINGS_ITEMS.map((item) => {
            const { key, Icon, title, sub } = item;
            return (
            <button
              type="button"
              key={key}
              className="set-row"
              onClick={() => handleNavigate(item)}
            >
              <span className="set-row-ico"><Icon size={19} strokeWidth={2} /></span>
              <span className="set-row-body">
                <span className="set-row-title">{title}</span>
                <span className="set-row-sub">{sub}</span>
              </span>
              {key === "notifications" && (
                <UnreadBadge count={unreadCount} className="set-row-badge" />
              )}
              <ChevronRight size={18} strokeWidth={2} className="set-row-chevron" />
            </button>
            );
          })}

          <button
            type="button"
            className="set-row set-row--danger"
            onClick={() => setShowDeleteModal(true)}
          >
            <span className="set-row-ico set-row-ico--danger"><Trash2 size={19} strokeWidth={2} /></span>
            <span className="set-row-body">
              <span className="set-row-title set-row-title--danger">{t("delete.title", "Delete account")}</span>
              <span className="set-row-sub">{t("delete.sub", "Delete account and data")}</span>
            </span>
            <ChevronRight size={18} strokeWidth={2} className="set-row-chevron" />
          </button>
        </div>

        {/* ── LOG OUT ───────────────────────────────────────── */}
        <button
          type="button"
          className="set-logout-btn"
          onClick={handleLogout}
          disabled={isLoggingOut}
        >
          <LogOut size={18} strokeWidth={2} />
          {isLoggingOut ? t("logout.loading", "Logging out…") : t("logout.cta", "Log out")}
        </button>

      </div>

      {showDeleteModal && (
        <DeleteAccountModal
          onClose={() => setShowDeleteModal(false)}
          onAccountNotFound={handleAccountNotFound}
        />
      )}
    </main>
  );
};

export default Settings;
