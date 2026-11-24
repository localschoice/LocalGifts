import React from "react";
import { Check } from "lucide-react";
import { NOTIFICATION_TYPES } from "../constants/notificationTypes";
import "../styles/NotificationFields.css";

// Shared notification-type picker — used by onboarding step 5. Controlled
// purely via props so it can be reused by a future Settings notifications page.
const NotificationFields = ({ selectedKeys, onChange }) => {
  const toggle = (key) => {
    const next = selectedKeys.includes(key)
      ? selectedKeys.filter((k) => k !== key)
      : [...selectedKeys, key];
    onChange({ notificationKeys: next });
  };

  return (
    <div className="nf-list">
      {NOTIFICATION_TYPES.map(({ key, icon: Icon, color, title, desc }) => {
        const checked = selectedKeys.includes(key);
        return (
          <button
            type="button"
            key={key}
            className="nf-card"
            onClick={() => toggle(key)}
          >
            <span className={`nf-icon nf-icon--${color}`}>
              <Icon size={20} strokeWidth={2} />
            </span>
            <span className="nf-body">
              <span className="nf-title">{title}</span>
              <span className="nf-desc">{desc}</span>
            </span>
            <span className={`nf-checkbox${checked ? " nf-checkbox--checked" : ""}`}>
              {checked && <Check size={13} strokeWidth={3} />}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default NotificationFields;
