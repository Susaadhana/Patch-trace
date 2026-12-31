# Changelog

## Pre-submission polish

- A suggested probe now costs one hint instead of being free.
- The first system only offers single transformations.
- Patch descriptions are shown on phones and short laptop screens, with a more compact phone layout.
- Added a preview image for shared links.

## Challenge build

- Applied the supplied neon-laboratory visual design across home, gameplay, practice, leaderboard, help, and results screens.
- Added a seventh logic rule: an alternating **XOR mask** introduced in the final system.
- Reworked later levels so the displayed traces stay ambiguous until players run informative probes.
- Added deterministic probe guidance, rejected uninformative probes without spending a probe, and required a unique evidence-backed patch before diagnostics can run.
- Added a short first-play interactive tutorial with a 20-second timer and a skip option.
- Added shareable daily/round result text with a compact colored score grid.
- Reduced the number of visible starting traces in later levels to make mobile investigation less scroll-heavy.
- Standardized Daily Glitch seeds on UTC so the same date produces the same daily round across time zones.
- Expanded logic tests to cover all seven transformations, XOR behavior, daily reproducibility, distinct choices, and probe-based unique solvability across many seeds.
- Added local-only leaderboard/privacy notes, font-license notices, logic tests, and GitHub Pages deployment automation.
