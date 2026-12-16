# Flux3D printer landing page plan

## Reference and brief

Reference: `/home/rutik-thitame/Downloads/gemini_generated_video_57e5b910.mp4` (approximately 10 seconds). The portrait video records a landscape website on a laptop. The room, laptop, hand, and “Websites in 2027” label are capture context; the website itself is the design reference.

The user requested manufacturer-original Bambu Lab X2D and Bambu Lab A1 with AMS lite, and explicitly excluded the robotic-arm printer shown in the source. The X2D leads the opening. The A1 Combo appears in the cream reveal and in the final multicolour-print close-up.

## What to carry over

1. Open on the short all-caps “THE OUTCOME.” headline, a wide product image, pale warm background, small studio footer, and fixed blue quote tab at the right edge.
2. Scroll the opening image away and reveal a large A1 Combo on cream. Keep the object centered and use a pale oversized Flux3D wordmark behind it.
3. Carry the printer upward as the page changes to a dark field. Let the service headline and a short explanatory paragraph enter below it.
4. Present three square service cards in a horizontal desktop row: multicolour printing, rapid prototyping, and on-demand production. Use short readable HTML copy and simple illustrative icons.
5. Return to cream for “PRECISION & QUALITY AT EVERY LAYER.” Pair the copy with a close-up of the A1 printing a multicolour part.

The source uses controlled scroll timing, a pale-to-black transition, oversized background typography, and a persistent blue quote tab. Recreate those cues with native scrolling and CSS; keep copy, links, and controls as HTML.

## Flux3D implementation

- Use the Bambu Lab X2D in the opening hero, with a yellow sample and restrained colour spools.
- Use the complete Bambu Lab A1 Combo cutout, including its four-spool AMS lite, for the cream reveal.
- Use an A1 multicolour printing close-up for the final quality scene.
- Keep the sticky scroll sequence on desktop and phone-sized screens. At short viewport heights and when reduced motion is requested, stack the scenes in document order. Honor reduced-motion preferences.
- Keep the existing shop and lower-page content reachable after the reference sequence. Preserve the quote and service destinations.
- Do not include any robotic-arm printer imagery or substitute another printer model.

## Review and acceptance

- The desktop first viewport opens on the X2D; the A1/AMS lite appears in the reveal; the final printing shot is visibly multicolour.
- The three service cards and persistent quote link remain reachable and correctly linked.
- Mobile layout has no horizontal overflow, preserves the scene order, and respects reduced motion.
- Build succeeds; check the sequence and navigation in Chromium at desktop and narrow mobile sizes.
- Confirm commercial reuse rights for manufacturer product photography and video before publishing. The media source list and current rights status are in [landing-media.md](landing-media.md).
