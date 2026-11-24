import React from "react";
import "../styles/Skeleton.css";

// Generic shimmering placeholder block — pass h/w/r to approximate any
// rectangular piece of UI (a text line, an avatar, a card, a row).
const Skeleton = ({ h = 16, w = "100%", r = 8, className = "", style = {} }) => (
  <div
    className={`lc-skeleton${className ? ` ${className}` : ""}`}
    style={{ height: h, width: w, borderRadius: r, ...style }}
  />
);

export default Skeleton;
