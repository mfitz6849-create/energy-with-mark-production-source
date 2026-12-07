# About Mark — verified personal photographs (31 October 2026)

This file records the owner's verified photo identities for the approved public biography. All seven original photographs are **present in the production source branch** at `assets/bio/`, verified in Git commit `c3fee3ba076b3b87d902bcec6a63c7b648004763`. The Cloudflare Pages check for this commit succeeded. Public custom-domain image HTTP responses and real mobile/desktop rendering have not been independently verified.

## Confirmed photo meanings

- `about-speedway-blue-96.webp` — the **blue #96 sprintcar Mark built himself from a bare chassis and raced**. This is the principal photo for the "What speedway taught me" chapter.
- `about-speedway-action-68.webp` / `about-speedway-white-68.webp` — white #68 car; among the other cars Mark still drives. Suitable secondary racing image.
- `about-speedway-yellow-96.webp` — yellow #96 car; among the other cars Mark still drives. Optional racing image.
- `about-baking-at-the-oven.webp` — photograph supplied by Mark showing hands-on work with bread at an oven; main baking chapter image.
- `about-freshly-baked-bread.webp` — freshly baked loaves; secondary baking chapter image.
- `about-wood-fired-oven.webp` — optional oven detail image.

Do not claim the bread photos were taken inside a former bakery business without further confirmation.

## Approved captions

Baking (primary): "Still enjoying the craft of baking — an important part of my working life for around 30 years."

Baking (secondary): "Attention to detail shows in the finished product."

Racing (primary): "The blue #96 sprintcar I built from a bare chassis and went on to race."

Racing (secondary): "Speedway is still part of my life. I continue to drive other racing cars."

## Publication scope

- Place the photos with chapter 01 ("Learning to do a job properly") and chapter 04 ("What speedway taught me") on `/about/`.
- Preserve the existing About Mark narrative, consent-based forms, SEO links and commission disclosure.
- Use responsive, labelled figures, lazy loading and native /assets/bio/ image files; no third-party tracking or hotlinked sandbox URLs.
- The user-designated private family and medical history must not appear.
- After any release, verify image responses, responsive image display and actual public deployment at `https://energywithmark.com.au/about/`; a GitHub commit is not evidence of publication.

## Static photo gallery release (31 October 2026)

The approved About page now contains **seven accessible native image/figure elements** in the appropriate story chapters. This removes dependency on the earlier `about-photo-v1.js` HEAD-request checks, which could hide genuine photos when a HEAD request fails. The dormant script remains in Git history but is not loaded. Each image has source-verified width/height, `loading="lazy"`, descriptive alternate text, and factual caption. The design uses `about-gallery-v2.css` to keep portrait baking images visible without forced wide cropping, and the blue #96 as the main racing photograph. A new content and image regression test protects this arrangement.

**Status:** Source code and assets confirmed, Cloudflare deployment and live presentation of this new static gallery must be checked after build. Do not claim a customer visit, successful image HTTP request or real-device layout inspection from the source check alone.
