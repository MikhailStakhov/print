/* MS Tools — print.mstools.me frontend (wizard flow)
   MODEL SELECTION → FILAMENT SELECTION → CHECKOUT
   Rules-based shipping, popover cart, hard gate for cash/collection,
   referral codes, decision-tree chatbot, order tracking, geo locker picker. */

import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { matchIntent, allNodes } from './chatbot.js?v=20261227b';

const API = window.API_BASE || 'https://api.mstools.me'; // backend on the Oracle VPS
const $ = (id) => document.getElementById(id);
const qs = (sel) => document.querySelector(sel);

// escape everything customer/order-derived before it goes near innerHTML (XSS)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  config: null,
  geo: null,
  quote: null,
  fileName: null,
  files: {},
  filament: null,
  printOpts: { infill: 0.20, quality: 'standard' },
  cart: [],           // [{model, filamentId, qty, unit, grams, hours, size, dims_mm}]
  shipMethod: null,
  payment: 'bank_transfer',
  locker: null,
  gate: { verified: false, email: null, token: null },
  allowedMethods: null,   // server risk verdict — the single source of truth
  riskNeutral: false,     // shows the neutral "some options unavailable" note
  step: 'model',
  referral: '',
};

/* ============ boot ============ */
init();
async function init() {
  const res = await fetch(`${API}/api/config`);
  state.config = await res.json();
  state.filament = state.config.filaments[0];
  state.shipMethod = state.config.shipping.methods.find((m) => !m.gated).id;

  const dz = $('dropZone'), fi = $('fileInput');
  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('keydown', (e) => e.key === 'Enter' && fi.click());
  fi.addEventListener('change', () => fi.files[0] && handleFile(fi.files[0]));
  ['dragover', 'dragleave', 'drop'].forEach((ev) =>
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.toggle('dragover', ev === 'dragover');
      if (ev === 'drop') handleFile(e.dataTransfer.files[0]);
    }));

  document.querySelectorAll('#stepNav .step').forEach((b) =>
    b.addEventListener('click', () => { if (!b.disabled) gotoStep(b.dataset.step); }));
  document.querySelectorAll('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => gotoStep(b.dataset.goto)));

  $('toFilamentBtn').addEventListener('click', () => gotoStep('filament'));
  $('addToCartBtn').addEventListener('click', addToCart);
  $('optQuality').addEventListener('change', () => { state.printOpts.quality = $('optQuality').value; renderFilaments(); });
  $('optInfill').addEventListener('change', () => { state.printOpts.infill = +$('optInfill').value; renderFilaments(); });
  $('addAnotherBtn').addEventListener('click', () => {
    $('cartModal').classList.add('hidden');
    gotoStep('model');
  });

  // cart popover
  $('cartPill').addEventListener('click', () => { updateCart(); $('cartModal').classList.remove('hidden'); });
  $('closeCart').addEventListener('click', () => $('cartModal').classList.add('hidden'));
  $('cartItems').addEventListener('click', cartClick);
  $('goCheckoutBtn').addEventListener('click', () => {
    $('cartModal').classList.add('hidden');
    gotoStep('checkout');
  });

  document.querySelectorAll('.ctab').forEach((t) =>
    t.addEventListener('click', () => switchTab(t.dataset.tab)));
  $('referralInput').addEventListener('input', (e) => { state.referral = e.target.value.trim(); updateCart(); });

  $('openLockerPicker').addEventListener('click', openLockerPicker);
  $('closeLocker').addEventListener('click', () => $('lockerModal').classList.add('hidden'));
  $('lockerSearch').addEventListener('input', renderLockers);
  $('postcodeInput').addEventListener('keydown', (e) => e.key === 'Enter' && locateByPostcode());
  $('useLocationBtn').addEventListener('click', locateByGeo);

  $('verifyBtn').addEventListener('click', verifyGate);
  $('emailCodeBtn').addEventListener('click', sendEmailCode);
  $('placeOrderBtn').addEventListener('click', placeOrder);
  // risk check refreshes as identity details are typed (debounced)
  let riskTimer = null;
  const riskRefresh = () => {
    if (state.step !== 'checkout') return;
    clearTimeout(riskTimer);
    riskTimer = setTimeout(refreshAllowedMethods, 400);
  };
  ['custEmail', 'custPhone', 'addrPostcode'].forEach((id) =>
    $(id).addEventListener('input', riskRefresh));

  // account
  $('userPill').addEventListener('click', openAccount);
  $('closeAccount').addEventListener('click', () => $('accountModal').classList.add('hidden'));
  document.querySelectorAll('[data-authtab]').forEach((t) =>
    t.addEventListener('click', () => switchAuthTab(t.dataset.authtab)));
  $('authSubmitBtn').addEventListener('click', authSubmit);
  $('logoutBtn').addEventListener('click', logout);
  restoreSession();

  // chatbot
  $('chatLauncher').addEventListener('click', () => { openChat(); $('chatPanel').classList.remove('hidden'); });
  $('closeChat').addEventListener('click', () => $('chatPanel').classList.add('hidden'));
  $('chatRestart').addEventListener('click', () => openChat());
  const sendChat = () => {
    const inp = $('chatInput');
    if (inp.value.trim()) { chatFreeText(inp.value.trim()); inp.value = ''; }
  };
  $('chatSend').addEventListener('click', sendChat);
  $('chatInput').addEventListener('keydown', (e) => e.key === 'Enter' && sendChat());

  renderStatic();
  renderFilaments();
  renderDeliveryOptions();
  renderPayments();
  updateCart();
}

