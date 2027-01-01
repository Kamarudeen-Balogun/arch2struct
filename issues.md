# Arch2Struct — Issues Tracker

**Rule (Chief, 1 Jan 2027 ~10:55 WAT): always keep a file that stores the
issues, so the work can be tracked, and check that an issue is fixed
before marking it done.**

This file is that tracker. Every issue found on the Arch2Struct website
goes here. No issue is marked done from the harness alone.

## The done rule

An issue is marked **DONE** only when it has been verified **FIXED on the
LIVE site** — at **desktop width AND at 390px** (phone width) — by a live
browser check, not by the harness. The harness passing is not enough: the
harness has claimed things fixed before (the frame fit, the member pop-up,
the landing animation, the 3D member click, the cube face snap) that were
still broken on the live site. So:

- **OPEN** — found, not yet fixed.
- **IN PROGRESS** — being fixed (in the fix round).
- **FIXED (harness only)** — the fix is built and the harness passes, but
  it has NOT been verified on the live site yet. This is NOT done.
- **DONE** — verified FIXED on the LIVE site, at desktop AND 390px. The
  live check that verified it is named (date, browser, width).
- **BLOCKED** — cannot be fixed yet; the reason is written here.

When a fix is pushed, the issue moves to FIXED (harness only). When the
live-browser re-check confirms it on the live site at both widths, it
moves to DONE. If the live check finds it still broken, it goes back to
OPEN with the new finding added.

## A. Live re-check defects (found 1 Jan 2027 ~05:34–05:38 WAT, owner's
## laptop browser, window 546×858 px at the ~390px breakpoint)

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| A1 | Frame 3D model ENTIRELY MISSING — blank grid, no frame/beams/columns at all, Fit does nothing, zoom only changes the % readout. Worse than the 00:36 WAT check, when a corner peeked in. | FIXED (harness only) | Fix 3fa1adab; live check owed |
| A2 | Editor plan does NOT fill the worksheet — small rectangle in the middle of a large empty grid (~1/4 of worksheet height); Fit only resets zoom to 100%, never enlarges. | FIXED (harness only) | Fix 74ac5aad; live check owed |
| A3 | Editor has NO X/Y readout (zoom % is live, wheel zoom + drag-pan work). | FIXED (harness only) | Fix 74ac5aad; live check owed |
| A4 | Member pop-up is a LARGE bottom sheet (~bottom half), not a small beside-member card. Beam/slab/stair clicks not individually verified. | FIXED (harness only) | Fix d51cc1a5; live check owed |
| A5 | Overflow/clipping at narrow width: ribbon wraps to two rows, F3 (26) tab clipped by the FAIL badge, status bar truncated, drawing tabs scroll off right, header title truncated, landing example filename runs off edge, tree drawer has its own horizontal scrollbar. | FIXED (harness only) | Fix 99cf1be3; live check owed |
| A6 | Bottom nav overlaps landing content — covers the "See examples" hero button and cuts off the third how-it-works card's text. | FIXED (harness only) | Fix 99cf1be3; live check owed |
| A7 | Tree hidden on first load (at this width it is the mobile drawer, so desktop is unverified). | FIXED (harness only) | Fix 2ce5b33c; live check owed |
| A8 | Cube still clipped by the scrollbar and ended up half-hidden behind the Fit toolbar after dragging. | FIXED (harness only) | Fix 230c5fb9; live check owed |
| A9 | Back-to-Editor bar restores only PARTIALLY — ribbon tab reset to Model, C14 selection lost. | FIXED (harness only) | Fix d51cc1a5; live check owed |
| A10 | No pan clamping — the plan can be dragged mostly off-canvas. | FIXED (harness only) | Fix 74ac5aad; live check owed |
| A11 | Dashboard card shows "87 beams" vs the engine's 91 — discrepancy to verify. | FIXED (harness only) | Fix 99cf1be3; live check owed |
| A12 | Tree desktop verification — the tree was not verified on a true desktop width (both checks rendered at 546×858 px, ~390px breakpoint). A true desktop-width check is still owed. | OPEN (in fix round) | — |

