import React, { useState } from "react";
import "../styles/Home.css";
import { useCmsPage } from "../hooks/useCms";
import { useInitiativeTip } from "../hooks/useInitiativeTip";

const EMPTY_FORM = {
  initiative_name: "",
  city_area: "",
  initiative_type: "",
  reason: "",
  website_or_instagram: "",
  tipper_name: "",
  tipper_email: "",
};

const InitiativeTipModal = ({ triggerClassName, triggerLabel }) => {
  const tHome = useCmsPage("homepage");
  const initiativeMutation = useInitiativeTip();

  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const close = () => {
    setOpen(false);
    setDone(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    initiativeMutation.mutate(form, {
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
        {triggerLabel || tHome("initiatives.cta_label", "Tip an initiative")}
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
                  <h3 className="lc-tip-modal-title">{tHome("initiatives.form_title", "Tip a local initiative")}</h3>
                  <p className="lc-tip-modal-sub">{tHome("initiatives.form_intro", "Know a foundation, club or local project that deserves attention? Let us know.")}</p>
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
                  <p className="lc-tip-success-text">{tHome("initiatives.form_success", "Thank you! We will review your tip and see if this initiative fits the LC network.")}</p>
                </div>
              ) : (
                <form id="initiative-tip-form" className="lc-tip-fields" onSubmit={handleSubmit}>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("initiatives.form_name", "Initiative name")} <span className="lc-tip-req">*</span></label>
                    <input
                      className="lc-tip-input"
                      required
                      value={form.initiative_name}
                      onChange={(e) => setForm((f) => ({ ...f, initiative_name: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-row">
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("initiatives.form_city_area", "City / Area")} <span className="lc-tip-req">*</span></label>
                      <input
                        className="lc-tip-input"
                        required
                        value={form.city_area}
                        onChange={(e) => setForm((f) => ({ ...f, city_area: e.target.value }))}
                      />
                    </div>
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("initiatives.form_type", "Type")}</label>
                      <input
                        className="lc-tip-input"
                        placeholder="foundation, club, project…"
                        value={form.initiative_type}
                        onChange={(e) => setForm((f) => ({ ...f, initiative_type: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("initiatives.form_reason", "Why does this initiative deserve attention?")} <span className="lc-tip-req">*</span></label>
                    <textarea
                      className="lc-tip-input lc-tip-textarea"
                      required
                      value={form.reason}
                      onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-field">
                    <label className="lc-tip-label">{tHome("initiatives.form_website", "Website or Instagram")}</label>
                    <input
                      className="lc-tip-input"
                      value={form.website_or_instagram}
                      onChange={(e) => setForm((f) => ({ ...f, website_or_instagram: e.target.value }))}
                    />
                  </div>
                  <div className="lc-tip-row">
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("initiatives.form_tipper_name", "Your name")}</label>
                      <input
                        className="lc-tip-input"
                        value={form.tipper_name}
                        onChange={(e) => setForm((f) => ({ ...f, tipper_name: e.target.value }))}
                      />
                    </div>
                    <div className="lc-tip-field">
                      <label className="lc-tip-label">{tHome("initiatives.form_tipper_email", "Your email")}</label>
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
                <button className="lc-tip-submit" type="submit" form="initiative-tip-form" disabled={initiativeMutation.isPending}>
                  {initiativeMutation.isPending ? "…" : tHome("initiatives.form_submit", "Send tip")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default InitiativeTipModal;