function renderStatic() {
  const c = state.config;
  // discounts now live in the chatbot + checkout; contact via chat only
}
function waLink(num, text) {
  return `https://wa.me/${num.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/* ============ wizard steps ============ */
function gotoStep(step) {
  state.step = step;
  document.querySelectorAll('.page').forEach((p) => p.classList.add('hidden'));
  $(`page-${step}`).classList.remove('hidden');
  // the track page isn't part of the order wizard — dim the wizard steps
  document.querySelectorAll('#stepNav .step').forEach((b) => {
    b.classList.toggle('active', b.dataset.step === step);
    b.classList.toggle('done',
      (step === 'filament' && b.dataset.step === 'model') ||
      (step === 'checkout' && b.dataset.step !== 'checkout'));
  });
  if (step === 'filament') { renderFilaments(); sizePreview($('previewBox2')); }
  if (step === 'checkout' && auth) {
    if (!$('custEmail').value) $('custEmail').value = auth.email;
    if (!$('custName').value) $('custName').value = auth.name;
  }
  if (step === 'checkout') refreshAllowedMethods();
  window.scrollTo({ top: 0 });
}

/* ============ upload + quote ============ */
async function handleFile(file) {
  if (!/\.(stl|3mf)$/i.test(file.name)) return alert('Please upload an .stl or .3mf file.');
  if (file.size > 80 * 1024 * 1024) return alert('File too large (max 80 MB).');
  state.fileName = file.name;
  state.files[file.name] = file;
  $('modelName').textContent = file.name;
  $('meshError').classList.add('hidden');

  const buf = await file.arrayBuffer();
  try {
    let geo;
    if (/\.3mf$/i.test(file.name)) {
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
      const group = new ThreeMFLoader().parse(buf);
      const geos = [];
      group.updateMatrixWorld(true);
      group.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          const g = obj.geometry.clone();
          g.applyMatrix4(obj.matrixWorld);
          geos.push(g);
        }
      });
      if (!geos.length) throw new Error('3MF contains no meshes');
      geo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
    } else {
      geo = new STLLoader().parse(buf);
    }
    geo.computeVertexNormals();
    geo.center();
    // rest the model ON the grid (center() straddles the origin)
    geo.computeBoundingBox();
    const bbSize = geo.boundingBox.getSize(new THREE.Vector3());
    geo.translate(0, bbSize.y / 2, 0);
    state.geo = geo;
    showPreview($('previewBox'), geo);
  } catch (e) { console.error(e); }

  const fd = new FormData();
  fd.append('file', file);
  const dzP = $('dropZone').querySelector('p');
  dzP.textContent = 'Checking model…';
  try {
    const res = await fetch(`${API}/api/quote`, { method: 'POST', body: fd });
    const q = await res.json();
    if (!res.ok) throw new Error(q.detail || 'Quote failed');
    state.quote = q;
    // 3MFs can carry slicer settings — adopt them as the print options
    if (q.slicer_settings) {
      const sv = q.slicer_settings;
      if (sv.layer_height_mm) {
        const qMap = { 0.28: 'draft', 0.2: 'standard', 0.12: 'fine' };
        const near = Object.entries(qMap).sort((a, b) =>
          Math.abs(parseFloat(a[0]) - sv.layer_height_mm) - Math.abs(parseFloat(b[0]) - sv.layer_height_mm))[0];
        if (near) {
          state.printOpts.quality = near[1];
          $('optQuality').value = near[0];
        }
      }
      if (sv.infill_pct != null) {
        state.printOpts.infill = sv.infill_pct / 100;
        $('optInfill').value = String(Math.round(sv.infill_pct));
      }
    }
    $('modelPanel').classList.remove('hidden');
    $('modelStats').innerHTML = `
      <li><span>Volume</span><span>${q.volume_cm3.toFixed(1)} cm³</span></li>
      <li><span>Dimensions</span><span>${q.dims_mm.map((d) => Math.round(d)).join(' × ')} mm</span></li>
      <li><span>Mesh check</span><span style="color:${q.mesh_ok ? 'var(--good)' : 'var(--bad)'}">${q.mesh_ok ? '✔ watertight' : '⚠ not watertight (estimates may be off)'}</span></li>
      ${q.slicer_settings ? `<li><span>Slicer settings</span><span style="color:var(--accent-2)">loaded from file ✓</span></li>` : ''}`;
    qs('#stepNav [data-step=filament]').disabled = false;
  } catch (e) {
    $('meshError').textContent = `⚠ ${e.message}`;
    $('meshError').classList.remove('hidden');
  } finally {
    dzP.innerHTML = '<strong>Drop an STL file here</strong> or click to browse';
  }
}

/* ============ 3D previews ============ */
const previews = new Map();
function applyFinish(mat, finish) {
  mat.emissiveIntensity = 0;
  mat.emissive.set(0x000000);
  if (finish === 'silk') { mat.roughness = 0.25; mat.clearcoat = 0.6; mat.clearcoatRoughness = 0.3; }
  else if (finish === 'matte') { mat.roughness = 1.0; mat.clearcoat = 0; }
  else if (finish === 'glow') { mat.emissive.copy(mat.color); mat.emissiveIntensity = 0.55; mat.roughness = 0.7; }
  else { mat.roughness = 0.55; mat.metalness = 0.1; mat.clearcoat = 0; }
}

function showPreview(container, geo, color) {
  const existing = previews.get(container.id);
  if (existing) { existing.setMesh(geo, color); return; }
  const w = container.clientWidth || 400, h = container.clientHeight || 400;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151a21);
  const cam = new THREE.PerspectiveCamera(45, w / h, 0.1, 10000);
  const ren = new THREE.WebGLRenderer({ antialias: true });
  ren.setSize(w, h);
  container.appendChild(ren.domElement);
  container.classList.remove('empty');
  const finish = state.filament?.finish || 'plain';
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color || state.filament?.color || 0xff6a2b) });
  applyFinish(mat, finish);
  // multi-colour spools: gradient along the model height, like the real spool blend
  const mc = state.filament?.colors;
  if (Array.isArray(mc) && mc.length > 1) {
    buildGradientVertices(geo, mc);
    mat.vertexColors = true;
    mat.color = new THREE.Color(0xffffff);
  }
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  // frame the whole model with margin, looking slightly down at it
  const bb = new THREE.Box3().setFromObject(mesh);
  const bSize = bb.getSize(new THREE.Vector3());
  const maxDim = Math.max(bSize.x, bSize.y, bSize.z) || 10;
  const dist = (maxDim / 2) / Math.tan((cam.fov * Math.PI) / 360) * 1.5;
  cam.position.set(dist * 0.7, dist * 0.55, dist * 0.7);
  cam.lookAt(0, bSize.y / 2, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.2));
  const dl = new THREE.DirectionalLight(0xffffff, 1.5);
  dl.position.set(maxDim, maxDim * 2, maxDim);
  scene.add(dl);
  scene.add(new THREE.GridHelper(maxDim * 2, 10, 0x2a323d, 0x1e2530));
  const controls = new OrbitControls(cam, ren.domElement);
  controls.enableDamping = true;
  controls.target.set(0, bSize.y / 2, 0);
  (function loop() {
    requestAnimationFrame(loop);
    controls.update();
    ren.render(scene, cam);
  })();
  previews.set(container.id, {
    setMesh(g, c) {
      mesh.geometry = g;
      applyFinish(mesh.material, state.filament?.finish);
      const mc = state.filament?.colors;
      if (Array.isArray(mc) && mc.length > 1) {
        buildGradientVertices(mesh.geometry, mc);
        mesh.material.vertexColors = true;
        mesh.material.color.set(0xffffff);
      } else {
        mesh.material.vertexColors = false;
        mesh.material.color.set(c || state.filament?.color || 0xff6a2b);
      }
    },
    setColor(c, finish) {
      mesh.material.color.set(c);
      applyFinish(mesh.material, finish);
    },
  });
  container.querySelector('.preview-hint')?.remove();
}
function sizePreview(container) { if (state.geo) showPreview(container, state.geo); }
function recolorPreview(color) { previews.forEach((p) => p.setColor(color, state.filament?.finish)); }

/* ============ filament step ============ */
function swatchBg(f) {
  if (Array.isArray(f.colors) && f.colors.length > 1)
    return `linear-gradient(135deg, ${f.colors.join(',')})`;
  return f.color;
}

const QUALITY_MULT = { draft: 0.8, standard: 1.0, fine: 1.6 };

function effectiveQuote() {
  // quote adjusted for the chosen infill/quality
  const q = state.quote;
  if (!q) return null;
  const p = state.config.pricing;
  const infill = state.printOpts.infill;
  // open meshes report ~0 volume — fall back to the bounding-box estimate like the server does
  const baseVol = (q.volume_cm3 && q.volume_cm3 > 0.01)
    ? q.volume_cm3
    : (q.dims_mm?.length === 3 ? (q.dims_mm[0] * q.dims_mm[1] * q.dims_mm[2]) / 1000 : 0);
  const solid = infill + 0.35 * (1 - infill);           // infill + shell share
  const grams = baseVol * p.density_g_cm3 * solid;
  const mult = QUALITY_MULT[state.printOpts.quality] || 1;
  const hours = baseVol / p.print_rate_cm3_per_hour * mult + 0.15;
  return { ...q, grams, hours };
}

function unitPrice(fil, q, collection = false) {
  const p = state.config.pricing;
  const raw = (q.grams / 1000) * fil.price_per_kg * p.margin * (collection ? (p.collection_price_factor ?? 1) : 1);
  // £3 min charge only on delivered orders — collection prints run in batch
  return collection ? raw : Math.max(p.min_charge, raw);
}
function fitsSellerPrinters(sellerName, dims) {
  const printers = state.config.sellers?.[sellerName]?.printers || [];
  if (!dims || !printers.length) return { fits: true };
  const sorted = [...dims].sort((a, b) => b - a);
  const fit = printers.find((p) => {
    const pd = [p.x, p.y, p.z].sort((a, b) => b - a);
    return sorted.every((d, i) => d <= pd[i]);
  });
  return { fits: !!fit, printer: fit, biggest: printers.reduce((m, p) => p.x * p.y * p.z > m.x * m.y * m.z ? p : m) };
}

function renderFilaments() {
  const q = effectiveQuote() || state.quote;
  const mine = 'MS Tools';
  const sorted = [...state.config.filaments].sort((a, b) =>
    (a.seller === mine ? 0 : 1) - (b.seller === mine ? 0 : 1));
  $('filamentList').innerHTML = sorted.map((f) => {
    const price = q ? unitPrice(f, q) : null;
    const partner = f.seller && f.seller !== mine;
    const multi = Array.isArray(f.colors) && f.colors.length > 1;
    const fit = q ? fitsSellerPrinters(f.seller || mine, q.dims_mm) : { fits: true };
    const printerNote = fit.printer ? `<br><small class="muted">🖨 printed on ${esc(fit.printer.name)}</small>` : '';
    const tooBig = !fit.fits
      ? `<br><small style="color:var(--bad)">✖ too big for ${esc(f.seller || mine)}'s printers (largest: ${fit.biggest.x}×${fit.biggest.y}×${fit.biggest.z} mm)</small>` : '';
    return `<label class="fil-option ${!fit.fits ? 'disabled' : ''}">
      <input type="radio" name="filament" value="${esc(f.id)}" ${f.id === state.filament?.id ? 'checked' : ''} ${!fit.fits ? 'disabled' : ''}>
      <span class="dot" style="background:${swatchBg(f)}"></span>
      <span class="fil-name">${esc(f.name)}
        ${multi ? `<div class="mini-dots">${f.colors.map((c) => `<span class="mini-dot" style="background:${esc(c)}"></span>`).join('')}</div>` : ''}
        ${f.finish && f.finish !== 'plain' ? `<br><small class="partner-tag">✨ ${esc(f.finish)} finish</small>` : ''}
        ${partner ? `<br><small class="partner-tag">🏷 ${esc(f.seller)} — ${esc(f.note || 'shipped from a different supplier')}</small>` : ''}
        ${printerNote}${tooBig}
      </span>
      <span class="fil-price">${price !== null && fit.fits
        ? (() => {
            const collPerKg = f.collection_price_per_kg || f.price_per_kg * (state.config.pricing.collection_price_factor ?? 1);
            const coll = Math.max(state.config.pricing.min_charge, (q.grams / 1000) * collPerKg * state.config.pricing.margin);
            return `£${price.toFixed(2)} delivered · £${coll.toFixed(2)} collect`;
          })()
        : '—'}</span>
    </label>`;
  }).join('');
  $('filamentList').querySelectorAll('input[name=filament]').forEach((r) =>
    r.addEventListener('change', () => {
      state.filament = state.config.filaments.find((f) => f.id === r.value);
      recolorPreview(state.filament.colors?.[0] || state.filament.color);
    }));

  // if the selected filament's printers can't fit the model, jump to the first that can
  const cur = state.filament;
  if (q && cur && !fitsSellerPrinters(cur.seller || mine, q.dims_mm).fits) {
    const firstFit = sorted.find((f) => fitsSellerPrinters(f.seller || mine, q.dims_mm).fits);
    if (firstFit) {
      state.filament = firstFit;
      const radio = qs(`input[name=filament][value="${firstFit.id}"]`);
      if (radio) radio.checked = true;
      recolorPreview(firstFit.colors?.[0] || firstFit.color);
    }
  }
}

