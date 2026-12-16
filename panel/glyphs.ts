// The panel's drawn glyphs: constant SVG strings, never built from a file's text, so they are safe as markup.
// Colour comes from CSS through currentColor and the classes the panel puts around them.

const svg = (body: string, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

/** A status category's glyph: ring = to do, half = under way, dotted centre = in review, dashed = blocked, dotted = dropped, filled check = done. */
export const STATUS: Record<StatusCategory, string> = {
  todo: svg('<circle cx="8" cy="8" r="6"/>'),
  doing: svg('<circle cx="8" cy="8" r="6"/><path d="M8 4.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" stroke="none"/>'),
  review: svg('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none"/>'),
  blocked: svg('<circle cx="8" cy="8" r="6" stroke-dasharray="2.4 2.2"/>'),
  dropped: svg('<circle cx="8" cy="8" r="6" stroke-dasharray="1 2.6"/><path d="m5.5 10.5 5-5"/>'),
  done: svg('<circle cx="8" cy="8" r="6.75" fill="currentColor" stroke="none"/><path d="m5.4 8.2 1.8 1.8 3.5-3.7" stroke="var(--on-accent)" stroke-width="1.6"/>')
}

export const ICON = {
  add: svg('<path d="M8 3v10M3 8h10"/>'),
  refresh: svg('<path d="M13.2 6.5A5.3 5.3 0 0 0 3.3 5M2.8 9.5a5.3 5.3 0 0 0 9.9 1.5"/><path d="M13.5 2.5v4h-4M2.5 13.5v-4h4"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>'),
  back: svg('<path d="m9.5 3.5-4.5 4.5 4.5 4.5"/>'),
  chevron: svg('<path d="m6 4 4 4-4 4"/>', 12),
  down: svg('<path d="m4 6 4 4 4-4"/>', 12),
  close: svg('<path d="m4 4 8 8M12 4l-8 8"/>'),
  check: svg('<path d="m3.5 8.5 3 3 6-7"/>'),
  copy: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5"/>'),
  epic: svg('<path d="m8 2.5 5.5 3L8 8.5l-5.5-3z"/><path d="m2.5 8.5 5.5 3 5.5-3"/><path d="m2.5 11 5.5 3 5.5-3" opacity=".5"/>'),
  bug: svg('<rect x="4.5" y="5" width="7" height="8.5" rx="3.5"/><path d="M8 5v8.5M4.5 8H2.5M13.5 8h-2M4.8 11.5l-2 1M11.2 11.5l2 1M6 5a2 2 0 0 1 4 0"/>'),
  warning: svg('<path d="M8 2.5 14 13H2z"/><path d="M8 6.5v3M8 11.3v.2"/>'),
  folder: svg('<path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/>'),
  wrench: svg('<path d="M10.2 2.8a3 3 0 0 0-3.6 3.9L2.8 10.5a1.3 1.3 0 0 0 1.8 1.8l3.8-3.8a3 3 0 0 0 3.9-3.6l-1.8 1.8-1.6-.5-.5-1.6z"/>'),
  layers: svg('<path d="m8 2.5 5.5 3L8 8.5l-5.5-3z"/><path d="m2.5 8.5 5.5 3 5.5-3"/>'),
  task: svg('<rect x="3" y="3" width="10" height="10" rx="2.5"/><path d="m5.8 8.1 1.6 1.6 2.9-3.2"/>'),
  more: svg('<circle cx="3.5" cy="8" r="1" fill="currentColor"/><circle cx="8" cy="8" r="1" fill="currentColor"/><circle cx="12.5" cy="8" r="1" fill="currentColor"/>'),
  expand: svg('<path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/>'),
  rows: svg('<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>'),
  columns: svg('<rect x="2.5" y="2.5" width="3" height="11" rx="1"/><rect x="6.5" y="2.5" width="3" height="7" rx="1"/><rect x="10.5" y="2.5" width="3" height="9" rx="1"/>'),
  edit: svg('<path d="M10.5 2.5l3 3-7.5 7.5H3v-3z"/><path d="m9 4 3 3"/>'),
  user: svg('<circle cx="8" cy="5.5" r="2.5"/><path d="M3.5 13.5a4.5 4.5 0 0 1 9 0"/>')
}

/** What an item is, at the start of its row: an epic, or a story by its v7 type (story, spike, bug). */
export const TYPE_ICON: Record<string, string> = {
  epic: ICON.epic,
  bug: ICON.bug,
  spike: svg('<path d="M9 2 4 9h4l-1 5 5-7H8z"/>'),
  story: svg('<path d="M4 2.5h6.5L12 4v9.5H4z"/><path d="M6 6h4M6 8.5h4M6 11h2.5"/>')
}
