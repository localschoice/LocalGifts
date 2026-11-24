"use client";

/**
 * Client review 28-10 (#6): "Make select all possible anywhere" - a small text
 * control next to a multi-select chip group. Reads "Select all" until every
 * option is on, then "Clear".
 */
export default function SelectAllToggle({ allSelected, onChange, disabled = false }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!allSelected)}
      className="cursor-pointer text-xs font-medium text-muted-fg underline-offset-2 hover:text-charcoal hover:underline disabled:cursor-not-allowed disabled:opacity-40"
    >
      {allSelected ? "Clear" : "Select all"}
    </button>
  );
}
