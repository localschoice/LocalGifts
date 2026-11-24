import React from "react";
import Skeleton from "../Skeleton";

/** Placeholder matching LgGiftCard's shape — used while a gifts grid is loading. */
export default function GiftCardSkeleton() {
  return (
    <div className="lg-card">
      <div className="lg-card-img-wrap lc-skeleton" />
      <div className="lg-card-body">
        <Skeleton h={13} w="85%" r={4} style={{ marginBottom: 6 }} />
        <Skeleton h={11} w="60%" r={4} style={{ marginBottom: 10 }} />
        <Skeleton h={15} w="40%" r={4} />
      </div>
    </div>
  );
}
