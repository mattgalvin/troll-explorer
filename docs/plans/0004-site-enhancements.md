# Troll Explorer: Plan 0004, Site Enhancements

| | |
|---|---|
| Status | In progress: phases 0 to 4 complete; phase 5 built, to be checked on a phone after publishing. Approved 2026-11-30 |
| Created | 2026-11-30 |
| Completed | Not completed |
| Requirements | Based on [requirements](../requirements.md) v1.6; produced v1.7 |

## 1. Items

| # | Item | State |
|---|---|---|
| 1 | Separate the view links from the owner links in the header | Agreed |
| 2 | Rename "Add troll" to "Manage trolls" | Agreed |
| 3 | Order trolls by dragging, and use the order wherever trolls are listed | Agreed |
| 4 | Rework the head of the public troll page | Agreed |
| 5 | Show photos full screen on phones; keep the dialog on desktop | Agreed |
| 6 | Apply public page changes to both the application and the static site | Agreed |
| 7 | Order a visit's photos by dragging | Agreed |
| 8 | Remove the public display name and the Settings page | Agreed |

## 2. Design

### 2.1 Header navigation (item 1)

- Signed in: **Gallery** and **Map**, a thin vertical divider, then a **Manage** button that
  opens a menu.
- The menu holds **Manage trolls**, **My map**, **Visits**, **Lightroom** and **Sign out**.
  "My map" keeps its name.
- The **Manage** button is highlighted on an owner page, and the current page is highlighted in
  the menu.
- A failed sign-out is still reported where it can be seen with the menu closed.
- Signed-out pages and the static site have no divider or menu.

### 2.2 Manage trolls screen (item 2)

- A new screen, opened by **Manage trolls**, lists the trolls in order. Each row has a drag
  handle, cover photo, name, country and status (no visit, draft or published). Selecting a
  troll opens its troll page, where it is edited.
- An **Add troll** button at the top opens the existing album browser.

### 2.3 Troll ordering (item 3)

- The owner's order replaces "newest first" on the public gallery. Its page buttons change from
  **Newer** and **Older** to **Previous** and **Next**.
- The order also applies to the gallery's troll filter and the lists under both maps.
- The Visits table uses the order by default, and still offers newest and oldest first.
- Starting order: newest visit first, then trolls without a visit.
- A new troll goes to the top.
- A new order is saved as soon as a troll is dropped. It reaches the static site at the next
  site publish.
- Dragging uses the `dnd-kit` library (a new dependency, approved), including reordering with
  the keyboard.

### 2.4 Photo ordering (item 7)

- On the visit editing screen, each photo card has a drag handle, which replaces the **Up** and
  **Down** buttons. Only the handle drags, and it also works from the keyboard.
- The photos stay in a single column of cards. Thumbnails shrink from 120 to about 90 pixels
  high.
- A new order is saved with **Save photos**, like other photo changes. The chosen cover does not
  change.
- A new visit's photos start in the order selected, and can be dragged when editing it.

### 2.5 Head of the public troll page (item 4)

- The troll's name is the title, below the **All visits** link.
- Wide screens show two cards of equal height, side by side:
  - **Information:** location name, "Last visited" and the date, description, year built,
    status and official page. Empty fields are left out.
  - **Map:** the map with photo dots, coordinates and directions. The map stretches to fit.
- Below about 768 px wide, the cards become two expandable sections, **Overview** and
  **Location**. Both start closed, and each opens independently.
- The visit title, story and photos follow, as now.
- The "The troll" heading and "By Thomas Dambo" are removed. The footer credit stays.
- This is a starting structure; the design can be refined once it is in place.
- The preview screen and the static site share these changes. The owner's troll page does not
  change.

### 2.6 Display name removal (item 8)

- The **Settings** page, its menu entry and the request that saves the display name are removed.
- The name is removed from the public data and the static site's files.
- A database migration drops the display name column. The stored name is deleted.

### 2.7 Photo viewer on phones (item 5)

- A phone is a narrow screen, or a short touch screen, so a phone turned sideways stays full
  screen. Desktops and most tablets keep the dialog.
- The viewer covers the page with a black background. The photo is as large as possible and
  never cropped.
- A close button, faint previous and next arrows, and the caption and photo count at the bottom.
  Swiping changes photos. A two-finger gesture does not count as a swipe.
