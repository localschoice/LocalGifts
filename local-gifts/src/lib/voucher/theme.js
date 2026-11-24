/**
 * Voucher Strategy 1.0 section 3: the five-colour resolver, in integer euro cents. The server derives and freezes the real theme
 * (BACKEND/constants/voucher.js); this mirror exists only for screens with no issued Gift yet, such as the Gift maker preview.
 * The two apps cannot share an import, so BACKEND/__tests__/voucher.theme.test.js runs the same table against this file.
 */
export function resolveVoucherTheme(cents) {
  if (!Number.isInteger(cents) || cents <= 0) return null;
  if (cents < 2000) return 'green';
  if (cents < 4500) return 'blue';
  if (cents < 7000) return 'yellow';
  if (cents < 9500) return 'burgundy';
  return 'ivory';
}

/**
 * Colours sampled from the approved 1600x1009 card sides. `neutral` is not a resolver result: it is only for an older Offer that has no
 * verified t.w.v., which must not be given a guessed colour.
 */
export const VOUCHER_PALETTE = {
  green: { header: '#07533c', rule: '#5c9e81', tint: '#dcefe3', light: '#d3e8d5', mid: '#abcbae', deep: '#86b392', dark1: '#0a5a44', dark2: '#032821', edge: '#7fb596', ink: '#ffffff', headerInk: '#ffffff', emblem: '#dfe9e4', heading: '#07533c', button: '#07533c', buttonInk: '#ffffff', check: '#d9ebdf', watermark: '#07533c' },
  blue: { header: '#0a3a77', rule: '#558ece', tint: '#dfedfc', light: '#d6eefc', mid: '#abd8f6', deep: '#8cc2e8', dark1: '#0b4d96', dark2: '#00366c', edge: '#6aa9e2', ink: '#ffffff', headerInk: '#ffffff', emblem: '#dde4ee', heading: '#0a3a77', button: '#0a3a77', buttonInk: '#ffffff', check: '#dbe9f8', watermark: '#0a3a77' },
  yellow: { header: '#996310', rule: '#c79437', tint: '#fff0cb', light: '#fdeec9', mid: '#fcda89', deep: '#f3c869', dark1: '#c48a1c', dark2: '#9e6003', edge: '#e9bb5d', ink: '#ffffff', headerInk: '#ffffff', emblem: '#f1e6d3', heading: '#996310', button: '#996310', buttonInk: '#ffffff', check: '#fbeac4', watermark: '#996310' },
  burgundy: { header: '#761729', rule: '#bd6f81', tint: '#f8e1e5', light: '#f4d8dc', mid: '#e3b0b7', deep: '#c87d86', dark1: '#7a1a30', dark2: '#4f0618', edge: '#c98a98', ink: '#ffffff', headerInk: '#ffffff', emblem: '#ecdde0', heading: '#761729', button: '#761729', buttonInk: '#ffffff', check: '#f6dde2', watermark: '#761729' },
  ivory: { header: '#e1dacf', rule: '#a59e95', tint: '#f1eee7', light: '#fdf3e7', mid: '#f5e9d9', deep: '#e9dac7', dark1: '#efeae2', dark2: '#e4ded3', edge: '#d9cfbf', ink: '#2f2a25', headerInk: '#2f2a25', emblem: '#2f2a25', heading: '#4f4a43', button: '#5c544b', buttonInk: '#ffffff', check: '#ebe7df', watermark: '#8d8373' },
  neutral: { header: '#4b4f55', rule: '#9aa0a6', tint: '#eceef0', light: '#f0f1f2', mid: '#dfe1e4', deep: '#c6c9cd', dark1: '#5a5f66', dark2: '#3a3e44', edge: '#a9adb2', ink: '#ffffff', headerInk: '#ffffff', emblem: '#e3e5e7', heading: '#3a3e44', button: '#4b4f55', buttonInk: '#ffffff', check: '#e4e6e8', watermark: '#4b4f55' },
};

export const paletteFor = (theme) => VOUCHER_PALETTE[theme] ?? VOUCHER_PALETTE.neutral;
