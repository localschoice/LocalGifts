import React from "react";
import { Gift as GiftIcon, MapPin } from "lucide-react";
import { formatCents, lgTitle } from "../../lib/giftFormat";

/** A single Discover-feed / location-page gift card. `gift` is a Discover-card-shaped object (API_DOCS.md §38). */
export default function GiftCard({ gift }) {
  const image = gift.image_url || gift.location?.images?.[0] || null;
  const soldOut = gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit;

  return (
    <a href={`/gifts/${gift.id}`} className="lg-card">
      <div className="lg-card-img-wrap">
        {image ? (
          <img src={image} alt={lgTitle(gift)} />
        ) : (
          <div className="lg-card-img-fallback">
            <GiftIcon size={24} strokeWidth={1.25} />
          </div>
        )}
        {soldOut && (
          <div className="lg-card-soldout">
            <span>Sold out</span>
          </div>
        )}
        <span className="lg-card-type-badge">{gift.type === "offer" ? "Offer" : "Value"}</span>
      </div>

      <div className="lg-card-body">
        <p className="lg-card-title">{lgTitle(gift)}</p>
        {gift.location?.name && (
          <p className="lg-card-loc">
            <MapPin size={11} />
            {gift.location.name}
            {gift.location.city?.name ? ` · ${gift.location.city.name}` : ""}
          </p>
        )}
        <div className="lg-card-price-row">
          <span className="lg-card-price">{formatCents(gift.price_cents)}</span>
          {gift.type === "value" && gift.value_cents && gift.value_cents !== gift.price_cents && (
            <span className="lg-card-price-strike">{formatCents(gift.value_cents)}</span>
          )}
        </div>
      </div>
    </a>
  );
}