function addToCart() {
  if (!state.quote || !state.filament) return;
  const f = state.filament;
  const q = effectiveQuote();
  state.cart.push({
    model: state.fileName,
    filamentId: f.id,
    qty: 1,
    unit: unitPrice(f, q),
    unit_collection: unitPrice(f, q, true),
    grams: q.grams,
    hours: q.hours,
    size: q.size_class,
    dims_mm: q.dims_mm,
    seller: f.seller || 'MS Tools',
    print_opts: { infill: state.printOpts.infill, quality: state.printOpts.quality },
    slicer_settings: state.quote.slicer_settings || null,
  });
  qs('#stepNav [data-step=checkout]').disabled = false;
  updateCart();
  gotoStep('checkout');
}

/* ============ shipping rules engine ============ */
function methodAvailable(m, size, items, packedGrams) {
  if (m.price[size] === null) return false;
  const rules = m.rules || {};
  if (rules.max_items_total != null && items > rules.max_items_total) return false;
  if (rules.max_packed_grams != null && packedGrams > rules.max_packed_grams) return false;
  return true;
}

function cartMath() {
  const c = state.config;
  // per-channel pricing: collection orders use each filament's collection price (no min-charge floor)
  const collection = state.shipMethod === 'collection';
  const items = state.cart.reduce((s, i) => {
    const u = (collection && i.unit_collection) ? i.unit_collection : i.unit;
    return s + u * i.qty;
  }, 0);
  const size = state.cart.some((i) => i.size === 'medium') ? 'medium' : 'small';
  const packedGrams = state.cart.reduce((s, i) => s + i.grams * i.qty, 0)
    * (1 + c.packing_weight_fraction);
  const maxDim = Math.max(0, ...state.cart.flatMap((i) => i.dims_mm || []));

  // if the selected method is unavailable, fall back to the cheapest available one
  let method = state.config.shipping.methods.find((m) => m.id === state.shipMethod);
  if (method && !method.gated && !methodAvailable(method, size, items, packedGrams)) {
    const avail = state.config.shipping.methods
      .filter((m) => !m.gated && methodAvailable(m, size, items, packedGrams))
      .sort((a, b) => a.price[size] - b.price[size]);
    if (avail.length) { method = avail[0]; state.shipMethod = method.id; }
  }

  let ship = null, shipNote = '';
  if (method) {
    const rate = method.price[size];
    const rules = method.rules || {};
    if (!methodAvailable(method, size, items, packedGrams)) {
      shipNote = 'unavailable';
    } else {
      let r = rate;
      // medium pays the small price when everything fits the flat-rate dims
      if (size === 'medium' && rules.medium_flat_max_dim_mm != null && maxDim <= rules.medium_flat_max_dim_mm) {
        r = method.price.small;
        shipNote = 'fits 1kg dims — small price';
      }
      // per-seller free shipping: each seller's items qualify on their own subtotal
      const sellers = state.config.sellers || {};
      const bySeller = {};
      state.cart.forEach((i) => {
        const s = i.seller || 'MS Tools';
        bySeller[s] = (bySeller[s] || 0) + i.unit * i.qty;
      });
      const globalTh = c.shipping.free_thresholds[size];
      ship = 0;
      for (const [seller, sub] of Object.entries(bySeller)) {
        const th = sellers[seller]?.free_min ?? globalTh;
        if (sub < th) ship += r; // this seller's parcel doesn't ship free
      }
    }
  }

  // referral codes: stack on collection orders (the lower collection price is built in)
  let disc = 0;
  const ref = c.referrals.find((r) => r.code.toUpperCase() === state.referral.toUpperCase());
  const refPct = ref && state.shipMethod === 'collection' ? ref.pct : 0;
  if (refPct) disc += items * refPct / 100;
  // referral partner: commission by context; their customer sees half off on local orders
  const partnerDef = (c.referral_partners || []).find((p) =>
    p.code.toUpperCase() === state.referral.toUpperCase());
  let partner = null, partnerPct = 0, partnerCustomerPct = 0;
  if (partnerDef) {
    const collection = state.shipMethod === 'collection';
    partnerPct = collection ? (state.payment === 'cash' ? 10 : 5) : 2.5;
    partnerCustomerPct = collection ? partnerPct / 2 : 0;
    disc += items * partnerCustomerPct / 100;
    partner = partnerDef;
  }

  const gated = method?.gated;
  const ok = ship !== null;
  // free-shipping status across seller groups
  const sellers = c.sellers || {};
  const globalTh = c.shipping.free_thresholds[size];
  const bySeller = {};
  state.cart.forEach((i) => {
    const s = i.seller || 'MS Tools';
    bySeller[s] = (bySeller[s] || 0) + i.unit * i.qty;
  });
  const groups = Object.entries(bySeller).map(([seller, sub]) => ({
    seller, sub, th: sellers[seller]?.free_min ?? globalTh,
  }));
  const allFree = ok && groups.every((g) => g.sub >= g.th);
  const neededMore = groups.reduce((s, g) => s + Math.max(0, g.th - g.sub), 0);
  return {
    items, size, packedGrams, maxDim, ship, shipNote, disc, gated, method, refPct, ref,
    partner, partnerPct, partnerCustomerPct,
    total: ok ? items + ship - disc : null,
    groups, allFree, neededMore,
  };
}

