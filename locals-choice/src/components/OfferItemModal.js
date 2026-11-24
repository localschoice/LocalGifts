import React, { useState } from 'react';
import { X, Minus, Plus } from 'lucide-react';
import '../styles/OfferItemModal.css';
import { useCmsPage } from '../hooks/useCms';
import BenefitImage from './BenefitImage';
import { formatPrice } from '../utils/formatPrice';

// Default selections: required single-select groups need a starting pick (the
// group's own is_default option, else its first) so "Add to cart" isn't
// blocked before the user has touched anything — mirrors how the size picker
// in the design always opens with one size already selected.
function initialSelections(optionGroups) {
  const selections = {};
  for (const group of optionGroups || []) {
    const defaultOption = group.options?.find((o) => o.is_default);
    if (group.selection_type === 'single' && group.is_required) {
      const picked = defaultOption || group.options?.[0];
      if (picked) selections[group.id] = [picked.id];
    } else if (defaultOption) {
      selections[group.id] = [defaultOption.id];
    }
  }
  return selections;
}

const OfferItemModal = ({ offer, onClose, onAddToCart, isSubmitting, submitError }) => {
  const tLoc = useCmsPage('location');
  const [selections, setSelections] = useState(() => initialSelections(offer.option_groups));
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);

  const optionGroups = offer.option_groups || [];

  const toggleOption = (group, optionId) => {
    setSelections((prev) => {
      const current = prev[group.id] || [];
      if (group.selection_type === 'single') {
        return { ...prev, [group.id]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) };
      }
      if (group.max_select && current.length >= group.max_select) return prev;
      return { ...prev, [group.id]: [...current, optionId] };
    });
  };

  const selectedOptions = optionGroups.flatMap((group) =>
    (selections[group.id] || [])
      .map((id) => group.options?.find((o) => o.id === id))
      .filter(Boolean)
  );
  const extrasTotal = selectedOptions.reduce((sum, o) => sum + (Number(o.price_delta) || 0), 0);
  const unitPrice = (Number(offer.price) || 0) + extrasTotal;
  const totalPrice = unitPrice * quantity;

  const canAddToCart = optionGroups.every((group) => {
    if (!group.is_required) return true;
    const min = group.min_select || 1;
    return (selections[group.id]?.length || 0) >= min;
  });

  const handleAdd = () => {
    if (!canAddToCart || isSubmitting) return;
    const selectedOptionsPayload = optionGroups
      .filter((group) => (selections[group.id] || []).length > 0)
      .map((group) => ({ option_group_id: group.id, option_ids: selections[group.id] }));
    onAddToCart({
      offer_id: offer.id,
      quantity,
      selected_options: selectedOptionsPayload,
      note: note.trim() || undefined,
    });
  };

  const image = offer.images?.[0] || null;
  const allergens = Array.isArray(offer.allergen_tags) ? offer.allergen_tags.filter(Boolean) : [];

  return (
    <div className="lc-oim-backdrop" onClick={onClose}>
      <div className="lc-oim-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-oim-scroll">
          <div className="lc-oim-img-wrap">
            <BenefitImage src={image} alt={offer.name} className="lc-oim-img" iconSize={36} />
            <button type="button" className="lc-oim-close" onClick={onClose} aria-label="Close">
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>

          <div className="lc-oim-sticky-header">
            <div className="lc-oim-title-row">
              <h2 className="lc-oim-title">{offer.name}</h2>
              <span className="lc-oim-price">{formatPrice(offer.price)}</span>
            </div>
            {offer.description && <p className="lc-oim-desc">{offer.description}</p>}
          </div>

          <div className="lc-oim-body">
            {optionGroups.map((group) => (
              <div className="lc-oim-group" key={group.id}>
                <div className="lc-oim-group-header">
                  <span className="lc-oim-group-title">
                    {group.name}
                    {group.is_required && <span className="lc-oim-group-required-mark">*</span>}
                  </span>
                  <span className="lc-oim-group-hint">
                    {group.is_required
                      ? tLoc('menu.choose_one_label', 'Choose 1')
                      : tLoc('menu.optional_label', 'Optional')}
                  </span>
                </div>

                {group.selection_type === 'single' ? (
                  <div className="lc-oim-options-grid">
                    {(group.options || []).map((opt) => {
                      const selected = (selections[group.id] || []).includes(opt.id);
                      return (
                        <button
                          type="button"
                          key={opt.id}
                          className={`lc-oim-option-box${selected ? ' lc-oim-option-box--selected' : ''}`}
                          onClick={() => toggleOption(group, opt.id)}
                        >
                          <span className="lc-oim-option-box-text">
                            <span className="lc-oim-option-name">{opt.name}</span>
                            {opt.description && <span className="lc-oim-option-desc">{opt.description}</span>}
                          </span>
                          <span className="lc-oim-radio">{selected && <span className="lc-oim-radio-dot" />}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="lc-oim-options-list">
                    {(group.options || []).map((opt) => {
                      const selected = (selections[group.id] || []).includes(opt.id);
                      return (
                        <button
                          type="button"
                          key={opt.id}
                          className={`lc-oim-option-row${selected ? ' lc-oim-option-row--selected' : ''}`}
                          onClick={() => toggleOption(group, opt.id)}
                        >
                          <span className="lc-oim-option-row-name">{opt.name}</span>
                          <span className="lc-oim-option-row-price">
                            {Number(opt.price_delta) > 0 ? `+ ${formatPrice(opt.price_delta)}` : formatPrice(0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            <label className="lc-oim-note-label" htmlFor="lc-oim-note">
              {tLoc('menu.note_label', 'Add a note (optional)')}
            </label>
            <textarea
              id="lc-oim-note"
              className="lc-oim-note-input"
              placeholder={tLoc('menu.note_placeholder', 'E.g. less foam, extra hot...')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />

            {allergens.length > 0 && (
              <div className="lc-oim-allergens">
                <b>{tLoc('menu.allergens_label', 'Allergens')}:</b> {allergens.join(', ')}.{' '}
                {tLoc('menu.allergens_note', 'Selected options are validated before adding.')}
              </div>
            )}
          </div>
        </div>

        {submitError && <p className="lc-oim-error">{submitError}</p>}

        <div className="lc-oim-footer">
          <div className="lc-oim-qty">
            <button type="button" className="lc-oim-qty-btn" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="Decrease quantity">
              <Minus size={16} strokeWidth={2.5} />
            </button>
            <span className="lc-oim-qty-value">{quantity}</span>
            <button type="button" className="lc-oim-qty-btn" onClick={() => setQuantity((q) => q + 1)} aria-label="Increase quantity">
              <Plus size={16} strokeWidth={2.5} />
            </button>
          </div>
          <button type="button" className="lc-oim-add-btn" onClick={handleAdd} disabled={!canAddToCart || isSubmitting}>
            {isSubmitting
              ? tLoc('menu.adding_label', 'Adding…')
              : `${tLoc('menu.add_to_cart_label', 'Add to cart')} · ${formatPrice(totalPrice)}`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default OfferItemModal;
