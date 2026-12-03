# Using Meno’s 3D and interactive components

The **Explore the looks** section on the home and features pages renders the portrait cards as separate CSS 3D planes. Pick any look to bring it forward. A fine pointer tilts the deck, and **Pause motion** on the home page or the system’s reduced-motion preference disables transitions. The cards share Meno’s existing WebP illustration sheet.

## In the studio

| Component | Where to use it |
| --- | --- |
| Photo Straighten | Upload a reference portrait, then select **Straighten photo**. Drag the ruler or use its arrow keys. |
| Slide to Confirm | Slide to apply the crop, or press Enter on the slider action. **Apply crop** also works with one click. Saving creates a new local file and resets the likeness permission checkbox. |
| Hold Button | Press and hold **Hold to remove photo** in the editor for three quarters of a second. The reference panel also has a regular remove button. |
| Spoiler Text | Reveal **Example prompt** next to the studio prompt controls. Press Enter or Space on the reveal control for keyboard use. |
| Dynamic Text | Select a look in the studio to change the animated label on the preview. |
| AI Loading | Start the camera to see actual startup stages, including the cloud connection stage when MenoSwap is selected. |
| Cart Button | With test checkout configured, sign in, choose a credit pack, then select **Review selected pack** to see the one-pack cart. |
| AI Checkout | Select **Checkout** in the cart to review the pack, then **Open Stripe checkout**. Stripe handles payment. Credits are confirmed through the backend webhook. |
| Action Search Bar + Command Button | Open the studio command palette from the top bar or press **Ctrl/Cmd+K**; type a task, then press Enter. The footer shortcut button retains **Alt+M** for toggling effects. |
| Switch Button | Open **Settings → Appearance** to toggle light/dark mode. **Use system theme** returns control to the operating system; the choice persists across reloads. |
| Particle Button | Select **Apply look** to run the current studio action. The animation reflects the real pending, success, and failure result. |
| Status Island | Studio success and information notices appear in the status island, expand for details, and can be dismissed. Inline failures remain visible until dismissed. |

## Reuse the components

The studio’s shadcn configuration points the `@kokonutui` registry at Kokonut UI. The components are installed under `web/src/components/kokonutui/`, with Meno-specific behavior wired into the studio. Reinstalling from the registry would replace these adaptations if overwrite is selected.

```tsx
import PhotoStraighten from '@/components/kokonutui/photo-straighten';
import { Spoiler } from '@/components/kokonutui/spoiler-text';
import DynamicText from '@/components/kokonutui/dynamic-text';
import CartButton from '@/components/kokonutui/cart-button';
import { Wallet } from 'lucide-react';

<PhotoStraighten
  src={referenceUrl}
  alt="Portrait to straighten"
  aspectRatio={width / height}
  showAuto={false}
  onAngleChange={setAngle}
/>

<Spoiler label="Reveal the example prompt">Soft window light and a clean backdrop.</Spoiler>

<DynamicText text={selectedLook.name} />

<CartButton
  items={[{
    id: 'starter',
    name: 'Starter',
    detail: '500 credits',
    price: 15,
    icon: Wallet,
    tint: 'bg-blue-100 text-blue-800',
    max: 1,
  }]}
  defaultQuantities={{ starter: 1 }}
  onCheckout={() => setReviewOpen(true)}
/>
```

`PhotoStraighten` reports the angle. `ReferenceEdit.tsx` shows how to export that crop to a local file. `CartButton` takes prices in dollars, while the checkout card and backend use integer cents. Keep the server-side catalogue authoritative when adapting the purchase flow.

## 21st.dev inspiration