function updateCart() {
  const t = cartMath();
  const fil = (id) => state.config.filaments.find((f) => f.id === id);
  const itemHtml = state.cart.length
    ? state.cart.map((i, idx) => `
      <div class="cart-item">
        <span class="dot" style="background:${swatchBg(fil(i.filamentId))}"></span>
        <span class="ci-name">${esc(i.model)}<br><small class="muted">${esc(fil(i.filamentId).name)}${i.print_opts ? ` · ${esc(i.print_opts.quality)} · ${Math.round(i.print_opts.infill * 100)}% infill` : ''}</small></span>
        <span class="qty"><button class="qbtn" data-cart="dec" data-idx="${idx}">−</button>${i.qty}<button class="qbtn" data-cart="inc" data-idx="${idx}">+</button></span>
        <button class="qbtn del" data-cart="del" data-idx="${idx}" title="remove item">🗑</button>
        <span class="ci-price">£${(i.unit * i.qty).toFixed(2)}</span>
      </div>`).join('')
    : '<p class="muted">Cart is empty — add a print from the filament page.</p>';
  $('cartItems').innerHTML = itemHtml;
  $('checkoutCartItems').innerHTML = state.cart.length
    ? itemHtml : '<p class="muted">Add a print from the filament page.</p>';

  $('popItems').textContent = `£${t.items.toFixed(2)}`;
  $('popTotal').textContent = `£${t.items.toFixed(2)}`;
  $('goCheckoutBtn').disabled = !state.cart.length;

  $('sumItems').textContent = `£${t.items.toFixed(2)}`;
  $('sumShip').textContent = t.ship === null
    ? (t.shipNote || 'TBC') : (t.ship === 0 ? 'FREE' : `£${t.ship.toFixed(2)}`);
  $('sumDisc').textContent = `−£${t.disc.toFixed(2)}`;
  $('discRow').hidden = t.disc <= 0;
  $('sumTotal').textContent = t.total === null ? '—' : `£${t.total.toFixed(2)}`;
  $('cartPill').textContent = `CART £${(state.cart.length ? t.items : 0).toFixed(2)}`;

  // rewards points accrue 1/gram — redemption coming later

  // free-shipping banner — every seller group must qualify on its own subtotal
  const th = state.config.shipping.free_thresholds[t.size];
  const banner = $('shipBanner');
  if (state.cart.length === 0) {
    banner.textContent = `Free shipping at £${th.toFixed(0)} (small) / £${state.config.shipping.free_thresholds.medium.toFixed(0)} (medium) spend — per seller`;
  } else if (t.gated) {
    banner.textContent = `£${t.items.toFixed(2)} spend · collection — no shipping needed`;
    banner.classList.remove('goal');
  } else if (t.allFree) {
    banner.textContent = '🎉 FREE SHIPPING unlocked';
    banner.classList.add('goal');
  } else {
    banner.textContent = `Only £${t.neededMore.toFixed(2)} more for FREE SHIPPING` +
      (t.groups.length > 1 ? ' (each seller ships free separately)' : ` (£${th.toFixed(0)} spend)`);
    banner.classList.remove('goal');
  }
  renderDeliveryOptions();
  renderPayments();
  updateGate();
}

function cartClick(e) {
  const btn = e.target.closest('[data-cart]');
  if (!btn) return;
  const [op, idx] = [btn.dataset.cart, +btn.dataset.idx];
  const it = state.cart[idx];
  if (!it) return;
  if (op === 'inc') it.qty++;
  if (op === 'dec') { it.qty--; if (it.qty <= 0) state.cart.splice(idx, 1); }
  if (op === 'del') state.cart.splice(idx, 1);
  updateCart();
}

