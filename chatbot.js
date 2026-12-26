/* MS Tools help chatbot — decision tree + scored free-text matching.
   Context-aware: aftercare paths only exist once the customer has an order. */

export const TREES = {
  general: {
    start: {
      text: "Hi! 👋 I'm the MS Tools helper. Ask me anything, or pick a topic below.",
      options: [
        { label: "🚚 Shipping & delivery", next: "shipping" },
        { label: "🧵 Filament & materials", next: "filament" },
        { label: "💰 Pricing & discounts", next: "pricing" },
        { label: "📦 How ordering works", next: "how" },
        { label: "🔧 Help with my order", next: "aftercare", needsOrder: true },
        { label: "🔎 Track my order", action: "track" },
        { label: "📍 Find an InPost locker", action: "locker" },
      ],
    },
    shipping: {
      text: "We ship with:<br>• <b>Royal Mail Large Letter</b> — £1.55, light orders under £10 only<br>• <b>Royal Mail Tracked 48</b> — £3.75, fully tracked<br>• <b>InPost Locker</b> — £1.99 (small) / £2.59 (medium)<br>• <b>InPost Doorstep</b> — £2.80 / £3.59<br><br>Spend £10+ (small) or £25+ (medium) and delivery is <b>FREE</b>. Cash is collection-only — couriers can't take cash.",
      options: [
        { label: "How long does delivery take?", text: "Tracked 48 & InPost aim for ~2 days after dispatch, Large Letter ~3. Your tracking page shows an exact estimated arrival date the moment we dispatch." },
        { label: "Is delivery tracked?", text: "Large Letter isn't tracked — that's why it's the budget option, capped at light orders. Everything else is fully tracked." },
        { label: "Topics", next: "start" },
      ],
    },
    filament: {
      text: "We stock PLA, PLA+ and PETG from partner makers — the picker shows live stock and the exact price to print <em>your</em> model, and the preview recolours as you choose.",
      options: [
        { label: "Which is strongest?", text: "PETG for load-bearing/outdoor parts, PLA+ for everything general. Need heat resistance (car interior, hot environments)? That's a special order — ask us." },
        { label: "Can you source a specific brand/colour?", text: "Yes — open a ticket with the brand/colour and we'll quote it as a partner order. Usually a couple of days to stock." },
        { label: "Is it really that filament?", text: "Yes — you pick the exact spool from the list, and we print with it. No substitutions without asking you." },
        { label: "Topics", next: "start" },
      ],
    },
    pricing: {
      text: "Price = <b>grams used × filament price</b>, £3 minimum on delivered orders. It's automatic from your model's volume — the quote shows the grams so nothing is hidden.",
      options: [
        { label: "Why is my model expensive?", text: "Solid, large models use the most material. If it's decorative, we can print at lower infill — mention it when ordering and we'll adjust the quote." },
        { label: "Discounts?", text: "Collection orders are priced ~10% lower — no postage, no risk. Referral codes stack too. £10/£25 spend unlocks free delivery." },
        { label: "Bulk orders (5+ copies)", text: "Open a ticket with the model — bulk repeats get a manual discount." },
        { label: "Topics", next: "start" },
      ],
    },
    how: {
      text: "<b>1.</b> Upload an STL (MakerWorld/Printables links on the upload page)<br><b>2.</b> Pick a filament — see the exact price<br><b>3.</b> Checkout: delivery + payment<br><b>4.</b> Pay by bank transfer (or cash if collecting) · we print & dispatch · track it any time.",
      options: [
        { label: "What files do you accept?", text: "STL up to 80 MB. The mesh is checked automatically — non-watertight meshes still get an estimate but we confirm the real price before printing." },
        { label: "Do I need an account?", text: "No — you can order as a guest. But accounts (the User001 button) track your Rewards Points and list your orders." },
        { label: "text: "You earn <b>1 point per gram printed</b> — they build up automatically on every order. What they unlock is coming soon."", text: "text: "You earn <b>1 point per gram printed</b> — they build up automatically on every order. Redemption comes later."" },
        { label: "Topics", next: "start" },
      ],
    },
    aftercare: {
      text: "Sorry you need help with an order — what's up?",
      options: [
        { label: "My item still has not arrived", next: "not_arrived" },
        { label: "My package arrived damaged", next: "damaged" },
        { label: "I'd like to return my order", next: "return" },
        { label: "I'd like to cancel", next: "cancel" },
        { label: "Something else", next: "other" },
      ],
    },
    not_arrived: {
      text: "Check the tracking link on your tracking page first — Tracked 48 & InPost are tracked. Past the estimated arrival date? Raise a claim below or open a ticket with your reference — we'll chase, resend or refund. Formal non-delivery claims: 10 days after dispatch (Royal Mail) / 7 days (InPost).",
      options: [
        { label: "🔎 Open my tracking", action: "track" },
        { label: "📎 Raise a non-delivery claim", action: "claim" },
        { label: "Topics", next: "start" },
      ],
    },
    damaged: {
      text: "Sorry about that! For damaged items <strong>photos are essential</strong> — we claim the cost back from Royal Mail/InPost, and they won't pay out without proof. 📸<br><br>Open a ticket below with photos of the item <em>and the packaging</em>, and we'll reprint or refund.",
      options: [
        { label: "📎 Open a claim ticket", action: "ticket_damaged" },
        { label: "Open a support ticket", action: "ticket" },
        { label: "Topics", next: "start" },
      ],
    },
    return: {
      text: "Custom prints can only be returned if faulty. Message us with photos and your reference and we'll sort it out.",
      options: [
        { label: "Open a support ticket", action: "ticket" },
        { label: "Topics", next: "start" },
      ],
    },
    cancel: {
      text: "Any order that hasn't been printed yet can be cancelled — message us ASAP with your reference and we'll refund the transfer.",
      options: [
        { label: "🔎 Open my tracking", action: "track" },
        { label: "Open a support ticket", action: "ticket" },
        { label: "Topics", next: "start" },
      ],
    },
    other: {
      text: "For anything else, open a ticket — a human replies, usually same day.",
      options: [
        { label: "Open a support ticket", action: "ticket" },
        { label: "Topics", next: "start" },
      ],
    },
  },

  checkout: {
    start: {
      text: "Checkout help — what do you need?",
      options: [
        { label: "💳 How do I pay?", next: "pay" },
        { label: "🚚 Delivery options explained", next: "delivery" },
        { label: "🎁 Referral codes & collection pricing", next: "referral" },
        { label: "🔐 Verification (cash/collection)", next: "verify" },
        { label: "Issues with an order I've made", next: "aftercare", needsOrder: true },
        { label: "Something else", next: "other" },
      ],
    },
    pay: {
      text: "<b>Bank transfer</b>: place the order — account details + your payment reference appear instantly. <b>Cash</b>: collection only (couriers can't take cash), verified customers, and it comes with a discount.",
      options: [{ label: "Back", next: "start" }],
    },
    delivery: {
      text: "Locker/Doorstep tab: Royal Mail Large Letter (light orders < £10), Tracked 48, InPost locker & doorstep. £10+/£25+ spend ships FREE. Local collection is in Custom Solutions.",
      options: [
        { label: "What's Custom Solutions?", text: "Cash payment and local collection — gated to known customers (work email or access code) since we meet in person." },
        { label: "Back", next: "start" },
      ],
    },
    referral: {
      text: "Collection orders get a built-in discount (pay cash or bank transfer on collection), and referral codes (like FRIEND10) stack on top. Type yours into the payment section — the total updates instantly.",
      options: [{ label: "Back", next: "start" }],
    },
    verify: {
      text: "Cash & collection are for known customers. Use your <b>@perse.co.uk</b> work email (instant), or request an access code below — we'll send one to your email.",
      options: [
        { label: "📩 Request an access code", action: "ticket_code" },
        { label: "Back", next: "start" },
      ],
    },
    aftercare: {
      text: "Thanks! I can only chase orders you've placed. Check your tracking page first — reference + the email you ordered with.",
      options: [
        { label: "🔎 Open my tracking", action: "track" },
        { label: "Open a support ticket", action: "ticket" },
        { label: "Back", next: "start" },
      ],
    },
    other: {
      text: "Open a ticket — a human replies, usually same day.",
      options: [
        { label: "Open a support ticket", action: "ticket" },
        { label: "Back", next: "start" },
      ],
    },
  },

  items: {
    start: {
      text: "Questions about models & filaments?",
      options: [
        { label: "🚚 Shipping", next: "shipping" },
        { label: "🧵 Filament", next: "filament" },
        { label: "💰 Why this price?", next: "price" },
        { label: "🔍 Is my model printable?", next: "printable" },
        { label: "Something else", next: "other" },
      ],
    },
    shipping: {
      text: "£10+ (small) or £25+ (medium) spend ships FREE. Large Letter is only for light orders under £10. Everything else is tracked, ~2 days after dispatch.",
      options: [{ label: "Back", next: "start" }],
    },
    filament: {
      text: "Pick a filament to see its exact price to print YOUR model — the preview recolours so you see exactly what you'll get.",
      options: [{ label: "Back", next: "start" }],
    },
    price: {
      text: "Price = material used (grams) × filament price, £3 minimum. Heavier/bigger models cost more — the grams are shown in your quote.",
      options: [{ label: "Back", next: "start" }],
    },
    printable: {
      text: "The mesh check tells you: ✔ watertight prints clean; ⚠ not watertight still gets an estimate but it may be off — we always confirm the real price before printing.",
      options: [{ label: "Back", next: "start" }],
    },
    other: {
      text: "Open a ticket — a human replies, usually same day.",
      options: [
        { label: "Open a support ticket", action: "ticket" },
        { label: "Back", next: "start" },
      ],
    },
  },
};

