# Flowthing portfolio — floating direction

Open `/IotDesignsystem/?concept=floating`. This is the approved portfolio home.
The floating hero composition, type, silver atmosphere, product UI objects and
soft background blur are preserved; the narrative continues below the hero.

## Information architecture

- Home (`?concept=floating`): attraction → assembly capability → system scale →
  product detail → design perspective → Playground CTA.
- System (`?concept=floating&page=system`): Foundations → Controls → Patterns →
  Screens → Assembly rules.
- Story (`?concept=floating&page=story`): problem → constraints → decisions →
  evidenced role and implementation scope → explicit limitations.
- Playground (`?concept=floating&page=playground`): choose a device preset, edit
  its JSON spec and inspect the assembled UI. Mapping, blueprint and validation
  evidence remain available in disclosure panels.

- Site composition: `src/site/pages/FloatingConcept.jsx` and its scoped CSS.
- Uses the actual product components inside ProductPreview's token boundary.
- Independent 8–17 second transform animations; static 1.6–3.5px blur only on
  distant, decorative objects. No blur on the readable headline or live controls.
- Pointer parallax has a small depth-dependent offset. Hover/focus pauses the
  object's float; a global pause control stops floating motion. OS reduced-motion
  preference disables float, transitions and pointer-follow updates.
- Temperature, power and curtain controls are interactive local examples, not
  connected devices. Background examples and the tall light ornament are inert
  and excluded from accessibility navigation.
- The mobile composition places the headline above the floating objects, rather
  than compressing the desktop arrangement around the text.
- Home does not claim the floating ornaments are generator output. The actual
  rule-based generator is the Playground and remains local: no AI service or
  physical device is connected.
- Navigation uses `history.pushState` and `popstate`, so direct URLs and browser
  back/forward navigation work without a router dependency.