/* ============ checkout tabs & options ============ */
function switchTab(tab) {
  document.querySelectorAll('.ctab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('tab-shipping').classList.toggle('hidden', tab !== 'shipping');
  $('tab-custom').classList.toggle('hidden', tab !== 'custom');
  updateGate();
}

/* ---- server-side risk: which channels this customer may use ---- */
async function refreshAllowedMethods() {
  // localStorage flag is only a hint — the server verdict is the source of truth
  const email = $('custEmail').value.trim();
  const postcode = $('addrPostcode').value.trim();
  const phone = $('custPhone').value.trim();
  try {
    const q = new URLSearchParams({ email, postcode, phone }).toString();
    const j = await (await fetch(`${API}/api/allowed-methods?${q}`)).json();
    state.allowedMethods = j.methods || null;
  } catch { state.allowedMethods = null; }
  renderDeliveryOptions();
}

function renderDeliveryOptions() {
  const t = cartMath();
  const allowed = state.allowedMethods; // null = unknown, treat all as allowed
  const restricted = (id) => allowed && !allowed.includes(id);
  let shownRestriction = false;
  $('deliveryList').innerHTML = state.config.shipping.methods.filter((m) => !m.gated).map((m) => {
    let why = null;
    const rate = m.price[t.size];
    const rules = m.rules || {};
    if (rate === null) why = 'not available';
    else if (rules.max_items_total != null && t.items > rules.max_items_total) why = `orders over £${rules.max_items_total}`;
    else if (rules.max_packed_grams != null && t.packedGrams > rules.max_packed_grams) why = `over ${rules.max_packed_grams}g packed`;
    else if (restricted(m.id)) { why = 'unavailable for this order'; shownRestriction = true; }
    let priceTxt;
    if (why) priceTxt = `<span class="muted">✖ ${why}</span>`;
    else if (t.allFree) priceTxt = '<b class="free">FREE</b>';
    else if (t.size === 'medium' && rules.medium_flat_max_dim_mm != null && t.maxDim && t.maxDim <= rules.medium_flat_max_dim_mm)
      priceTxt = `£${m.price.small.toFixed(2)} <small class="muted">(fits 1kg dims)</small>`;
    else priceTxt = `£${rate.toFixed(2)}`;
    return `<label class="opt-row ${why ? 'disabled' : ''}">
      <input type="radio" name="delivery" value="${esc(m.id)}" ${m.id === state.shipMethod ? 'checked' : ''} ${why ? 'disabled' : ''}>
      <span class="dot" style="background:${m.dot}"></span>
      <span class="opt-name">${esc(m.label)}<br><small class="muted">${esc(m.desc)}</small></span>
      <span class="opt-price">${priceTxt}</span>
    </label>`;
  }).join('');
  const coll = state.config.shipping.methods.find((m) => m.gated);
  const collBlocked = restricted(coll.id);
  $('customList').innerHTML = `<label class="opt-row ${collBlocked ? 'disabled' : ''}">
    <input type="radio" name="delivery" value="${esc(coll.id)}" ${state.shipMethod === coll.id ? 'checked' : ''} ${collBlocked ? 'disabled' : ''}>
    <span class="dot" style="background:${coll.dot}"></span>
    <span class="opt-name">${esc(coll.label)}<br><small class="muted">${collBlocked ? 'unavailable for this order' : esc(coll.desc) + ' — verify below'}</small></span>
    <span class="opt-price">FREE</span>
  </label>`;
  if (collBlocked && state.shipMethod === coll.id) {
    state.shipMethod = state.config.shipping.methods.find((m) => !m.gated && methodAvailable(m, t.size, t.items, t.packedGrams))?.id
      || state.config.shipping.methods.find((m) => !m.gated)?.id;
  }
  // neutral message only — never an accusation, never a reason
  const noteEl = $('riskNote');
  if (noteEl) noteEl.classList.toggle('hidden', !shownRestriction);
  document.querySelectorAll('input[name=delivery]').forEach((r) =>
    r.addEventListener('change', () => { state.shipMethod = r.value; updateCart(); }));
  $('lockerBox').classList.toggle('hidden', state.shipMethod !== 'inpost_locker');
}

function renderPayments() {
  const sellersCfg = state.config.sellers || {};
  const cashAllowed = state.shipMethod === 'collection'
    && state.cart.every((i) => (sellersCfg[i.seller || 'MS Tools'] || {}).allow_cash === true);
  $('paymentList').innerHTML = [
    { id: 'payment_link', label: 'Payment link', desc: 'Anyone · we email you a secure link for the exact amount' },
    { id: 'bank_transfer', label: 'Bank transfer', desc: 'Alternative · details shown after ordering · collection orders priced lower' },
    { id: 'cash', label: 'Cash', desc: cashAllowed
        ? 'On local collection · priced lower · referral codes stack'
        : 'Not available — cash is collection-only for sellers who accept it',
      disabled: !cashAllowed },
  ].map((p) => `<label class="opt-row ${p.disabled ? 'disabled' : ''}">
    <input type="radio" name="payment" value="${p.id}" ${state.payment === p.id ? 'checked' : ''} ${p.disabled ? 'disabled' : ''}>
    <span class="dot" style="background:${p.id === 'cash' ? '#8a2be2' : p.id === 'payment_link' ? '#2f7cf6' : '#3ecf6f'}"></span>
    <span class="opt-name">${p.label}<br><small class="muted">${p.desc}</small></span>
  </label>`).join('');
  $('paymentList').querySelectorAll('input[name=payment]').forEach((r) =>
    r.addEventListener('change', () => { state.payment = r.value; updateCart(); }));
  // cash is collection + own-stock only — bounce back to bank transfer otherwise
  if (state.payment === 'cash' && !cashAllowed) {
    state.payment = 'bank_transfer';
    const bt = qs('input[name=payment][value=bank_transfer]');
    if (bt) bt.checked = true;
  }
}

const DOORSTEP_METHODS = ['rm_large_letter', 'rm_tracked48', 'inpost_doorstep'];

function updateGate() {
  const gated = state.payment === 'cash' || state.shipMethod === 'collection';
  $('referralBox').classList.remove('hidden');
  const t = cartMath();
  // a valid referral partner code lets the partner handle collection/cash for their customer
  const partnerHandled = t.partner && state.shipMethod === 'collection';
  if (partnerHandled && !state.gate.verified) {
    state.gate = { verified: true, email: `partner:${t.partner.code}`, partner: t.partner.code };
  }
  // the gate shows whenever the channel needs verification and the customer isn't verified yet
  const needGate = gated && !state.gate.verified;
  $('gateBox').classList.toggle('hidden', !needGate);
  if (state.gate.verified && state.gate.partner) {
    $('gateStatus').innerHTML = `<span style="color:var(--good)">✔ collection handled by partner ${esc(state.gate.partner)}</span>`;
  }
  // doorstep address
  const needAddress = DOORSTEP_METHODS.includes(state.shipMethod);
  $('addressBox').classList.toggle('hidden', !needAddress);
  // mixed-seller note
  const sellers = [...new Set(state.cart.map((i) => i.seller || 'MS Tools'))];
  const note = $('sellerNote');
  if (sellers.length > 1) {
    note.innerHTML = `🏷 Your order contains items from <strong>${sellers.length} sellers</strong> —
      ${esc(sellers.filter((s) => s !== 'MS Tools').join(', '))} ship from their own supplier and may
      arrive separately. Free shipping applies per seller.`;
    note.classList.remove('hidden');
  } else {
    note.classList.add('hidden');
  }
}

/* ============ gate (hard: cash/collection require verification) ============
   The server decides which domains are instant vs code-gated — the client just
   relays: send code → verify code → hold the signed token for /api/order. */

async function verifyGate() {
  const email = $('gateEmail').value.trim().toLowerCase();
  const accessCode = $('gateCode').value.trim();
  const emailCode = ($('gateEmailCode') ? $('gateEmailCode').value : '').trim();
  const status = $('gateStatus');
  // 1. access code (we hand these out via the chat)
  if (accessCode) {
    const res = await fetch(`${API}/api/auth/code`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: accessCode }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.token) {
      state.gate = { verified: true, email: email || null, token: j.token };
      status.innerHTML = '<span style="color:var(--good)">✔ code accepted</span>';
      return;
    }
    status.innerHTML = `<span style="color:var(--bad)">✖ ${esc(j.detail || 'invalid code')}</span>`;
    return;
  }
  // 2. emailed code — proves mailbox ownership, token is bound to the email
  if (email && emailCode) {
    const res = await fetch(`${API}/api/auth/email-code/verify`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code: emailCode }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.token) {
      state.gate = { verified: true, email, token: j.token };
      status.innerHTML = `<span style="color:var(--good)">✔ ${esc(email)} verified</span>`;
      return;
    }
    status.innerHTML = `<span style="color:var(--bad)">✖ ${esc(j.detail || 'wrong or expired code')}</span>`;
    return;
  }
  // 3. nothing typed yet — request a code (instant domains verify with no code)
  if (email) { await sendEmailCode(); return; }
  status.innerHTML = '<span style="color:var(--bad)">✖ enter your email for a code, or an access code</span>';
}

async function sendEmailCode() {
  const email = $('gateEmail').value.trim().toLowerCase();
  const note = $('emailCodeNote');
  const status = $('gateStatus');
  if (!email.includes('@')) { note.textContent = 'Enter your email first.'; return; }
  note.textContent = 'Sending…';
  try {
    const r = await fetch(`${API}/api/auth/email-code`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.instant) {
      state.gate = { verified: true, email, instant: true };
      note.textContent = '✔ verified — no code needed for your email domain';
      status.innerHTML = `<span style="color:var(--good)">✔ ${esc(email)} verified</span>`;
      return;
    }
    if (!r.ok) throw new Error(j.detail || 'Could not send');
    note.textContent = '✔ code sent — check the inbox (and spam), then enter it below and press Verify';
    const codeField = $('gateEmailCode');
    if (codeField) codeField.focus();
  } catch (e) { note.textContent = '⚠ ' + e.message; }
}

/* ============ InPost locker picker (location-aware) ============ */
let lockers = [], lockerMap = null, markers = [], lockerOrigin = null;

function haversine(a, b) {
  const R = 6371, toR = (x) => x * Math.PI / 180;
  const dLat = toR(b.lat - a.lat), dLon = toR(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function openLockerPicker() {
  $('lockerModal').classList.remove('hidden');
  if (lockers.length) return renderLockers();
  try { lockers = (await (await fetch(`${API}/api/lockers`)).json()); } catch { lockers = []; }
  renderLockers();
}

async function locateByPostcode() {
  const pc = $('postcodeInput').value.trim();
  if (!pc) return;
  // server proxies InPost's own postcode search (no geocoding needed)
  try {
    const list = await (await fetch(`${API}/api/lockers?postcode=${encodeURIComponent(pc)}`)).json();
    if (!list.length) throw new Error('none');
    lockers = list;
    lockerOrigin = null;
    renderLockers();
  } catch {
    alert('No lockers found for that postcode — try including the space, e.g. OX1 1PB');
  }
}

async function locateByGeo() {
  if (!navigator.geolocation) return alert('Geolocation not supported on this device.');
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      lockerOrigin = { lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'your location' };
      try {
        lockers = await (await fetch(`${API}/api/lockers?lat=${lockerOrigin.lat}&lon=${lockerOrigin.lon}`)).json();
      } catch { /* keep previous list */ }
      renderLockers();
    },
    () => alert('Could not get your location — enter a postcode instead.'),
  );
}

