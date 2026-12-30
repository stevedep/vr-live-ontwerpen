/* "Herlaad" in het handmenu: nodig als er iets in web/js veranderd is dat niet live bijwerkt. Je gaat even uit VR; daarna weer op start drukken. */
LIVE.menu('herlaad', 'Herlaad', () => { try { window.SCHETS_WERELD?.uit?.(); } catch (e) {} setTimeout(() => location.reload(), 200); });
