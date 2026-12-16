/* ==========================================================================
   Cyber_OS shared Tailwind theme
   --------------------------------------------------------------------------
   Load right after the Tailwind CDN script, instead of a per-page
   tailwind.config:
       <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
       <script src="assets/cyber-theme.js"></script>
   Every page then uses the same colours, fonts and shadows, so a
   "bg-surface-dark" card or a "text-primary" label looks identical
   everywhere. Colour names from the older pages are kept as aliases.
   ========================================================================== */
(function () {
  var C = {
    bg: '#070b0e', surface: '#0d1418', card: '#111a20', raised: '#16222a',
    cyan: '#25d1f4', purple: '#a855f7', teal: '#19e3b1', red: '#ff4d6d',
    amber: '#fbbf24', orange: '#fb923c', blue: '#38bdf8', pink: '#f472b6',
    ink: '#e6f1f5', muted: '#8aa0ad'
  };

  // Fonts: Heebo reads best for Hebrew, Space Grotesk for Latin headings, Fira Code for code.
  if (!document.querySelector('link[data-cx-fonts]')) {
    document.write('<link data-cx-fonts rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
      '<link data-cx-fonts rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;700;800;900&family=Space+Grotesk:wght@400;500;600;700&family=Fira+Code:wght@400;500;600&display=swap">');
  }

  window.tailwind = window.tailwind || {};
  window.tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        colors: {
          // core
          'primary': C.cyan, 'secondary': C.purple,
          'background-dark': C.bg, 'background-light': '#f5f8f8',
          'surface-dark': C.surface, 'card-dark': C.card, 'raised-dark': C.raised,
          'accent-green': C.teal, 'accent-red': C.red, 'accent-orange': C.orange, 'accent-amber': C.amber,
          'accent-purple': '#1a1230',
          // older names used by single pages
          'primary-glow': 'rgba(37, 209, 244, 0.3)', 'secondary-glow': 'rgba(168, 85, 247, 0.3)',
          'success': C.teal, 'terminal-green': C.teal, 'matrix-green': C.teal,
          'cyber-blue': C.blue, 'cyber-orange': C.orange,
          // Sentinel's palette mapped onto the same colours
          'galaxy-deep': C.bg, 'galaxy-core': C.surface, 'galaxy-bright': C.raised,
          'glass-surface': 'rgba(13, 20, 24, 0.6)', 'glass-border': 'rgba(37, 209, 244, 0.18)', 'glass-border-purple': 'rgba(168, 85, 247, 0.22)',
          'neon-cyan': C.cyan, 'neon-purple': C.purple, 'neon-pink': C.pink,
          'threat-crit': C.red, 'threat-warn': C.amber, 'data-stream': C.blue,
          'text-main': C.ink, 'text-muted': C.muted
        },
        fontFamily: {
          'display': ['Space Grotesk', 'Heebo', 'sans-serif'],
          'sans': ['Heebo', 'Noto Sans Hebrew', 'system-ui', 'sans-serif'],
          'mono': ['Fira Code', 'ui-monospace', 'monospace'],
          'headline': ['Heebo', 'Space Grotesk', 'sans-serif'],
          'code': ['Fira Code', 'ui-monospace', 'monospace']
        },
        boxShadow: {
          'cyan-glow': '0 0 20px rgba(37, 209, 244, 0.25)',
          'purple-glow': '0 0 25px rgba(168, 85, 247, 0.2)',
          'pink-glow': '0 0 15px rgba(244, 114, 182, 0.3)',
          'card': '0 1px 0 rgba(255,255,255,.04) inset, 0 18px 40px -18px rgba(0,0,0,.6)'
        }
      }
    }
  };
})();