function renderLockers() {
  let list = lockers.filter((l) => {
    const term = $('lockerSearch').value.toLowerCase();
    return !term || `${l.name} ${l.address}`.toLowerCase().includes(term);
  });
  if (lockerOrigin) {
    list = list
      .filter((l) => l.lat && l.lon)
      .map((l) => ({ ...l, dist: haversine(lockerOrigin, l) }))
      .sort((a, b) => a.dist - b.dist);
  }
  $('lockerList').innerHTML = list.slice(0, 80).map((l) => `
    <div class="locker-item"><strong>${esc(l.name)}</strong>${l.dist != null ? ` <span class="muted">· ${l.dist.toFixed(1)} km</span>` : ''}
    <div class="addr">${esc(l.address)}</div></div>`).join('')
    || '<p class="muted">No lockers found.</p>';
  $('lockerList').querySelectorAll('.locker-item').forEach((el, i) =>
    el.addEventListener('click', () => selectLocker(list[i])));

  if (!lockerMap) {
    lockerMap = L.map('lockerMap').setView([52.48, -1.9], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(lockerMap);
  }
  markers.forEach((m) => lockerMap.removeLayer(m));
  markers = list.filter((l) => l.lat && l.lon).slice(0, 80).map((l) =>
    L.marker([l.lat, l.lon]).addTo(lockerMap).bindPopup(`<b>${esc(l.name)}</b><br>${esc(l.address)}`));
  if (lockerOrigin && markers.length) {
    L.marker([lockerOrigin.lat, lockerOrigin.lon], { opacity: 0.6 })
      .addTo(lockerMap).bindPopup(`You are here (${lockerOrigin.label})`);
    lockerMap.fitBounds(L.featureGroup(markers).getBounds().pad(0.2));
  } else if (markers.length) {
    lockerMap.fitBounds(L.featureGroup(markers).getBounds().pad(0.2));
  }
}

function selectLocker(l) {
  state.locker = l;
  $('lockerLabel').textContent = `✔ ${l.name} — ${l.address}`;
  $('lockerModal').classList.add('hidden');
}
/* ============ chatbot (tree + scored free-text, append-order UX) ============ */
let chatNodes = null, chatNode = 'start';
const myOrders = () => JSON.parse(localStorage.getItem('mstools_orders') || '[]'); // [{ref, email}]

async function openChat() {
  chatNodes = allNodes(state.step === 'checkout' ? 'checkout' : (state.step === 'filament' || state.step === 'model') ? 'items' : 'general');
  chatNode = 'start';
  $('chatBody').innerHTML = '';
  renderChatNode();
  // surface staff replies on open tickets
  const mine = JSON.parse(localStorage.getItem('mstools_tickets') || '[]');
  for (const t of mine.slice(-3)) {
    try {
      const r = await fetch(`${API}/api/support/ticket/${t.id}?email=${encodeURIComponent(t.email)}`);
      if (!r.ok) continue;
      const j = await r.json();
      const staff = j.messages.filter(m => m.from === 'staff');
      const lastStaff = staff[staff.length - 1];
      if (lastStaff && (!t.seen || t.seen < lastStaff.at)) {
        chatAdd(`📬 <strong>Reply on ticket ${esc(j.id)}</strong> (${esc(j.status)}):<br>${esc(lastStaff.text)}`);
        chatOpts([{ label: 'Reply to ticket', action: 'ticket' }]);
        t.seen = lastStaff.at;
        localStorage.setItem('mstools_tickets', JSON.stringify(mine));
      }
    } catch {}
  }
}

function chatAdd(html, cls = 'bot') {
  const body = $('chatBody');
  body.insertAdjacentHTML('beforeend', `<div class="chat-msg ${cls}">${html}</div>`);
  body.insertAdjacentHTML('beforeend', `<div class="chat-meta muted">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>`);
  body.scrollTop = body.scrollHeight;
}

function chatOpts(options) {
  const body = $('chatBody');
  const wrap = document.createElement('div');
  wrap.className = 'chat-opts';
  wrap.innerHTML = options.map((o, i) =>
    `<button class="chat-opt" data-i="${i}">${o.label}</button>`).join('');
  body.appendChild(wrap);
  body.scrollTop = body.scrollHeight;
  wrap.querySelectorAll('.chat-opt').forEach((b) =>
    b.addEventListener('click', () => {
      const opt = options[+b.dataset.i];
      chatAdd(opt.label, 'you');
      wrap.remove();
      runChatAction(opt);
    }));
}

function renderChatNode() {
  const node = chatNodes[chatNode] || chatNodes.start;
  // hide options that need an order when the customer has none
  const opts = (node.options || []).filter((o) => !o.needsOrder || myOrders().length);
  chatAdd(node.text);
  chatOpts(opts);
}

function runChatAction(opt) {
  if (opt.action === 'track') {
    const mine = myOrders();
    if (mine.length) {
      const last = mine[mine.length - 1];
      goTrack(last.ref, last.email);
    } else {
      location.href = 'track.html';
    }
    return;
  }
  if (opt.action === 'locker') { openLockerPicker(); return; }
  if (opt.action === 'human' || opt.action === 'ticket_code') {
    openTicketForm(opt.action === 'ticket_code' ? 'access_code' : 'general');
    return;
  }
  if (opt.action === 'ticket' || opt.action === 'ticket_damaged') {
    openTicketForm(opt.action === 'ticket_damaged' ? 'damaged' : 'general');
    return;
  }
  if (opt.action === 'claim') { claimFlow(); return; }
  if (opt.next) { chatNode = opt.next; renderChatNode(); return; }
  if (opt.text) chatAdd(opt.text);
}

/* ---- support ticket form, rendered inside the chat ---- */
let chatTopic = 'general';

function openTicketForm(topic = 'general') {
  chatTopic = topic;
  const knownEmail = auth?.email || myOrders()[0]?.email || '';
  const knownRef = myOrders()[0]?.ref || '';
  const body = $('chatBody');
  body.insertAdjacentHTML('beforeend', `
    <div class="chat-msg bot">${topic === 'damaged'
      ? 'Claim ticket — <strong>attach photos of the item AND the packaging</strong>. Couriers require proof before they pay out, so without photos we can\'t claim.'
      : 'Open a support ticket — we reply by email and right here in this chat.'}</div>
    <div class="chat-ticket" id="ticketForm">
      <input type="text" id="tkRef" placeholder="Order ref (optional, e.g. ${knownRef || 'MST-XXXXXX'})" value="${knownRef}">
      ${knownEmail ? '' : '<input type="email" id="tkEmail" placeholder="Your email">'}
      <textarea id="tkMsg" rows="3" placeholder="${topic === 'damaged' ? 'What arrived damaged? Photos below are essential (courier insurance).' : topic === 'access_code' ? 'Tell us which collection order this is for (ref).' : 'How can we help?'}"></textarea>
      ${topic === 'damaged' ? '<input type="file" id="tkPhoto" accept="image/*" multiple>' : ''}
      <div style="display:flex;gap:.4rem">
        <button class="btn btn-primary" id="tkSubmit">Send ticket</button>
        ${knownEmail ? `<span class="muted" style="align-self:center">as ${knownEmail}</span>` : ''}
      </div>
    </div>`);
  body.scrollTop = body.scrollHeight;
  $('tkSubmit').addEventListener('click', submitTicket);
}

async function submitTicket() {
  const email = $('tkEmail') ? $('tkEmail').value.trim() : (auth?.email || myOrders()[0]?.email || '');
  const message = $('tkMsg').value.trim();
  const ref = $('tkRef').value.trim();
  if (!email.includes('@')) { $('tkMsg').placeholder = 'Email required!'; $('tkMsg').before(document.createTextNode('Add your email first — ')); return; }
  if (!message) return alert('Write a short description first.');
  const fd = new FormData();
  fd.append('email', email);
  fd.append('message', message);
  fd.append('topic', chatTopic || 'general');
  if (ref) fd.append('ref', ref);
  const photo = $('tkPhoto');
  if (photo?.files) [...photo.files].forEach((f, i) => fd.append(`photo${i}`, f));
  $('tkSubmit').disabled = true;
  try {
    const r = await fetch(`${API}/api/support/ticket`, { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.detail || 'Failed');
    $('ticketForm').remove();
    chatAdd(`✅ Ticket <strong>${esc(j.id)}</strong> opened${j.photos?.length ? ` with ${j.photos.length} photo(s)` : ''}. ` +
      `We'll reply by email to <b>${esc(email)}</b> and in this chat — reopen the chat any time to see our reply.`);
    const mine = JSON.parse(localStorage.getItem('mstools_tickets') || '[]');
    mine.push({ id: j.id, email });
    localStorage.setItem('mstools_tickets', JSON.stringify(mine));
  } catch (e) {
    alert('Could not open ticket: ' + e.message);
  }
}

async function claimFlow() {
  const mine = myOrders();
  if (!mine.length) {
    chatAdd("You'll need your order reference (from your confirmation email) to raise a claim — then use the button on the tracking page.");
    chatOpts([{ label: '🔎 Open tracking', action: 'track' }, { label: 'Topics', next: 'start' }]);
    return;
  }
  const last = mine[mine.length - 1];
  const r = await fetch(`${API}/api/support/claim`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: last.ref, email: last.email }),
  });
  const j = await r.json();
  if (r.ok) {
    chatAdd(`📕 Claim raised on <b>${esc(last.ref)}</b>. We're giving the courier a little more time, then we act on it — you'll see the claim state on the tracking page.`);
  } else {
    chatAdd(`⚠ ${j.detail || 'Could not raise the claim'} — try the tracking page, or open a ticket.`);
    chatOpts([{ label: '🔎 Open tracking', action: 'track' }, { label: 'Topics', next: 'start' }]);
  }
}