Already verified fixed in that re-check (do not re-do; re-confirm in the
final live check): Editor View → Fit stays in place (never navigates);
editor zoom % live; wheel zoom + drag-pan work; origin marker "Origin
(0, 0)" present and moves with pan; Frame "Back to Editor" bar exists;
Frame hint fully visible, zoom % works; bottom nav fixed and visible on
Editor/Frame/dashboard/landing with 5 stages and correct active stage;
dashboard mobile header + search + real counts present; landing hero
headline fully readable, cards present.

## B. Project scoping and close-project

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| B1 | PROJECT SCOPING — NO LEAK. Everything about a project must remain only inside that project and not leak out. The bottom nav (Editor, Checks, Detail, Settings) and every working route must NOT show the flagship's data before the user opens a project. Fix: exactly ONE "open project", set ONLY by an explicit open action (tapping a project/example card, wizard/import, or an explicit Open) — never by a nav tap, a default, "most recently updated", or the landing preview. The open project persists across reloads and the app restores it (continuity, not a leak). On first load after the fix there is NO explicit open record, so the owner sees the empty state ONCE, taps the flagship once, and from then on it is restored. Closing is explicit. When NO project is open, every working route (Editor, Checks, Detail, Settings, Report, Issue, Audit, Export, Footings, Roof Truss, 3D Frame) shows an EMPTY STATE ("No project open" + a button to Projects and a labelled button to open the flagship example) — no plan, no members, no counts, no FAIL status, no tree, no tabs, no status-bar project figures. Remove the nav fallbacks that open the flagship on their own. Audit every place that reads project data to read the OPEN project only. Verify: (a) fresh state — no flagship data anywhere, empty state shown, nav taps do not open a project; (b) open the flagship — its data shows; (c) reload — the flagship is restored; (d) go to Projects and back — still open; (e) close it — empty state again; (f) open a different project — data switches; (g) reload with no open project — empty state persists. | FIXED (harness only) | Fix dd3d1896; live check owed |
| B2 | CLOSE PROJECT — HOW. A close (×) icon button in the top bar next to the project name, tooltip "Close project" (desktop and mobile); a "Close project" item in the project/overflow menu; and a "Close" action on the open project's card in the Projects list (only while it is the open one). On close: the open-project record is cleared (not restored on reload), the user lands on the Projects list, and every working route shows the "No project open" empty state. No confirmation dialog — closing is reversible (just re-open it). CLOSE ≠ DELETE: the project stays in the Projects list with all its data; re-opening restores it exactly. Deleting is separate and stays gated. | FIXED (harness only) | Fix dd3d1896; live check owed |

