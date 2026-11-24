import React, { useMemo, useState } from "react";
import { Gift as GiftIcon, User, Send, CalendarClock, Loader2, AlertCircle } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import Skeleton from "../components/Skeleton";
import { useGift, useGiftCheckout } from "../hooks/useGifts";
import { formatCents, lgTitle } from "../lib/giftFormat";
import { useCmsPage } from "../hooks/useCms";

function getGiftIdFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null; // /gifts/checkout/:id
}

const STEPS = { MODE: "mode", PERSONALIZE: "personalize", DETAILS: "details" };

export default function GiftCheckout() {
  const t = useCmsPage("lg_checkout");
  const id = useMemo(() => getGiftIdFromPath(), []);
  const { data: gift, isLoading, isError } = useGift(id);
  const checkout = useGiftCheckout();

  const [step, setStep] = useState(STEPS.MODE);
  const [isGift, setIsGift] = useState(null);
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("now"); // "now" | "scheduled"
  const [scheduledAt, setScheduledAt] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [formError, setFormError] = useState("");

  if (isLoading) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back={`/gifts/${id}`} />
          <main className="lg-main">
            <div className="lg-summary-strip">
              <div className="lg-summary-thumb lc-skeleton" />
              <div className="lg-summary-info" style={{ flex: 1 }}>
                <Skeleton h={14} w="65%" r={4} style={{ marginBottom: 6 }} />
                <Skeleton h={11} w="40%" r={4} />
              </div>
            </div>
            <Skeleton h={68} r={14} />
            <Skeleton h={68} r={14} />
          </main>
        </div>
      </div>
    );
  }

  if (isError || !gift) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back="/gifts" />
          <div className="lg-empty">
            <span className="lg-empty-icon">
              <GiftIcon size={24} strokeWidth={1.25} />
            </span>
            <h2>{t("unavailable_title", "This gift is no longer available")}</h2>
            <p>{t("unavailable_sub", "Go back and choose a different gift.")}</p>
          </div>
        </div>
      </div>
    );
  }

  function chooseMode(gift_) {
    setIsGift(gift_);
    setStep(gift_ ? STEPS.PERSONALIZE : STEPS.DETAILS);
  }

  function submitPersonalize(e) {
    e.preventDefault();
    setFormError("");
    if (!recipientEmail.trim()) {
      setFormError(t("err_recipient_email", "Enter the recipient's email address."));
      return;
    }
    if (deliveryMode === "scheduled" && !scheduledAt) {
      setFormError(t("err_pick_date", "Pick a delivery date."));
      return;
    }
    if (deliveryMode === "scheduled" && new Date(scheduledAt) <= new Date()) {
      setFormError(t("err_future_date", "The delivery date must be in the future."));
      return;
    }
    setStep(STEPS.DETAILS);
  }

  async function submitOrder(e) {
    e.preventDefault();
    setFormError("");
    if (!buyerEmail.trim()) {
      setFormError(t("err_buyer_email", "Enter your email address."));
      return;
    }

    const body = {
      gift_id: id,
      is_gift: !!isGift,
      buyer_email: buyerEmail.trim(),
      buyer_name: buyerName.trim() || undefined,
      locale: "en",
    };
    if (isGift) {
      body.recipient_name = recipientName.trim() || undefined;
      body.recipient_email = recipientEmail.trim();
      body.personal_message = personalMessage.trim() || undefined;
      body.delivery_mode = deliveryMode;
      if (deliveryMode === "scheduled") body.scheduled_at = new Date(scheduledAt).toISOString();
    }

    try {
      const res = await checkout.mutateAsync(body);
      window.location.href = res.checkoutUrl;
    } catch (err) {
      setFormError(err?.data?.error || err.message || t("err_generic", "Something went wrong. Please try again."));
    }
  }

  const backHandler =
    step === STEPS.MODE
      ? `/gifts/${id}`
      : step === STEPS.PERSONALIZE
        ? () => setStep(STEPS.MODE)
        : () => setStep(isGift ? STEPS.PERSONALIZE : STEPS.MODE);

  const title =
    step === STEPS.MODE
      ? t("title_mode", "Who is this Gift for?")
      : step === STEPS.PERSONALIZE
        ? t("title_personalize", "Personalize the gift")
        : t("title_details", "Your order");

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader back={backHandler} title={title} />

        <main className="lg-main">
          <div className="lg-summary-strip">
            <div className="lg-summary-thumb">
              {gift.image_url || gift.location?.images?.[0] ? (
                <img src={gift.image_url || gift.location.images[0]} alt="" />
              ) : (
                <GiftIcon size={18} />
              )}
            </div>
            <div className="lg-summary-info">
              <p className="lg-summary-title">{lgTitle(gift)}</p>
              <p className="lg-summary-loc">{gift.location?.name}</p>
            </div>
            <p className="lg-summary-price">{formatCents(gift.price_cents)}</p>
          </div>

          {step === STEPS.MODE && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <button type="button" className="lg-choice-card" onClick={() => chooseMode(true)}>
                <span className="lg-choice-icon">
                  <Send size={18} />
                </span>
                <span>
                  <span className="lg-choice-title">{t("choice_gift_title", "Give as Gift")}</span>
                  <span className="lg-choice-sub">{t("choice_gift_sub", "Send it to someone else")}</span>
                </span>
              </button>
              <button type="button" className="lg-choice-card" onClick={() => chooseMode(false)}>
                <span className="lg-choice-icon">
                  <User size={18} />
                </span>
                <span>
                  <span className="lg-choice-title">{t("choice_myself_title", "For Myself")}</span>
                  <span className="lg-choice-sub">{t("choice_myself_sub", "For your own use")}</span>
                </span>
              </button>
            </div>
          )}

          {step === STEPS.PERSONALIZE && (
            <form onSubmit={submitPersonalize} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="lg-field">
                <label className="lg-label" htmlFor="recipientName">
                  {t("recipient_name_label", "Recipient's name")}
                </label>
                <input
                  id="recipientName"
                  className="lg-input"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Jamie Recipient"
                />
              </div>
              <div className="lg-field">
                <label className="lg-label" htmlFor="recipientEmail">
                  {t("recipient_email_label", "Recipient's email *")}
                </label>
                <input
                  id="recipientEmail"
                  type="email"
                  required
                  className="lg-input"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="jamie@example.com"
                />
              </div>
              <div className="lg-field">
                <label className="lg-label" htmlFor="personalMessage">
                  {t("message_label", "Personal message (optional)")}
                </label>
                <textarea
                  id="personalMessage"
                  className="lg-textarea"
                  value={personalMessage}
                  onChange={(e) => setPersonalMessage(e.target.value)}
                  placeholder="Happy birthday!"
                  maxLength={280}
                />
              </div>

              <div className="lg-field">
                <span className="lg-label">{t("delivery_label", "Delivery moment")}</span>
                <div className="lg-toggle-row">
                  <button
                    type="button"
                    className={`lg-toggle-btn${deliveryMode === "now" ? " lg-toggle-btn--active" : ""}`}
                    onClick={() => setDeliveryMode("now")}
                  >
                    {t("delivery_now", "Send now")}
                  </button>
                  <button
                    type="button"
                    className={`lg-toggle-btn${deliveryMode === "scheduled" ? " lg-toggle-btn--active" : ""}`}
                    onClick={() => setDeliveryMode("scheduled")}
                  >
                    {t("delivery_scheduled", "Schedule delivery")}
                  </button>
                </div>
                {deliveryMode === "scheduled" && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                    <CalendarClock size={16} style={{ color: "var(--lg-text-muted)", flexShrink: 0 }} />
                    <input
                      type="datetime-local"
                      className="lg-input"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {formError && (
                <p className="lg-error">
                  <AlertCircle size={14} /> {formError}
                </p>
              )}

              <button type="submit" className="lg-btn lg-btn--primary lg-btn--lg">
                {t("continue_cta", "Continue")}
              </button>
            </form>
          )}

          {step === STEPS.DETAILS && (
            <form onSubmit={submitOrder} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="lg-field">
                <label className="lg-label" htmlFor="buyerName">
                  {t("buyer_name_label", "Your name")}
                </label>
                <input
                  id="buyerName"
                  className="lg-input"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Talha Test"
                />
              </div>
              <div className="lg-field">
                <label className="lg-label" htmlFor="buyerEmail">
                  {t("buyer_email_label", "Your email address *")}
                </label>
                <input
                  id="buyerEmail"
                  type="email"
                  required
                  className="lg-input"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="you@example.com"
                />
                <p className="lg-hint">{t("buyer_email_hint", "We'll send your purchase confirmation here. No account needed.")}</p>
              </div>

              <div className="lg-total-row">
                <span>{t("total_label", "Total")}</span>
                <span>{formatCents(gift.price_cents)}</span>
              </div>

              {formError && (
                <p className="lg-error">
                  <AlertCircle size={14} /> {formError}
                </p>
              )}

              <button type="submit" className="lg-btn lg-btn--primary lg-btn--lg" disabled={checkout.isPending}>
                {checkout.isPending ? (
                  <>
                    <Loader2 size={16} className="lg-spin" /> {t("processing", "Processing…")}
                  </>
                ) : (
                  `${t("pay_cta", "Pay")} ${formatCents(gift.price_cents)}`
                )}
              </button>
              <p style={{ textAlign: "center", fontSize: 12, color: "var(--lg-text-muted)" }}>
                {t("secure_payment", "Secure payment via Mollie")}
              </p>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
