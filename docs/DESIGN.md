# Nivaala · Twiggy Genie design system

Design for someone choosing dinner with one hand. Lead with the meal and the current decision. Use the restraint and consistent hierarchy from the Shivam Mer portfolio study. Create an original ordering experience.

## Composition

- Desktop 1440 × 900. Compact 64px header with Twiggy wordmark, delivery locality, orders and profile. Center a conversation up to 720px wide beside a 344px receipt cart. Use a 40px gap. Recent conversations open on demand. No permanent admin sidebar.
- Mobile 390 × 844 and 360 × 800. Single conversation with 16px gutters. Keep a compact “1 item · ₹272” cart control above the composer. Open an accessible bottom sheet with total, preview, edit and confirmation. Keep the keyboard and safe area clear of actions.
- First visit asks for delivery locality and preferences. Start the ordering surface with a short direct prompt and a single input. Show up to three contextual suggestions. Returning users can revisit a real delivered meal.
- Populated view puts one recommendation first. Use a restrained illustration or licensed real dish image when available. Omit placeholders. Display dish, restaurant, ETA, price and one sentence of fit. Keep actual action trace expandable. No decorative metrics, animated blobs or gradients behind chat.
- Cart uses aligned numerals and a simple divider above total. The preview shows item quantities, total and destination. Label the action with the exact amount. Keep the second high-value approval visually distinct.

## Typography and motion

Use a humanist sans such as DM Sans for UI and a restrained serif such as Fraunces for a short brand or menu heading. Include system fallbacks. Use Noto Sans Devanagari if Devanagari support is added. Use tabular amounts and wrap long Hindi or English names. See web/src/styles/tokens.css. Check text contrast and never communicate safety through color alone.

Use CSS for press feedback and Motion for React for the cart drawer and layout transitions if necessary. Keep text stable during streaming. Show only real progress. Honor reduced motion. Avoid repeated page entrances. No mandatory 3D, typing effects or scroll hijacking.

## Reference workflow

Use Taste Skill for one initial direction if available. Save decisions here so every coding assistant shares them. Use Emil Kowalski’s interaction guidance, Impeccable for critique and accessibility, then Playwright to compare screenshots and verify flows. Use 21st.dev and React Bits for references only. Verify licenses for assets. No need for a Figma integration without a Figma source. Keep one motion library.

## Screenshot checklist

At 1440, 1024, 390 and 360px capture search, recommendation, populated cart, refused edit, preview, high-value approval, tracking, no results and provider unavailable. Check keyboard navigation, focus return, 200% zoom, scroll position, touch targets, reduced motion and offline recovery. Run browser tests on deterministic seeded data, then repeat a real live flow. Review screenshots before accepting new baselines.

## Colour and layout reference

The canonical values live in [tokens.css](../web/src/styles/tokens.css). Use Tailwind utilities mapped to those variables. Use Lucide icons paired with clear labels.

| Purpose | Value | Usage |
|---|---|---|
| Paper | #FAF8F3 | Main canvas |
| Surface | #FFFFFF | Menu, cart and sheets |
| Ink | #211E19 | Headings, body and totals |
| Muted | #625D55 | Secondary metadata |
| Line | #DED9CF | Decorative separators |
| Action | #A63813 | Primary action with white label |
| Success | #23623F | Matched constraints and completed steps |
| Error | #9E2424 | Blocked edits and explanatory text |
| Focus | #23579D | Keyboard ring |

Use 14/16/20px for captions, body and dish names, fluid 28–40px headings. Spacing steps are 4, 8, 12, 16, 24, 32 and 40px. Use 10px controls, 20px sheets and minimum 44px touch targets. Press feedback 100ms, reveal 180ms and sheet movement 240ms. Use the existing ease-out curve and zero duration under reduced motion. Keep primary actions visible with the mobile keyboard open.

## Demonstration storyboard

1. Returning user sees “What sounds good?” and delivery locality. Ask for spicy veg under ₹300 with no peanuts.
2. When eligible, show D2114 with ₹272, 4/5 spice, ETA and “No peanuts listed”. Explain remaining ₹28. Never claim guaranteed allergen safety.
3. Ask for two. Display ₹544 versus the ₹300 cap, retain one and offer a validated alternative. No silent change.
4. Show the preview with address summary and exact total. Require deliberate approval. Above INR 2000 show the same total again and require a separate second approval. After expiry or edits show a new preview. Announce status through a polite live region and recover on refresh.
5. Verify equivalent Hinglish text on errors, alternatives and confirmation. Review focus order, large text, loading, retry and empty states.

Taste Skill, Impeccable and Emil Kowalski's guidance are optional design references. If unavailable, use the checks here. No dependency on a paid plugin. Defer GSAP, Three.js, Three UI and MotionSites. Use Figma MCP only with an actual design file. Playwright screenshots and interaction checks are planned evidence. No visual tests have run on the future UI.
