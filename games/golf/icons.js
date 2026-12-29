// Card icons, 24 x 24. Stroke color comes from the text color.
const S = {
  es: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M12 6l-2-2m2 2l2-2M12 18l-2 2m2-2l2 2M6.8 9l-2.7.6M6.8 9L6 6.3M17.2 15l2.7-.6M17.2 15l.8 2.7M17.2 9l2.7.6M17.2 9l.8-2.7M6.8 15l-2.7-.6M6.8 15L6 17.7"/>',
  bom: '<circle cx="10.5" cy="14.5" r="6.5" fill="currentColor" stroke="none"/><path d="M15 9.5l2-2M17 7.5c1-2 2.5-1 3-3"/><path d="M20.5 2v1.5M22.5 4.5h-1"/>',
  tembok: '<path d="M3 6h18v12H3zM3 10h18M3 14h18M9 6v4M15 6v4M6 10v4M12 10v4M18 10v4M9 14v4M15 14v4"/>',
  tukar: '<path d="M4 8.5h14M14.5 5L18 8.5 14.5 12M20 15.5H6M9.5 12L6 15.5 9.5 19"/>',
  hantu: '<path d="M5 20V11a7 7 0 0114 0v9l-2.3-2-2.4 2L12 18l-2.3 2-2.4-2z"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor"/>',
  berat: '<path d="M8 9h8l3.5 11h-15z" fill="currentColor"/><circle cx="12" cy="6" r="2.7"/>',
  magnet: '<path d="M5 4v8a7 7 0 0014 0V4h-4.5v8a2.5 2.5 0 01-5 0V4zM5 8h4.5M14.5 8H19"/>',
  lompat: '<path d="M4 18c2-11 13-11 15-1M19.5 11.5L19 17.5l-5.5-2.4"/><path d="M3 21h4M16 21h5"/>',
  pusing: '<path d="M12 12a1.6 1.6 0 011.6 1.6c0 2-2 3-3.8 2.6C7 15.6 6 13 6.6 10.6 7.4 7.4 10.6 6 13.6 6.8c4 1 5.8 5 4.8 8.8-.7 2.800-2.900 4.800-5.600 5.400"/><path d="M4 4l1 2M20 3l-1 2M3 19l2-1"/>',
  rantai: '<path d="M10 8.500L12.500 6a3.900 3.900 0 015.500 5.500L15.500 14M14 15.500L11.500 18A3.900 3.900 0 016 12.500L8.500 10M9.500 14.500l5-5"/>',
  cermin: '<path d="M12 2.500a6 7.500 0 010 15 6 7.500 0 010-15zM12 17.500V22M8.500 22h7M9.500 11l4-5M11.500 13l2.500-3"/>',
  copet: '<path d="M4 20c0-4 1-7 3.500-9l4-3.500c1.200-1 2.700.6 1.600 1.800L11 11.500h7.500c1.700 0 1.700 2.400 0 2.400H15c1.500 2.500-1 6.100-4 6.100z" fill="currentColor"/><circle cx="18" cy="6" r="3.200"/>',
  kentut: '<path d="M7 18a4 4 0 01-.500-8 5 5 0 019.600-1.200A4.200 4.200 0 0117 17c-1 0-1.800-.300-2.500-.900A4 4 0 017 18z" fill="currentColor"/><path d="M19.500 19.500h2M17 21.500h2.500"/>'
};
export const icon = (id) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${S[id]}</svg>`;