/* free-text intents: scored by keyword hits, best match wins */
const INTENTS = [
  { node: "damaged", keywords: ["damaged", "broke", "broken", "crack", "snapped", "smashed", "faulty", "snapped in half", "quality issue", "wrong colour", "wrong color"] },
  { node: "not_arrived", keywords: ["lost", "not arrived", "never arrived", "never came", "didn't arrive", "didn't turn up", "hasn't arrived", "hasn't turned up", "missing", "still waiting", "where is my", "where's my", "wheres my", "late", "how long does delivery take", "delivery time", "when will it arrive", "when will it be delivered"] },
  { node: "cancel", keywords: ["cancel", "change my order", "stop my order", "swap my order"] },
  { node: "return", keywords: ["return", "money back", "refund", "send it back"] },
  { node: "track", keywords: ["track", "tracking", "status", "order update", "progress of my order"] },
  { node: "locker", keywords: ["locker", "inpost", "collect point", "collection point", "parcel locker"] },
  { node: "code", keywords: ["access code", "verify", "verification", "trusted", "how do i get verified"] },
  { node: "pay", keywords: ["pay", "payment", "bank transfer", "transfer money", "card"] },
  { node: "referral", keywords: ["referral", "partner code", "promo", "voucher", "discount code"] },
  { node: "shipping", keywords: ["shipping", "delivery", "deliver", "postage", "royal mail", "post", "dispatch", "free shipping", "how much is postage", "shipping cost", "courier"] },
  { node: "filament", keywords: ["filament", "pla", "pla+", "petg", "material", "colour", "color", "spool", "silk", "rainbow", "multi colour", "multicolour", "dual colour"] },
  { node: "price", keywords: ["price", "cost", "expensive", "cheap", "quote", "how much", "discount", "why so much", "per kg"] },
  { node: "printable", keywords: ["printable", "watertight", "mesh", "stl", "file", "3mf", "model format"] },
  { node: "how", keywords: ["how do i order", "order process", "how does this work", "get started", "steps"] },
];

