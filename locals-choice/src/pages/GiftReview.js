import React, { useMemo, useState } from "react";
import { Star, Check, AlertCircle } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import Skeleton from "../components/Skeleton";
import { useGiftReview, useSubmitGiftReview } from "../hooks/useGifts";
import { LG_REVIEW_CATEGORY_LABEL } from "../constants/giftCategories";
import { useCmsPage } from "../hooks/useCms";

function getTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null; // /gifts/review/:token
}

function StarRating({ value, onChange }) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;
  return (
    <div className="lg-stars" onMouseLeave={() => setHovered(0)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className={`lg-star-btn${display >= star ? " lg-star-btn--filled" : ""}`}
          onClick={() => onChange(star === value ? 0 : star)}
          onMouseEnter={() => setHovered(star)}
          aria-label={`${star} star${star !== 1 ? "s" : ""}`}
        >
          <Star size={20} strokeWidth={1.5} fill={display >= star ? "currentColor" : "none"} />
        </button>
      ))}
      <span className="lg-star-count">{value > 0 ? `${value} / 5` : "Not rated"}</span>
    </div>
  );
}

export default function GiftReview() {
  const t = useCmsPage("lg_review");
  const token = useMemo(() => getTokenFromPath(), []);
  const { data: review, isLoading, isError } = useGiftReview(token);
  const submit = useSubmitGiftReview(token);

  const [priceQuality, setPriceQuality] = useState(0);
  const [categoryQuality, setCategoryQuality] = useState(0);
  const [service, setService] = useState(0);
  const [overall, setOverall] = useState(0);
  const [wouldRecommend, setWouldRecommend] = useState(true);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (isLoading) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader />
          <main className="lg-main">
            <div style={{ textAlign: "center" }}>
              <Skeleton h={20} w={160} r={6} style={{ margin: "0 auto 8px" }} />
              <Skeleton h={13} w={220} r={6} style={{ margin: "0 auto" }} />
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="lg-rating-row">
                <Skeleton h={13} w="40%" r={4} style={{ marginBottom: 8 }} />
                <Skeleton h={24} w="70%" r={6} />
              </div>
            ))}
            <Skeleton h={54} r={14} />
            <Skeleton h={48} r={999} />
          </main>
        </div>
      </div>
    );
  }

  if (isError || !review) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <div className="lg-empty">
            <span className="lg-empty-icon">
              <Star size={24} strokeWidth={1.25} />
            </span>
            <h2>{t("unknown_title", "This review link is unknown")}</h2>
            <p>{t("unknown_sub", "Double check you used the full link from the email.")}</p>
          </div>
        </div>
      </div>
    );
  }

  const category = review.gift_instance?.gift?.category;
  const categoryLabel = LG_REVIEW_CATEGORY_LABEL[category] ?? "Quality";
  const alreadySubmitted = !!review.submitted_at || submitted;

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    if (!priceQuality || !categoryQuality || !service || !overall) {
      setError(t("err_all_ratings", "Please rate all four categories."));
      return;
    }
    try {
      await submit.mutateAsync({
        price_quality_rating: priceQuality,
        category_quality_rating: categoryQuality,
        service_rating: service,
        overall_rating: overall,
        would_recommend: wouldRecommend,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err?.data?.error || err.message || t("err_generic", "Couldn't submit. Please try again."));
    }
  }

  const displayRatings = alreadySubmitted
    ? {
        "Price/quality": review.submitted_at ? review.price_quality_rating : priceQuality,
        [categoryLabel]: review.submitted_at ? review.category_quality_rating : categoryQuality,
        Service: review.submitted_at ? review.service_rating : service,
        "Overall experience": review.submitted_at ? review.overall_rating : overall,
      }
    : null;

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader title={review.location?.name} />

        <main className="lg-main">
          <div style={{ textAlign: "center" }}>
            <h1 style={{ fontSize: 20, fontWeight: 600 }}>{t("title", "How was it?")}</h1>
            <p style={{ fontSize: 13, color: "var(--lg-text-muted)", marginTop: 4 }}>
              {review.gift_instance?.gift?.title_en || review.gift_instance?.gift?.title_nl} {t("at_label", "at")}{" "}
              {review.location?.name}
            </p>
          </div>

          {alreadySubmitted ? (
            <div className="lg-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--lg-gold)", fontWeight: 500, fontSize: 14 }}>
                <Check size={15} /> {t("thanks", "Thanks, your review has been received")}
              </p>
              {Object.entries(displayRatings).map(([label, value]) => (
                <div key={label} className="lg-review-summary-row">
                  <span>{label}</span>
                  <span>
                    {value ?? "—"} <Star size={13} fill="currentColor" style={{ color: "var(--lg-gold)" }} />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="lg-rating-row">
                <p>{t("rating_price_quality", "Price/quality")}</p>
                <StarRating value={priceQuality} onChange={setPriceQuality} />
              </div>
              <div className="lg-rating-row">
                <p>{categoryLabel}</p>
                <StarRating value={categoryQuality} onChange={setCategoryQuality} />
              </div>
              <div className="lg-rating-row">
                <p>{t("rating_service", "Service")}</p>
                <StarRating value={service} onChange={setService} />
              </div>
              <div className="lg-rating-row">
                <p>{t("rating_overall", "Overall experience")}</p>
                <StarRating value={overall} onChange={setOverall} />
              </div>

              <div className="lg-switch-row">
                <span style={{ fontSize: 14 }}>{t("recommend_label", "Would you recommend this?")}</span>
                <button
                  type="button"
                  className={`lg-switch${wouldRecommend ? " lg-switch--on" : ""}`}
                  onClick={() => setWouldRecommend((v) => !v)}
                  aria-pressed={wouldRecommend}
                  aria-label="Would recommend"
                >
                  <span className="lg-switch-thumb" />
                </button>
              </div>

              {error && (
                <p className="lg-error">
                  <AlertCircle size={14} /> {error}
                </p>
              )}

              <button type="submit" className="lg-btn lg-btn--primary lg-btn--lg" disabled={submit.isPending}>
                {submit.isPending ? t("submitting", "Submitting…") : t("submit_cta", "Leave a review")}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
