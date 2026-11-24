import React from "react";
import "../styles/UnreadBadge.css";

const UnreadBadge = ({ count, className }) => {
  if (!count) return null;
  return (
    <span className={`unread-badge${className ? ` ${className}` : ""}`}>
      {count > 9 ? "9+" : count}
    </span>
  );
};

export default UnreadBadge;