function chatFreeText(text) {
  chatAdd(text, 'you');
  const body = $('chatBody');
  body.insertAdjacentHTML('beforeend', `<div class="chat-typing">•••</div>`);
  body.scrollTop = body.scrollHeight;
  setTimeout(() => {
    body.querySelector('.chat-typing')?.remove();
    const hit = matchIntent(text, myOrders().length > 0);
    if (hit) { chatNode = hit.node; renderChatNode(); return; }
    chatAdd(`I'm a small bot and didn't catch that 😅 Try keywords like <em>delivery, price, locker, track, damaged, cancel, referral</em> — or grab a human:`);
    chatOpts([
      { label: '🎫 Open a ticket', action: 'ticket' },
      { label: 'Show topics', next: 'start' },
    ]);
  }, 450);
}

/* ============ order tracking (page) ============ */
function goTrack(ref, email, token) {
  const p = new URLSearchParams({ ref: ref || '', email: email || '' });
  if (token) p.set('t', token);
  location.href = `track.html?${p.toString()}`;
}


/* ============ order ============ */
async function placeOrder() {
  if (!state.cart.length) return alert('Your cart is empty.');
  if (state.payment === 'cash' && (state.shipMethod !== 'collection'
      || !state.cart.every((i) => (state.config.sellers?.[i.seller || 'MS Tools'] || {}).allow_cash)))
    return alert('Cash is only possible on collection for sellers who accept it — partner items may need bank transfer.');
  if (!$('custName').value.trim() || !$('custEmail').value.trim())
    return alert('Please fill in your name and email.');

  const t = cartMath();
  const gated = state.payment === 'cash' || state.shipMethod === 'collection';
  if (gated && !state.gate.verified) {
    $('gateBox').classList.remove('hidden');
    return alert('Custom solutions need verification first — enter your email above for an instant code, or use an access code from the chat.');
  }

  // address required for doorstep delivery; locker required for locker delivery
  let address = null;
  if (DOORSTEP_METHODS.includes(state.shipMethod)) {
    address = {
      line1: $('addr1').value.trim(), line2: $('addr2').value.trim(),
      city: $('addrCity').value.trim(), postcode: $('addrPostcode').value.trim().toUpperCase(),
    };
    if (!address.line1 || !address.city || !address.postcode)
      return alert('Please fill in your delivery address (line 1, city and postcode).');
  }
  if (state.shipMethod === 'inpost_locker' && !state.locker)
    return alert('Choose an InPost locker first — delivery goes to the locker, not your address.');

  const payload = {
    customer: {
      name: $('custName').value.trim(),
      email: $('custEmail').value.trim(),
      phone: $('custPhone').value.trim(),
    },
    items: state.cart.map((i) => ({ ...i })),
    delivery: {
      method: state.shipMethod,
      locker: state.locker ? { name: state.locker.name, address: state.locker.address } : null,
      address,
    },
    payment: state.payment,
    size_class: t.size,
    sellers: [...new Set(state.cart.map((i) => i.seller || 'MS Tools'))],
    seller_note: [...new Set(state.cart.map((i) => i.seller || 'MS Tools'))].length > 1
      ? 'Multiple sellers — partner items ship separately' : null,
    referral: t.refPct ? t.ref.code : null,
    referral_partner: t.partner ? { code: t.partner.code, pct: t.partnerPct, customer_pct: t.partnerCustomerPct } : null,
    gate: {
      verified: state.gate.verified,
      email: state.gate.email,
      token: state.gate.token || null,
      partner_code: t.partner?.code || state.gate.partner || null,
    },
    totals: {
      items: +t.items.toFixed(2), shipping: +(t.ship ?? 0).toFixed(2),
      discount: +t.disc.toFixed(2), total: +t.total.toFixed(2),
    },
  };

  $('placeOrderBtn').disabled = true;
  try {
    const fd = new FormData();
    fd.append('payload', JSON.stringify(payload));
    [...new Set(state.cart.map((i) => i.model))].forEach((name, i) => {
      const f = state.files[name];
      if (f) fd.append(`file_${i}`, f, name);
    });
    const res = await fetch(`${API}/api/order`, { method: 'POST', body: fd });
    const out = await res.json();
    if (!res.ok) {
      if (out.restricted) {
        // server risk restriction — refresh what's allowed, tell them neutrally
        state.riskNeutral = true;
        await refreshAllowedMethods();
        throw new Error('Some delivery options aren\'t currently available for this order — please pick another and try again.');
      }
      if (res.status === 400 && /verif/i.test(out.detail || '')) {
        $('gateBox').classList.remove('hidden');
        updateGate();
      }
      throw new Error(out.detail || 'Order failed');
    }

    const pending = out.status === 'pending_verification';
    $('orderResult').className = pending ? 'order-pending' : 'order-ok';
    // remember this order so the chatbot/tracking know the customer has ordered
    const mine = myOrders();
    mine.push({ ref: out.reference, email: payload.customer.email });
    localStorage.setItem('mstools_orders', JSON.stringify(mine));
    $('orderResult').innerHTML = `
      <h3>✅ Order received!</h3>
      <p>Reference: <code>${esc(out.reference)}</code></p>
      ${payload.payment === 'payment_link' ? `
        <p>💳 We'll email a secure <strong>payment link</strong> for <strong>£${out.totals?.total?.toFixed(2) ?? payload.totals.total.toFixed(2)}</strong> to ${esc(payload.customer.email)} shortly — pay it and we start printing straight away.</p>` : ''}
      ${payload.payment === 'bank_transfer' ? (out.payment_split || []).length > 1 ? `
        <p>Pay each seller separately (use <strong>${esc(out.reference)}</strong> as the reference on all):</p>
        ${(out.payment_split).map((p) => `
          <div class="panel" style="padding:.7rem 1rem">
            <strong>${esc(p.seller)}</strong> — £${p.amount.toFixed(2)}<br>
            <code>${esc(p.bank_details || state.config.bank_details)}</code>
          </div>`).join('')}
        <p class="muted">Parcels may arrive separately.</p>` : `
        <p>Pay <strong>£${out.totals?.total?.toFixed(2) ?? payload.totals.total.toFixed(2)}</strong> by bank transfer:<br>
        <code>${esc(state.config.bank_details)}</code><br>
        Use <strong>${esc(out.reference)}</strong> as the payment reference.</p>` : ''}
      ${payload.payment === 'cash' ? `<p>We'll confirm cash collection details with you shortly.</p>` : ''}
      <button class="btn btn-primary" id="trackThisBtn">Track this order ›</button>
      <p class="muted">Save your reference — you can track the order any time.</p>`;
    $('orderResult').classList.remove('hidden');
    $('placeOrderBtn').classList.add('hidden');
    // send them straight to their tracking page
    goTrack(out.reference, payload.customer.email, out.track_token);
  } catch (e) {
    alert(`Order failed: ${e.message}`);
  } finally {
    $('placeOrderBtn').disabled = false;
  }
}

/* ============ account ============ */
let auth = null; // {token, email, name}

function switchAuthTab(tab) {
  document.querySelectorAll('[data-authtab]').forEach((b) => b.classList.toggle('active', b.dataset.authtab === tab));
  $('authSubmitBtn').textContent = tab === 'signup' ? 'Create account' : 'Log in';
  $('authName').classList.toggle('hidden', tab !== 'signup');
  $('authSubmitBtn').dataset.mode = tab;
}

function openAccount() {
  $('accountModal').classList.remove('hidden');
  if (auth) { renderAccountView(); return; }
  $('authForms').classList.remove('hidden');
  $('accountView').classList.add('hidden');
  switchAuthTab('login');
}

function authHeaders() {
  return auth ? { Authorization: `Bearer ${auth.token}` } : {};
}

async function authSubmit() {
  const mode = $('authSubmitBtn').dataset.mode || 'login';
  const body = {
    email: $('authEmail').value.trim(),
    password: $('authPass').value,
  };
  if (mode === 'signup') body.name = $('authName').value.trim();
  const err = $('authError');
  err.classList.add('hidden');
  try {
    const r = await fetch(`${API}/api/auth/${mode === 'signup' ? 'register' : 'login'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.detail || 'Failed');
    auth = { token: j.token, email: j.email, name: j.name };
    localStorage.setItem('mstools_auth', JSON.stringify(auth));
    renderAccountView();
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove('hidden');
  }
}