- The phone's back button or gesture closes the viewer instead of leaving the page.
- "Full screen" fills the browser's page area. The address bar may stay visible.
- Applies everywhere the viewer is used, including the static site, the preview and the
  signed-in screens.
- Zooming is not explicitly supported by this plan. It may be considered later.

### 2.8 Application and static site (item 6)

Both use the same gallery, map, troll page and photo viewer components.

| Change | Application | Static site |
|---|---|---|
| Header divider and **Manage** menu | Yes | No: it has no owner pages |
| Troll order | Yes | The same order, written by the export |
| Troll page head | Yes | Yes |
| Display name removal | Yes | No longer exported |
| Phone photo viewer | Yes | Yes |
| Manage trolls screen and photo ordering | Yes | Not applicable |

- Public page changes are tested in both builds, and checked at phone and desktop widths.
- The public website changes only when the owner runs `scripts/publish.sh`.

### 2.9 Technical notes

**Troll order**

- A migration adds `trolls.position` and sets the starting order (section 2.3). A new troll is
  placed before all others. Deleting a troll leaves the order of the rest unchanged.
- A new owner request saves the order of all the trolls at once. A list that does not match the
  owner's trolls exactly, such as one from an out-of-date screen, is refused. If saving fails,
  the list returns to the saved order and says so.
- The shared public queries sort by position, so the application and the export agree. The map
  still shows each troll's latest published visit.
- The troll summary gains the publication state, for the status in the list.
- The Visits table's sort gains the troll order, as its default.
- The publish summary says when the troll order has changed.

**Removing the display name**

- The first publish afterwards lists every published visit as changed, because the name leaves
  each visit's file.
- The migration that drops the column cannot restore the name if reversed.

## 3. Requirements changes

Approving this plan raised the requirements to v1.7, with these changes in the decision log:

| Requirement | Change |
|---|---|
| AUTH-5 | Withdrawn: no public display name |
| Section 5, data model | User loses the display name; Troll gains a position |
| TRL-11 (new, Must) | The owner sets the order of trolls by dragging. Lists of trolls follow it |
| GAL-1 | The gallery follows the owner's order instead of newest visit first |
| VIS-8 | The visit list follows the troll order by default, and remains sortable by date |
| LR-15 | On phones the viewer fills the screen; elsewhere it stays a dialog over a greyed-out page |

## 4. Phases

One branch and pull request each, merged after review. Every phase passes `scripts/check.sh`.

| Phase | Work | Done when |
|---|---|---|
| 0. Documents | Update the requirements to v1.7; commit the document reorganisation and this plan | Merged to `main` |
| 1. Header and display name (items 1, 8) | Header divider and **Manage** menu; remove the Settings page, display name and its column | Every owner page opens from the menu; no public data holds a name. **Add troll** keeps its label until phase 2 |
| 2. Troll order (items 2, 3) | Position migration and saving; **Manage trolls** screen with `dnd-kit`; order on every troll list and in the export | A dragged order survives a reload and shows in the gallery, maps, filter, Visits table and a site preview |
| 3. Photo order (item 7) | Drag handles on the visit editing screen | Photos can be reordered by pointer and keyboard, and the saved order shows publicly |
| 4. Troll page head (item 4) | Cards on wide screens, expandable sections on narrow ones | Correct in the application, preview and site preview at 360 px and desktop widths, including the map after a section opens |
| 5. Phone viewer (item 5) | Full-screen viewer with Back support | The owner confirms it on a real phone, both ways up; desktop is unchanged |
| 6. Publish | The owner previews and publishes the site; close this plan | The live site shows the changes |

**Before phase 1:** stop the application and copy `data/troll-explorer.db`. Phases 1 and 2
change the database, which holds the only copy of the stories and captions.

**Checking on a real phone (phase 5):** the application and site preview are reachable only
from this computer. The owner decided on 2026-11-30 to check on the live site, so phase 5 is
merged and published (phase 6) before its check. Problems found are fixed in a further change
and published again, and only then are phases 5 and 6 complete.

## 5. Risks

| Risk | Action |
|---|---|
| Dragging is hard to test automatically | Test the reordering logic and keyboard use; the owner tries pointer dragging |
| The Back button handling could disturb page history | Test closing by Back, button and Escape, and reloading with the viewer open |
| A library may not support the React version in use | Check `dnd-kit` before phase 2 starts, and ask the owner before choosing another |
