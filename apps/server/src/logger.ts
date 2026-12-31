import { createColorino, themePalettes } from 'colorino'

/**
 * The server's one logger (Simon's rule, 2026-12-31: colorino instead
 * of raw console calls and ad-hoc stderr writes). Catppuccin Mocha is
 * the house palette, passed as the palette argument on purpose: in
 * colorino 1.1.2 the `theme` option switches colour off entirely
 * (measured against the installed package, on a TTY and with
 * FORCE_COLOR), while the palette keeps the Mocha hex values and the
 * package's own colour-level detection. Colour appears when the
 * output is a colour-capable terminal and stays plain in the systemd
 * journal, which is the behaviour the package gives us.
 */
export const logger = createColorino(themePalettes['catppuccin-mocha'])
