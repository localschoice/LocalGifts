// Cart line items come back from the API as resolved names ({ group_name, option_names })
// rather than the option-group/option ids a submission is built from — so to detect
// "this is the same configuration already in the cart" we resolve the submission's ids
// to names using the offer's own option_groups (already loaded for the menu) and compare
// on that shape, the same one the cart response uses.
export function resolveOptionNames(selectedOptions, optionGroups) {
  return (selectedOptions || [])
    .map(({ option_group_id, option_ids }) => {
      const group = (optionGroups || []).find((g) => g.id === option_group_id);
      if (!group) return null;
      const option_names = (option_ids || [])
        .map((id) => group.options?.find((o) => o.id === id)?.name)
        .filter(Boolean);
      return { group_name: group.name, option_names };
    })
    .filter(Boolean);
}

function canonicalizeOptions(selectedOptions) {
  return JSON.stringify(
    (selectedOptions || [])
      .map((g) => ({ group_name: g.group_name, option_names: [...(g.option_names || [])].sort() }))
      .sort((a, b) => a.group_name.localeCompare(b.group_name))
  );
}

// Finds an existing cart line for the same offer, same selected options, and same
// note — the exact configuration a repeat "Add to cart" should fold into instead of
// creating a duplicate row for.
export function findMatchingCartItem(cartItems, offerId, resolvedOptions, note) {
  const targetKey = canonicalizeOptions(resolvedOptions);
  const targetNote = note || null;
  return (cartItems || []).find(
    (item) =>
      item.offer_id === offerId &&
      canonicalizeOptions(item.selected_options) === targetKey &&
      (item.note || null) === targetNote
  );
}