function logout() {
  auth = null;
  localStorage.removeItem('mstools_auth');
  $('accountModal').classList.add('hidden');
  updateUserPill();
}

function restoreSession() {
  try {
    auth = JSON.parse(localStorage.getItem('mstools_auth') || 'null');
  } catch { auth = null; }
  updateUserPill();
}

async function renderAccountView() {
  $('authForms').classList.add('hidden');
  $('accountView').classList.remove('hidden');
  $('authError').classList.add('hidden');
  try {
    const r = await fetch(`${API}/api/me`, { headers: authHeaders() });
    if (r.status === 401) { logout(); return; }
    const me = await r.json();
    $('accName').textContent = me.name;
    $('accEmail').textContent = me.email;
    $('accPoints').textContent = `${me.points_grams}g`;
    $('accOrders').innerHTML = me.orders.length
      ? me.orders.map((o) => `
        <div class="acc-order" data-ref="${o.reference}" data-email="${me.email}">
          <strong>${o.reference}</strong>
          <span class="muted">${o.status}${o.total != null ? ` · £${o.total.toFixed(2)}` : ''}</span>
          <button class="btn btn-ghost">Track ›</button>
        </div>`).join('')
      : '<p class="muted">No orders yet — place one and it appears here.</p>';
    $('accOrders').querySelectorAll('.acc-order').forEach((el) =>
      el.addEventListener('click', () => {
        $('accountModal').classList.add('hidden');
        goTrack(el.dataset.ref, el.dataset.email);
      }));
    updateUserPill();
  } catch {
    /* offline — show cached name */
    $('accName').textContent = auth.name;
    $('accEmail').textContent = auth.email;
  }
}

function updateUserPill() {
  if (auth) {
    $('userName').textContent = auth.name;
    // fetch points in the background
    fetch(`${API}/api/me`, { headers: authHeaders() })
      .then((r) => r.ok ? r.json() : null)
      .then((me) => {
        if (me) $('rewardsPill').textContent = `${me.points_grams}g Rewards Points`;
      })
      .catch(() => {});
  } else {
    $('userName').textContent = 'User001';
    $('rewardsPill').textContent = 'Sign in for rewards';
  }
}

/* ---- tickets on the tracking page ---- */
async function loadTrackTickets(ref, email) {
  const box = $('trackTickets');
  if (!box) return;
  const mine = JSON.parse(localStorage.getItem('mstools_tickets') || '[]');
  const emails = new Set([email.toLowerCase(), ...mine.map((t) => t.email.toLowerCase())]);
  let tickets = [];
  try {
    tickets = (await (await fetch(`${API}/api/support/mine?email=${encodeURIComponent([...emails][0] || email)}`)).json());
  } catch { return; }
  if (!tickets.length) {
    box.innerHTML = `<p class="muted">Need help with this order? Open the chat (bottom-right) — tickets land here too.</p>`;
    return;
  }
  box.innerHTML = `<h4 style="margin:.8rem 0 .2rem">Support tickets</h4>` + tickets.map((t) => `
    <div class="ticket-mini" data-tid="${esc(t.id)}">
      <strong>${esc(t.id)}</strong> · ${esc(t.topic)} · <span class="badge ${esc(t.status)}">${esc(t.status)}</span>
      ${t.last ? `<div class="muted">Last: ${t.last.from === 'staff' ? '👤 we said: ' : 'you said: '}${esc(t.last.text.slice(0, 80))}</div>` : ''}
      <button class="btn btn-ghost" data-open="${esc(t.id)}">Open thread</button>
    </div>`).join('');
  box.querySelectorAll('[data-open]').forEach((b) =>
    b.addEventListener('click', () => openTicketThread(b.dataset.open, email)));
}

async function openTicketThread(tid, email) {
  try {
    const t = await (await fetch(`${API}/api/support/ticket/${tid}?email=${encodeURIComponent(email)}`)).json();
    const box = $('trackTickets');
    const msgs = t.messages.map((m) =>
      `<div class="chat-msg ${m.from === 'staff' ? 'bot' : 'you'}">${esc(m.text)}</div>`).join('');
    box.innerHTML = `
      <h4 style="margin:.8rem 0 .2rem">Ticket ${esc(t.id)} <span class="badge ${esc(t.status)}">${esc(t.status)}</span></h4>
      <div class="thread">${msgs}</div>
      ${t.photos?.length ? `<p class="muted">📎 ${t.photos.length} photo(s) attached</p>` : ''}
      <textarea id="tkReply" rows="2" placeholder="Reply…"></textarea>
      <button class="btn btn-primary" id="tkReplyBtn">Send</button>
      <span class="muted" id="tkReplyNote"></span>`;
    $('tkReplyBtn').addEventListener('click', async () => {
      const r = await fetch(`${API}/api/support/ticket/${tid}/message`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, message: $('tkReply').value }),
      });
      $('tkReplyNote').textContent = r.ok ? '✔ sent' : '⚠ failed';
      if (r.ok) openTicketThread(tid, email);
    });
    box.scrollIntoView({ behavior: 'smooth' });
  } catch { /* ignore */ }
}

// exposed for automated tests / console debugging
window.__handleFile = handleFile;
window.__state = state;
window.__updateCart = updateCart;
window.__auth = () => auth;