export function matchIntent(text, hasOrder) {
  const t = " " + text.toLowerCase() + " ";
  let best = null, bestScore = 0;
  for (const { node, keywords } of INTENTS) {
    let score = 0;
    for (const kw of keywords) {
      if (t.includes(kw)) score += kw.includes(" ") ? 2 : 1;
    }
    if (score > bestScore) { best = node; bestScore = score; }
  }
  if (!best) return null;
  // aftercare needs an actual order to talk about
  if (["not_arrived", "damaged", "return", "cancel"].includes(best) && !hasOrder) {
    return { node: "no_order", tree: "general" };
  }
  return { node: best, tree: "general" };
}

export const EXTRA_NODES = {
  no_order: {
    text: "It looks like you haven't ordered yet (at least not on this device) — I can only chase orders once one exists. After ordering you'll have an MST- reference to track with.",
    options: [
      { label: "How ordering works", next: "how" },
      { label: "Open a support ticket", action: "ticket" },
      { label: "Topics", next: "start" },
    ],
  },
  track: {
    text: "You'll need your order reference (starts MST-) and the email you ordered with — both are in your confirmation.",
    options: [{ label: "🔎 Open tracking", action: "track" }, { label: "Topics", next: "start" }],
  },
  locker: {
    text: "At checkout pick <b>InPost Locker</b>, then 'Choose a locker' — enter your postcode or tap 'Use my location' and the nearest lockers sort to the top with distances.",
    options: [{ label: "Topics", next: "start" }],
  },
  code: {
    text: "Access codes are for known customers (cash & collection). Open a ticket with your email and we'll verify you and send a code — or if your email ends in @perse.co.uk it verifies automatically.",
    options: [
      { label: "📩 Request an access code", action: "ticket_code" },
      { label: "Topics", next: "start" },
    ],
  },
  pay: {
    text: "Bank transfer: order first — the details + payment reference appear right after. Cash: collection only, verified customers.",
    options: [{ label: "Topics", next: "start" }],
  },
  referral: {
    text: "Referral codes work on local collection orders — type yours into the payment section (e.g. FRIEND10) and the total updates instantly.",
    options: [{ label: "Topics", next: "start" }],
  },
  shipping: {
    text: "£10+ (small) / £25+ (medium) spends ship FREE. Large Letter is light orders under £10 only; everything else is tracked, ~2 days after dispatch.",
    options: [{ label: "Topics", next: "start" }],
  },
  filament: {
    text: "Live stock is in the filament picker — with per-model pricing and a recolouring preview. Specific brand/colour? We source from partner makers.",
    options: [{ label: "Topics", next: "start" }],
  },
  price: {
    text: "Price = grams × filament price, £3 minimum on delivered orders, automatic from your model. Collection orders are priced lower, and referral codes bring it down further.",
    options: [{ label: "Topics", next: "start" }],
  },
  printable: {
    text: "Upload it and the mesh check runs automatically — ✔ watertight is ideal, ⚠ not watertight gets an estimate we confirm before printing.",
    options: [{ label: "Topics", next: "start" }],
  },
};

export function treeFor(step) {
  return TREES[step] || TREES.general;
}

export function allNodes(treeKey) {
  return { ...TREES[treeKey], ...TREES.general, ...EXTRA_NODES };
}