## C. Editor / worksheet

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| C1 | BLANK STOREY BUTTONS. On the live Editor, the three storey buttons (Ground / First / Second) are BLANK — no labels at all (two white/empty, one solid dark red for the selected storey). The user cannot tell which button opens which storey. Fix: every storey button must show a clear readable label (storey name, plus member count if it fits) with proper contrast in both selected and unselected states. The labels are missing entirely, not just clipped. Verify at 390px AND desktop (the buttons were labelled on desktop in one screenshot and blank in another — width-dependent). | FIXED (harness only) | Fix d51cc1a5 — no code defect; screenshot was a stale deploy; live check owed |
| C2 | CLEAN WORKSHEET — Stitch design as the target. The worksheet (drawing) must dominate and fill the space, the page must not scroll, no blank area. Every chrome row (top bar, ribbon, pipeline strip, status bar) is ONE compact line, no wrapping, no truncation. The bottom status bar holds ONLY the Stitch items in one line (FAIL count, member counts, unresolved load, Keys hint, "Continue to Loads →") — no duplicated readouts as permanent fine print (the live zoom % lives in the corner zoom control, the X/Y readout lives there or on hover, not as a permanent status-bar item). Remove any element on the live Editor that is not in the Stitch design and does not serve the drawing task (audit and list removals — the command line stays as ONE compact row because the owner explicitly asked for it, and the bottom nav stays on mobile). The right panel stays hidden until a member is selected. Never copy the Stitch numbers — the live site uses the real engine data. | FIXED (harness only) | Fix 74ac5aad; live check owed |
| C3 | LIVE-VS-STITCH GAPS (from the owner's screenshot of the LIVE Editor, desktop wide). (1) THE DRAWING IS EMPTY — the worksheet shows a large empty white rectangle with only a ruler and a tiny origin marker; no plan, no beams, no columns, no rooms. The status bar proves why: "X 1864 mm · Y -22891 mm" — the view is panned ~22.9 m below the origin, so the plan is far off-canvas. (2) THE RIBBON IS EXPANDED (two rows) — Home/Model/Loads/Design/View/Export plus a "Tools" and a "Details" button, then FILE (+ New, Open, Save), PROJECT (Dashboard), WORKSPACE (Switch project, Import plan, Keyboard shortcuts), EDIT (Undo, Redo). The Stitch design has it collapsed to the category tabs only, ONE line. (3) LEFT SIDE HAS EXTRA / CUT-OFF VERTICAL STRIPS — a very narrow strip with icons cut off at the left edge (partial diamond, "S", "S", house "F", gear "F") and a vertical scrollbar, next to the CAD tool rail. The Stitch design has ONE clean 48px rail with 5 icons. (4) TOP BAR HAS EXTRA ICON BUTTONS + A TRUNCATED TITLE — three extra icon buttons between Checker and Export (hamburger, list, up-arrow), and "2-Storey Apartment Blo..." cut mid-word. (5) STATUS BAR OVERLOADED — ~9 items ("2 storeys · Saved · 23:42 · X 1864 mm · Y -22891 mm · Zoom 100% · ✗ FAIL — 16 members fail · [Details] [Keys] · Continue to Loads → · [dropdown]"). The Stitch bar has only 5 items in one line. Trim to the Stitch items; move X/Y + Zoom out (they live in the corner control); Details/Keys do not belong in the status bar as buttons; "Saved · 23:42" and "2 storeys" do not belong there either. (6) A FLOATING "^" BUTTON on the right edge, mid-height — extra, not in the Stitch design. (7) STOREY BUTTONS — WIDTH-DEPENDENT BLANK DEFECT (labelled on desktop, blank on narrow/phone width). Verify at BOTH widths. (8) TOO MANY ROWS AT THE BOTTOM — view tabs + storey buttons, drawing, open-drawings tabs, command line, status bar. The command line and open-drawings tabs are legitimate (owner asked for the command line; tabs are per the directives) — keep each ONE compact row — but the overall height must still let the worksheet dominate and the page must not scroll. | FIXED (harness only) | Fix 74ac5aad; live check owed |
| C4 | LANDING PAGE ANIMATION — NOT VISIBLE. The owner saw NO animation on the landing page, and the live-browser check (1 Jan ~07:11–07:15 WAT) confirmed it: on a fresh reload the hero headline was already fully visible (no word-by-word reveal); scrolling showed the cards fully formed (no fade/slide); hovering the hero CTA produced no sweep or press effect; hovering a card produced no lift or glow. The page is static. Item 3's effects (commit 79104008) are NOT working on the live site. The animation must be VISIBLE and OBVIOUS (hero word reveal on load, scroll reveals, CTA sweep, card glow/lift) — if an effect is too subtle to see, it does not count as done. | OPEN (in fix round) | — |
| C5 | MIDDLE-MOUSE DRAG PAN — DOES NOT WORK. Pressing and holding the middle mouse button (wheel button) and dragging does NOT move the drawing on the live site. It must pan exactly like ProtaStructure (press the wheel, drag, the drawing follows, release to drop). Wheel-roll zoom and left-drag pan were verified working; the middle button specifically is the defect and needs a real-mouse verification (browser automation cannot simulate a true middle-button hold-and-drag). | FIXED (harness only) | Fix 74ac5aad; real-mouse confirmation owed |
| C6 | PROTA-LIKE SIDE TOOLS — SURFACE, DO NOT ADD DUPLICATES. The side tools ALREADY EXIST: a Pan tool (H, hand icon) in the left Drawing-tools rail (works — clicking it showed the toast "Pan: drag the plan to move it."); a "More tools" (…) button opening a "View tools" panel (Grid, Snap to grid, Show gridlines, Zoom to 100%, Zoom to fit, Zoom in, Zoom out, Layers); and floating "Plan zoom controls" at the bottom-left (Fit, Zoom out, "100%" readout, Zoom in — Fit works). The problem is the zoom tools are hidden behind "More tools" — they are not obvious. Fix: SURFACE the existing pan/zoom/fit tools so they are visible without opening a menu. Do NOT add duplicates. | FIXED (harness only) | Fix 2ce5b33c; live check owed |
| C7 | LEFT SIDEBAR — VERY COMPLICATED AND NOT REALLY VISIBLE INITIALLY (owner's report). DISCREPANCY: the browser (desktop) found the "Structure tree" VISIBLE on first load and "a simple, readable, collapsible tree — not complicated". Likely causes: (a) the owner was on the PHONE / 390px, where the tree is a hidden drawer; (b) the owner means the far-left narrow strip with CUT-OFF icons in his earlier screenshot. Fix: check at 390px AND look at the far-left cut-off strip; simplify the tree (fewer, clearer levels — project > storey > member type > member, with counts, plain labels) and make it VISIBLE on first load on desktop (one obvious tap to open as a drawer on mobile). Do not rebuild the desktop tree (the browser found it simple and visible there). | FIXED (harness only) | Fix 2ce5b33c; live check owed |
| C8 | PROPERTIES FAB FLOATS OVER THE BOTTOM NAV (found by Worker 5, 1 Jan ~10:24 WAT — NOT fixed). On project pages the Properties FAB (`right:16px;bottom:16px`, z 9990) floats over the bottom nav's Settings item, contradicting the code comment claiming it lives in the top bar. Needs a placement decision: top-bar flow squeezes the title/Export; `bottom:72px` covers the status-bar Continue link. Fix: choose a placement where the FAB does not cover the bottom nav or the status bar, and update the code comment. | FIXED (harness only) | Fix 2ce5b33c; live check owed |

## D. Landing page

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| D1 | LANDING PAGE RETOUCH — STITCH DESIGN NOT FOLLOWED. The landing page was built as a simplified version and never rebuilt screen-by-screen against the Stitch landing design. The Stitch landing page (stitch-exports/full/stitch_arch2struct_web_app_redesign/landing_page_desktop/code.html, 848 lines; plus landing_page_mobile) has a SPLIT CAD PREVIEW HERO (text + CAD preview side by side, Upload and Export buttons opening modals), feature / how-it-works sections, and a FULL PRODUCTION SITEMAP FOOTER. The live landing page has only a simpler hero and a separate preview card — not the split hero, not the full feature sections, not the full sitemap footer. Retouch: rebuild the live landing page to match the Stitch landing design's layout and sections, using REAL data — never the Stitch static numbers; do BOTH desktop and mobile, no overflow at 390px. THEN retouch EVERY other live route against its Stitch screen. EXCEPTION: sign-in is REMOVED — do NOT rebuild the sign_in_cloud_sync screen; that route redirects to #/app. Do NOT add Pricing, Changelog, or Sign in / Sign up as new pages. | OPEN (in fix round) | — |
| D2 | EXACT STITCH — SAME ICON, SAME SYMBOL, SAME DIMENSIONS (Chief, 1 Jan ~08:22 WAT). Use the Stitch code.html files as the TEMPLATE — do not rebuild a page from scratch and "match" it loosely. Take the Stitch code.html for that screen and use it as the base. Copy the structure, the classes, the icons (Material Symbols), the symbols, the DIMENSIONS, the spacing, the colours, the fonts, and the sections EXACTLY as they are in the Stitch code.html. Same icon, same symbol, same dimensions. The ONLY things that change from the Stitch code.html are: (a) the FIGURES — replace the Stitch static/hard-coded numbers with the REAL engine data (never copy Stitch's static numbers); (b) the owner's explicit decisions — remove Examples, do NOT add sign-in, keep the owner's explicit additions (command line as ONE compact row, open-drawings tabs as ONE compact row, bottom nav on mobile, project scoping, close-project, the Design & Detailing phase, the Inputs system); (c) the full-scan removal list and the surfacing list. Everything else comes DIRECTLY from the Stitch code.html. Do NOT simplify a Stitch screen. Do NOT add anything not in the Stitch code.html (unless it is one of the (b) items). Landing page FIRST, exactly this way, then every other page the same way. Verify each page against its Stitch code.html in the harness + live-browser re-check at desktop AND 390px. NOTE: the landing redesign is NOT done — it has not been built or pushed yet; the live site is still the OLD landing page. | OPEN (in fix round) | — |

## E. Plan drawing — all floors

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| E1 | PLAN DRAWING INCOMPLETE + DIMENSIONS WRONG — GROUND FLOOR (Chief, 1 Jan ~08:22 WAT, screenshot image-386b7712.png). (1) THE DISPLAY IS NOT COMPLETE / CUT OFF — the plan is cut off on the LEFT and TOP (the title is cut: "- 2-Storey Apartment Block with Ground-Floor Parking", the beginning missing; "HELPER'S ROOM - 1" cut off at the left edge; the "A" grid and C1/C8 columns at the very left edge, partially visible). The whole plan plus title, rulers and dimension lines must be fully visible, nothing cut off. (2) ROOM LABELS WRONG / MISSING — many rooms say "Unlabelled" (at least five or six), even though the room names come from the drawing (room-label import rule: room names on the imported drawing must come through as the room labels and survive cleanup). Labels that ARE there are CUT OFF: "'S ROOM - 2" ("HELPER" hidden/cut) and "ELPER'S ROOM - 4" ("H" cut off at the right edge). Every room with a name in the drawing must show that name, fully, not cut off, not "Unlabelled". (3) RULER / GRID DOES NOT ALIGN — the top ruler shows 0, 5, 10, 15, 20, 25, 30, 35, but the plan's left edge is LEFT of the ruler's 0, and the ruler runs to 35 m while the building is 27.1 m wide (bottom dimension says "27.1 m"). The ruler's 0 must be at the plan's left edge and the ruler must match the 27.1 m width. The grid labels (A–J across the top, 1–4 down the left) overlap the column labels (C1, C2, …) and are partially obscured — grid lines must align with the actual column lines and labels must be clear without overlapping room or column labels. (4) ORIGIN MARKER ("Origin (0,0)" with red X and green Y arrows) is at the top-left but the plan's corner is NOT at the origin — the plan is offset; the origin must agree with the plan's corner. (5) COLUMN LABELS (C1–C22) overlap room labels or grid lines in places; they must be clear. | FIXED (harness only) | Fix 6b66e7cf; live check owed |
| E2 | ALL FLOORS RENDER WRONG — COMPARE TO THE ARCHITECTURAL DRAWING (Chief, 1 Jan ~08:23 WAT). The ground-floor defects (E1) apply to ALL THREE FLOORS (Ground, First, Second), not just ground. The architectural drawing is still here: the DWG ~/workspace/user/files/Complete_2_Storey_CAD_FILE_11_7gl2.dwg (4,558,987 bytes), plus a converted DXF ~/workspace/arch2struct/acceptance/Complete_2_Storey_CAD_FILE_11_7gl2.cadkit.dxf, the codebase's DWG/DXF handling (mvp/js/dwg.js, mvp/js/dxf.js, acceptance/convert-dwg.cjs), and a BMP ~/workspace/user/files/Complete_2_sorey__12_568l.bmp. FIX: for EACH floor, compare the rendered plan against the architectural drawing (DWG / converted DXF) — the outline/shape of the building and every room, the dimensions (building 27.1 m × 9.01 m; every wall length, room size and span must match the drawing), the room names (every room with a name on the drawing must show it, fully, not "Unlabelled" and not cut off), the column positions (on the correct grid intersections), the grid lines (A–J, 1–4) aligned with the actual column lines, the stairwell, terrace, parking and every other space in its correct place and size. Determine whether the error is in the EXTRACTION (the DWG data misread) or the RENDERING (the data correct but the SVG draws it wrong — wrong scale, wrong offset, clipped, labels misplaced) — or both — and fix the actual cause. Verify in the harness against the REAL flagship plan data for ALL THREE floors + live-browser re-check at desktop AND 390px, floor by floor. | FIXED (harness only) | Fix 6b66e7cf; live check owed |

## F. 3D Frame

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| F1 | CANNOT CLICK AND INSPECT A MEMBER IN THE 3D VIEW (Chief, 1 Jan ~09:42 WAT, screenshot image-a68b29e8.png). Clicking a beam, column, slab, stair or footing in the 3D Frame view does NOT open the member pop-up/inspect. In the 2D plan it does. Item 2 (commit ec2e33ce) claimed "frame/footing/roof taps open the same pop-up" and the harness covered it, but the owner confirms it does NOT work live. FIX: clicking ANY member in the 3D Frame view must open the SAME small member pop-up as the 2D plan — anchored at the click point, showing that member's relevant fields from the real design run, editable inline, not a modal, closing when clicking elsewhere. Verify by actually clicking a member in the 3D view on the live site, not by the harness alone. | FIXED (harness only) | Fix 230c5fb9; live check owed |
| F2 | NAV CUBE INCOMPLETE + TAP-TO-ORIENT BROKEN (Chief, 1 Jan ~09:42 WAT, screenshot image-a68b29e8.png). The cube at the top-right is CUT OFF at the top (the "Top" face label is clipped by the viewport edge, part of the cube off-screen). And tapping a face does NOT orient the view: tapping "Front" does not orient to front; only drag-to-rotate works. FIX: (a) the cube must be FULLY VISIBLE — reposition it so no face or label is cut off by the viewport edge at desktop AND 390px (all faces — Top, Front, Side, Iso — and their labels fully visible); (b) tapping a face MUST orient the view to that face — tap "Front" and the camera snaps to the front elevation, tap "Top" and it snaps to the top/plan view, tap "Side" and it snaps to the side elevation, tap "Iso" and it returns to the isometric view. The face snap was harness-covered but never live-verified — the owner confirms it does not work live. Verify by actually tapping EACH face (Top, Front, Side, Iso) on the live site. | FIXED (harness only) | Fix 230c5fb9; live check owed |
| F3 | STRAY COLUMN STANDING ALONE IN THE 3D VIEW (Chief, 1 Jan ~09:43 WAT, screenshot image-a68b29e8.png). At the top-right of the model, a tall dark column sticks up well above the roof slab, standing alone and separated from the main structure; it does not belong there. The owner thinks it may come from the bad drawing/extraction. Do NOT assume that — check whether it is an extraction error (a column extracted at the wrong coordinates/height), a 3D rendering error (a column rendered at the wrong height/position), or a column from the wrong storey at the wrong level, and fix the actual cause. After the fix, the 3D model must show only the columns that belong to the structure, each in its correct position and height, with no stray column above the roof or standing alone outside the structure. Verify on the live site at desktop AND 390px. | OPEN (in fix round) | 3D worker 230c5fb9: mechanism identified (stored y≈−20 geometry); column NOT removed — live check must tap it, record ID/floor/position, remove at source |

## G. Member selection and pop-up

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| G1 | MEMBER SELECTION ON THE DRAWING IS BROKEN (Chief, 1 Jan ~09:45 WAT). Any click automatically shows a COLUMN no matter what was clicked; SLABS cannot be selected at all (clicking a slab shows a column or nothing); BEAMS sometimes show as a COLUMN. FIX: correct the hit-testing so a click opens the pop-up for the member ACTUALLY under the cursor — beam → that beam, column → that column, slab → that slab (slabs MUST be selectable), wall/stair/footing → that member — never a default column; where members overlap, pick the topmost/nearest member whose shape the cursor is actually inside. Applies to the 2D plan (where the owner found it) and to the 3D view too if the same wrong-pick happens there. Item 2 claimed the pop-up opens the clicked member and the harness covered it, but the owner confirms the selection is wrong live. Verify by actually clicking EACH member type (beam, column, slab, stair, wall) on the live site. | FIXED (harness only) | Fix d51cc1a5; live check owed |

## H. Removal — full scan (owner authorized 1 Jan ~07:18 WAT)

The full-scan audit is ~/workspace/arch2struct/full-scan-unnecessary.md
(465 lines, 1 Jan ~07:10 WAT). The owner said: "so judge yourself on the
removal and remove any unnecessary stuffs." Judgment principle: remove
what is NOT in the Stitch design when it is a duplicate, a dead feature,
a hidden page duplicating a real page, or a per-member hand-sizing form.
Keep what IS in the Stitch design unless the owner explicitly decided
otherwise (Examples). Surface genuine controls that are buried, do not
delete them. Verify-first items are verified before removal.

| ID | Issue | Status | Verified |
|----|-------|--------|----------|
| H1 | REMOVE the ~145 REMOVE items grouped by route in the audit §3, EXCEPT: How (`#/how`) and FAQ (`#/faq`) routes — KEEP (the owner only removed Examples; How/FAQ are in Stitch and he has not decided to remove them); the verify-first items — VERIFY before removing (see H4); items already being fixed in the fix round — do not double-count (project-scoping / mobile bottom nav, status-bar trim, ribbon collapse, blank storey buttons, clean-worksheet pass); landing-page items that overlap the Stitch landing retouch — handle as part of the retouch, not as separate removals. | OPEN (in fix round) | — |
| H2 | REMOVE the routes/pages flagged for removal or merge EXCEPT How/FAQ: Examples (`#/examples`) — already decided by the owner (remove); signin/signup routes (redirect-only dead routes); Audit (`#/audit`) — MERGE into Issue as a "History" section; Dashboard "Shared with you" section (a feature that does not exist); the ~10 whole sheets/modals that are hidden pages duplicating real pages (Switch project, Import, Canvas loads, Warnings, Checker drawer, Export modal, Trace popover, BBS preview, More tools, Status details, Layout settings) — remove the sheets, but SURFACE the genuine controls inside them (Snap, layers) per H5. | OPEN (in fix round) | — |
| H3 | REMOVE the per-member "Edit this …" forms on every design page (audit §3.26) — the biggest single violation. The one-tap Fix-it buttons stay (they already do the correction). | OPEN (in fix round) | — |
| H4 | VERIFY FIRST (remove only if verification confirms unnecessary; if inconclusive, KEEP and report): ribbon Save button (verify no edit path leaves unsaved state); Design-code select BS 8110 / Eurocode 2 / ACI 318 (verify EC2/ACI are actually implemented — if BS 8110-only, remove); Profile Email field (verify whether any file sends email with it). Read audit §7 before removing any of these. | FIXED (harness only) | c63744de — all three verified then removed: (1) Save — every mutation path saves synchronously (40 `saveProject(` call sites; panel/pop-up edits, quick-fix, hand place/remove, loads, conditions, transfer, checker, stamp, storey stack, undo/redo, export, import, wizard, dashboard); (2) Design-code select — BS 8110-only, no EC2/ACI implementation anywhere (bare Eurocode mentions are documentary only); (3) Profile Email — written only by the Settings input, read only to pre-fill it, no mailto:/email API/consumer. Full evidence in the build log (Removal Worker A entry). |
| H5 | SURFACE the ~15 controls flagged SURFACE (do not remove — make them visible): above all Run analysis (buried in the collapsed ribbon's 4th tab — make always visible, e.g. top bar next to Export) and Design conditions (one obvious, always-visible entry; the other two entries go), plus member counts/unresolved load into the status bar, the checker decision as four visible buttons (Accept / Under review / Waitlisted / Rejected), member rows opening the full calculation directly, and the other items in audit §5.1. | OPEN (in fix round) | — |
| H6 | KEEP (do NOT remove): `#/how` and `#/faq`; the top-bar nav items and the pipeline stepper (in Stitch); the preview-card 2D/3D toggle, the Inspect longest-span trace link, and the Before/After cards (in Stitch — retouch matches them); Report, Issue, Detailing, Export routes (stripped, distinct jobs); "New project" and "Import" routes (different directions). | — (standing) | — |

## I. Queued after the fix round (not in this round)

- **Design & Detailing phase** (Chief, 1 Jan ~06:35–06:49 WAT): per-member
  detailing + calculation views (short first, full behind an explicit tap),
  de-duplication audit, plain-and-short presentation, two full downloadable
  documents (Detailing Package and Design Calculations), plus the Inputs
  system (Loads & Materials home, completeness checklist, validation
  before Run, import flow, traceability). Stage 4 (desktop Push #2
  screens) comes after this phase.
- **Full website check** (tracked goal_b57df3c0e7a0, nested under
  goal_c1d8b0585b90): after the fix round is complete and live AND the
  live-browser re-check passes, test EVERYTHING — every button, link, tab,
  tool, dialog — on BOTH desktop and mobile (390px), using the device
  browser.

## How this file is used

- The fix-round coordinator (6a689153) reads this file, fixes the OPEN
  issues in order, and updates the Status column as it goes — but it only
  moves an issue to DONE after the live-browser re-check (arranged by the
  parent) confirms it on the live site at desktop AND 390px. Harness-only
  passes go to FIXED (harness only), never to DONE.
- When the owner reports a new issue, it is added here first (with its ID,
  source and date), then sent to the coordinator.
- When an issue is DONE, the "Verified" column names the live check that
  verified it (date, browser, width).
