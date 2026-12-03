# Kokonut UI components in Meno

The requested Kokonut components are already included under `web/src/components/kokonutui/`. Meno uses them where they make a real studio action clearer. Their source attribution is retained; see `THIRD_PARTY_NOTICES.md`.

## Studio look label

`DynamicText` animates the current effect name in the camera preview. It receives the real selected effect label and does not cycle unrelated sample text.

```tsx
import DynamicText from './components/kokonutui/dynamic-text';

<DynamicText
  text={bypass ? 'Original camera' : effect.name}
  className="scene-look-text"
/>
```

## Reference photo editing

`PhotoStraighten` is used inside the local reference editor. Its angle feeds the local canvas crop; the photo stays in the current tab. `SlideToConfirm` confirms the apply action, while `HoldButton` makes destructive photo removal deliberate. The hold callback still routes through Meno's undo affordance.

```tsx
import PhotoStraighten from './components/kokonutui/photo-straighten';
import SlideToConfirm from './components/kokonutui/slide-to-confirm';
import HoldButton from './components/kokonutui/hold-button';

<PhotoStraighten
  src={src}
  alt="Reference photo crop preview"
  aspectRatio={ratio}
  onAngleChange={setAngle}
/>
<SlideToConfirm
  label="Slide to apply crop"
  confirmingLabel="Applying crop"
  onConfirm={apply}
  disabled={saving || Math.abs(angle) < 0.05}
/>
<HoldButton
  variant="red"
  holdDuration={750}
  disabled={saving}
  onHoldComplete={remove}
>
  Hold to remove photo
</HoldButton>
```

Keep destructive actions keyboard accessible and retain the app's undo or recovery path. Do not use a hold gesture as the only way to confirm a payment.

## Prompt privacy

`Spoiler` keeps the sample prompt hidden until the user asks to reveal it. The same pattern can be used for optional examples, but never to hide a required cost, consent or privacy detail.

```tsx
import { Spoiler } from './components/kokonutui/spoiler-text';

<Spoiler label="Reveal a sample lighting prompt">
  Soft window light, a clean blue backdrop, and natural skin tones.
</Spoiler>
```

## Studio startup feedback

`AILoadingState` receives actual camera startup stages from the app. Keep the stages truthful and update them from the real operation; don't use the looping demo state for paid cloud work.

```tsx
import AILoadingState, {
  type AgentStep,
} from './components/kokonutui/ai-loading';

const steps: AgentStep[] = [
  { id: 'camera', label: 'Open camera', status: 'done' },
  { id: 'inputs', label: 'Check camera inputs', status: 'running' },
  { id: 'cloud', label: 'Connect to cloud studio', status: 'pending' },
];

<AILoadingState steps={steps} />
```

## Credit pack review

`CartButton` adjusts quantities in the credit-pack review. `AICheckout` is only used to hand off to Meno's hosted checkout callback. It does not itself charge a card or credit the wallet; the signed backend payment confirmation remains authoritative. In the current preview the payment processor is test-only and the controls stay disabled when checkout is unavailable.

```tsx
import CartButton from './components/kokonutui/cart-button';
import AICheckout from './components/kokonutui/ai-checkout';

<CartButton
  items={[{
    id: pack.id,
    name: pack.name,
    price: pack.amount_cents / 100,
    detail: `${pack.credits} credits`,
    max: 1,
  }]}
  defaultQuantities={{ [pack.id]: 1 }}
  onCheckout={() => setReview('checkout')}
/>

<AICheckout
  checkout={{
    merchant: 'Meno credits',
    currency: 'USD',
    delivery: 'Hosted checkout',
    taxRate: 0,
    item: {
      title: pack.name,
      subtitle: `${pack.credits} credits`,
      unitPrice: pack.amount_cents,
      quantity: 1,
      maxQuantity: 1,
    },
  }}
  onOpenCheckout={openHostedCheckout}
/>
```

Never use the component's demo `onPay` path for real purchases. A successful browser redirect is not a payment confirmation; only the verified server webhook may settle customer credits.
