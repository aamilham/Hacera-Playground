// The pictures of the 42 tile faces. tiles/faces.webp has a small number in the corner of each tile, tiles/faces-plain.webp has none.
// Both files have 7 columns and 6 rows of 192 x 256 pixels, in the order of the tile numbers (see engine.js). The 3D tiles and the page use the same file.
export const COLS = 7, ROWS = 6;
export const sheetUrl = (corner) => `/games/mahjong/tiles/faces${corner ? '' : '-plain'}.webp`;

/** A tile for the page (not 3D). The picture comes from the CSS variable --atlas. */
export const tileHtml = (t, cls = '') => (t === null || t === undefined ? `<i class="tile back ${cls}"></i>` : `<i class="tile ${cls}" style="--x:${((t % COLS) / (COLS - 1)) * 100}%;--y:${(Math.floor(t / COLS) / (ROWS - 1)) * 100}%"></i>`);
