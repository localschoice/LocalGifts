import React, { useState } from "react";
import "../styles/Home.css";
import { useCmsPage } from "../hooks/useCms";
import { usePlaceTip } from "../hooks/usePlaceTip";

const EMPTY_FORM = {
  place_name: "",
  city_area: "",
  reason: "",
  website_or_instagram: "",
  tipper_name: "",
  tipper_email: "",
};

const PlaceTipModal = ({ triggerClassName, triggerLabel }) => {
  const tHome = useCmsPage("homepage");
  const placeTipMutation = usePlaceTip();

  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const close = () => {
    setOpen(false);
    setDone(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    placeTipMutation.mutate(form, {
      onSuccess: () => {
        setDone(true);
        setForm(EMPTY_FORM);
      },
    });
  };

  return (
    <>
      <button
        className={triggerClassName || "lc-btn-black-solid"}
        onClick={() => setOpen(true)}
      >
        {triggerLabel || tHome("place_tips.cta_label", "Tip a place")}
      </button>

      {open && (
        <div className="lc-tip-overlay" onClick={close}>
          <div className="lc-tip-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lc-tip-modal-header">
              <div className="lc-tip-modal-handle" />
              <div className="lc-tip-modal-header-row">
                <div className="lc-tip-modal-logo">
                  <img src="/logo-without-text-white-stripe.png" alt="LC" />
                </div>
                <div className="lc-tip-modal-heading">
                  <h3 className="lc-tip-modal-title">{tHome("place_tips.form_title", "Tip a place")}</h3>
                  <p className="lc-tip-modal-sub">{tHome("place_tips.copy_short", "Know a place that fits LocalsChoice.nl? Let us know.")}</p>
                </div>
                <button className="lc-tip-modal-close" onClick={close} aria-label="Close">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M12 4L4 12M4 4l8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                </button>
              </div>
            </div>

            <div className="lc-tip-modal-body">
              {done ? (
                <div className="lc-tip-success">
                  <div className="lc-tip-success-icon">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#C9A96A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                  </div>
                  <p className="lc-tip-success-text">{tHome("place_tips.form_success", "Thank you! We will review your tip and check if this place fits the Area.")}</p>
                </div>
              ) : (
                <form id="place-tip-form" className="lc-tip-fields" onSubmit={handleSubmit}>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("place_tips.form_place_name", "Place name")} <span className="lc-tip-req">*</span></label>
                    <input
                      className="lc-tip-input"
                      required
                      value={form.place_name}
                      onChange={(e) => setForm((f) => ({ ...f, place_name: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("place_tips.form_city_area", "City / Area")} <span className="lc-tip-req">*</span></label>
                    <input
                      className="lc-tip-input"
                      required
                      value={form.city_area}
                      onChange={(e) => setForm((f) => ({ ...f, city_area: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("place_tips.form_reason", "Why does this place fit?")} <span className="lc-tip-req">*</span></label>
                    <textarea
                      className="lc-tip-input lc-tip-textarea"
                      required
                      value={form.reason}
                      onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("place_tips.form_website", "Website or Instagram")}</label>
                    <input
                      className="lc-tip-input"
                      value={form.website_or_instagram}
                      onChange={(e) => setForm((f) => ({ ...f, website_or_instagram: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-row">
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("place_tips.form_tipper_name", "Your name")}</label>
                      <input
                        className="lc-tip-input"
                        value={form.tipper_name}
                        onChange={(e) => setForm((f) => ({ ...f, tipper_name: e.target.value }))}
                      />
                    </div>
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("place_tips.form_tipper_email", "Your email")}</label>
                      <input
                        className="lc-tip-input"
                        type="email"
                        value={form.tipper_email}
                        onChange={(e) => setForm((f) => ({ ...f, tipper_email: e.target.value }))}
                      />
                    </div>
                  </div>
                </form>
              )}
            </div>

            {!done && (
              <div className="lc-tip-modal-footer">
                <button className="lc-tip-submit" type="submit" form="place-tip-form" disabled={placeTipMutation.isPending}>
                  {placeTipMutation.isPending ? "…" : tHome("place_tips.form_submit", "Send tip")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default PlaceTipModal;