The studio look cards use a restrained spotlight treatment inspired by [21st.dev's Spotlight Card patterns](https://21st.dev/community/components/motion-primitives/spotlight) and their [performance notes](https://docs.21st.dev/blog/react-spotlight-effect-components). A single grid-level pointer handler writes CSS variables directly, so pointer movement does not update React state. The glow and 3D tilt are disabled for touch and reduced-motion preferences. The cards also expose their selected state to assistive technology.

## React Bits additions

| Component | Where to use it |
| --- | --- |
| FuseButton | In the studio, upload a reference photo and choose **Remove photo**. The photo is removed immediately, with **Undo removal** available for four seconds. The existing hold-to-remove control in the photo editor remains available. |
| ScrollExpand | On the home page, scroll past the opening statement to expand the illustrative character concept into a full-screen scene. Its React island is loaded only near that section; the media is a clearly labeled still image, not a live generation. |

Both components are in `web/src/components/reactbits/`. `FuseButton` uses the MIT licensed `@hugeicons/react` and `@hugeicons/core-free-icons` packages. The landing page imports `ScrollExpand` through `web/landing/ScrollExpandIsland.tsx` and mounts it when its section approaches the viewport.

```tsx
import FuseButton from '@/components/reactbits/FuseButton';
import ScrollExpand from '@/components/reactbits/ScrollExpand';

<FuseButton
  label="Remove photo"
  undoLabel="Undo removal"
  doneLabel="Photo removed"
  undoWindow={4000}
  fuse="bottom"
  onCommit={() => removeReference()}
  onUndo={() => restoreReference()}
/>

<ScrollExpand
  src="/media/character-swap-poster.jpg"
  alt="Illustrative character transformation concept"
  title="A new direction."
  scrollHint="Scroll to reveal the full scene"
  useWindowScroll
>
  <h2>Keep the movement. Choose a new point of view.</h2>
</ScrollExpand>
```

The FuseButton callback timing is configurable with `commitOn`; Meno commits the removal on press and restores the captured file and permission choice when undone. ScrollExpand hides its overlay from keyboard and screen-reader navigation until the expansion is nearly complete. Reduced-motion users get direct scroll tracking without smoothing.

## Credit analytics

The credits dialog loads the last 30 days from authenticated `/api/v1/me/usage?days=30`. The chart shows settled credits consumed and credits purchased from ledger events; it has loading and failure states and does not invent sample activity. The admin overview adds a 30-day Bklit bar chart for usage, purchases and administrator adjustments.

```tsx
import { AreaChart } from '@/components/charts/area-chart';
import { Area } from '@/components/charts/area';
import { Grid } from '@/components/charts/grid';
import { ChartTooltip } from '@/components/charts/tooltip';

<AreaChart data={activity} xDataKey="date">
  <Grid horizontal />
  <Area dataKey="used" />
  <Area dataKey="purchased" />
  <ChartTooltip />
</AreaChart>
```

See [Bklit installation](https://bklit.com/docs/installation), [area charts](https://bklit.com/docs/components/area-chart), and [bar charts](https://bklit.com/docs/components/bar-chart). The shadcn registry alias is configured in both `components.json` files.

## Obsidian UI admin widgets

The admin overview uses `ActiveSessions` with Redis-backed, encrypted admin sessions. Session rows show browser/OS parsed from the sign-in user agent and activity time; the UI can revoke one other session or all other sessions. It never returns access/refresh tokens or cookie identifiers. `StatusBars` shows a current configuration snapshot; its accompanying text makes clear that the app does not collect uptime history.

```tsx
import { ActiveSessions } from '@/components/block/active-sessions';
import { StatusBars } from '@/components/block/status-bars';

<ActiveSessions sessions={sessions} onRevoke={revokeSession} onRevokeOthers={revokeOthers} />
<StatusBars label="Launch configuration" current="degraded" days={[{ date: today, status: 'none' }]} maxDays={1} />
```

The components were added from [Obsidian UI Status Bars](https://www.obsidianui.dev/r/status-bars.json) and [Active Sessions](https://www.obsidianui.dev/r/active-sessions.json). The duplicate Active Sessions install request was applied once.
