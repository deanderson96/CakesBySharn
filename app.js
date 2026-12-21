/**
 * Cakes by Sharn — menu and enquiry builder.
 * Edit catalog.js, then run node scripts/sync-catalog.mjs before release.
 * Price types: "fixed" (known price), "from" (starting price), "quote" (ask for a quote).
 */
const formatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const ENQUIRY_EMAIL = 'cakesbysharnx@hotmail.com';
const MAX_QUANTITY = 50;
let pendingRequest = null;
let submitting = false;
const filtersElement = document.querySelector('#menu-filters');
const groupsElement = document.querySelector('#menu-groups');
const basketItemsElement = document.querySelector('#basket-items');
const basketCountElement = document.querySelector('#basket-count');
const basketTotalElement = document.querySelector('#basket-total');
const enquirySection = document.querySelector('#enquiry');
const enquiryShortcut = document.querySelector('#basket-trigger');
const menuLabel = document.querySelector('#menu-label');
const allBakes = document.querySelector('#all-bakes');
const dateGuidance = document.querySelector('#date-guidance');
let received = false;
const toastElement = document.querySelector('#toast');
const enquiryError = document.querySelector('#enquiry-error');
const notesField = document.querySelector('#order-notes');
const dateField = document.querySelector('#preferred-date');
const form = document.querySelector('#enquiry-form');
let activeFilter = 'all';
let toastTimer;
const ITEM_LOOKUP = new Map(MENU.flatMap(group => group.items.map((item, index) => [group.id + ':' + index, { ...item, group: group.title }])));
let cart = {};
// Remove the basket created by older site versions; new enquiries stay in memory only.
try { localStorage.removeItem('cakes-by-sharn-enquiry-v1'); } catch (_) {}
function localToday() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
// Dates are calendar dates in the bakery's timezone, including across clock changes.
function setMinimumDate() {
  dateField.min = localToday();
  const leadDate = new Date(dateField.min + 'T12:00:00Z');
  leadDate.setUTCDate(leadDate.getUTCDate() + 14);
  const early = dateField.value && dateField.value >= dateField.min &&
    dateField.value < leadDate.toISOString().slice(0,10);
  dateGuidance.classList.toggle('short-notice', Boolean(early));
  dateGuidance.textContent = early
    ? 'This is less than two weeks away. You can still ask and Sharn will check availability.'
    : 'Please allow two weeks’ notice.';
}
function clearEnquiryError() {
  enquiryError.hidden = true;
  enquiryError.textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
}
function showEnquiryError(message, field) {
  enquiryError.textContent = message;
  enquiryError.hidden = false;
  if (field) field.after(enquiryError);
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-errormessage','enquiry-error');
    field.focus();
  } else enquiryError.focus();
}
function validateEnquiry() {
  clearEnquiryError();
  setMinimumDate();
  if (!dateField.value) {
    showEnquiryError('Choose a preferred date.', dateField);
    return false;
  }
  if (dateField.value < dateField.min || Number.isNaN(Date.parse(dateField.value))) {
    showEnquiryError('Choose today or a future date.', dateField);
    return false;
  }
  const address = document.querySelector('#delivery-address');
  if (fulfilmentField.value === 'delivery' && address.value.trim().length < 10) {
    showEnquiryError('Enter your delivery address and postcode.', address);
    return false;
  }
  if (!Object.keys(cart).length && notesField.value.trim().length < 10) {
    showEnquiryError('Add an item or describe your request in at least 10 characters.', notesField);
    return false;
  }
  const name = document.querySelector('#customer-name');
  if (!name.value.trim()) {
    showEnquiryError('Enter your name.', name);
    return false;
  }
  const email = emailField.value.trim();
  const mobile = normalizedUkMobile(mobileField.value.trim());
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    showEnquiryError('Enter a valid email address.', emailField);
    return false;
  }
  if (!/^\+447[1-57-9]\d{8}$/.test(mobile)) {
    showEnquiryError('Enter a valid UK mobile number, such as 07700 900123.', mobileField);
    return false;
  }
  return true;
}
function priceText(item) {
  if (item.priceType === 'quote') return 'Ask for price';
  if (item.priceType === 'from') return `From ${formatter.format(item.price)}`;
  return formatter.format(item.price);
}
const categories = {
  'afternoon-tea': ['afternoon-tea','Afternoon tea'],
  loaves: ['loaf','Loaf cakes'],
  'traditional-bakes': ['brownies','Traditional bakes'],
  cupcakes: ['cupcakes','Cupcakes'],
  'celebration-cakes': ['celebration-cake','Celebration cakes']
};
const cakeKey = 'celebration-cakes:0';
function displayPrice(price) { return formatter.format(price).replace(/\.00$/, ''); }
function renderFilters() {
  filtersElement.innerHTML = MENU.map(group => {
    const [art, title] = categories[group.id];
    const prices = group.items.map(item => item.price).filter(Number.isFinite);
    const from = prices.length ? 'From ' + displayPrice(Math.min(...prices)) : 'Ask for a quote';
    return `<button type="button" class="filter-button" data-filter="${group.id}" aria-controls="menu-groups" aria-pressed="false">
      <img src="assets/${art}.svg" width="160" height="112" alt="">
      <span>${title}<small>${from}</small></span>
    </button>`;
  }).join('');
  document.querySelector('#cake-from').textContent = '7-inch cake from ' + displayPrice(ITEM_LOOKUP.get(cakeKey).price);
}
function renderMenu() {
  const groups = MENU.filter(group => activeFilter === 'all' || group.id === activeFilter);
  filtersElement.querySelectorAll('button').forEach(button =>
    button.setAttribute('aria-pressed', String(activeFilter === button.dataset.filter)));
  menuLabel.textContent = activeFilter === 'all' ? 'All bakes' : categories[activeFilter][1];
  allBakes.hidden = activeFilter === 'all';
  document.querySelector('#add-hint').hidden = !allBakes.hidden;
  groupsElement.classList.toggle('filtered', !allBakes.hidden);
  groupsElement.innerHTML = groups.map(group => `
    <section class="menu-group" aria-labelledby="menu-${group.id}">
      <h4 id="menu-${group.id}" class="${allBakes.hidden ? '' : 'sr-only'}">${categories[group.id][1]}</h4>
      ${group.note ? `<p class="menu-group-note">${group.note}</p>` : ''}
      ${group.items.map((item, index) => {
        const key = group.id + ':' + index;
        return `<div class="menu-item">
          <div class="menu-item-name">${item.name}${item.detail ? `<span>${item.detail}</span>` : ''}</div>
          <span class="menu-item-price">${priceText(item)}</span>
          <button class="menu-add" type="button" data-add="${key}" aria-label="Add ${item.name} to your enquiry" title="Add to enquiry">+</button>
        </div>`;
      }).join('')}
      ${group.id === 'celebration-cakes' ? '<a class="text-link" data-cake href="#enquiry">Enquire about a cake →</a>' : ''}
    </section>
  `).join('');
  syncMenu();
}
function syncMenu() {
  groupsElement.querySelectorAll('[data-add]').forEach(button => {
    const qty = cart[button.dataset.add] || 0;
    button.disabled = submitting || qty >= MAX_QUANTITY;
    button.closest('.menu-item').classList.toggle('chosen', qty > 0);
    button.textContent = qty ? qty + ' +' : '+';
    button.setAttribute('aria-label', 'Add ' + ITEM_LOOKUP.get(button.dataset.add).name + ' to your enquiry' +
      (qty ? ', ' + qty + ' selected' : ''));
  });
}
function renderBasket() {
  const entries = Object.entries(cart).filter(([key]) => ITEM_LOOKUP.has(key));
  const totalCount = entries.reduce((count, [, qty]) => count + qty, 0);
  enquiryShortcut.hidden = totalCount === 0 || received;
  notesField.required = !totalCount;
  document.querySelector('#notes-hint').textContent = totalCount ? '(optional)' : 'Describe your request in at least 10 characters.';
  syncMenu();
  basketCountElement.textContent = totalCount > 99 ? '99+' : String(totalCount);
  basketCountElement.setAttribute('aria-label', `${totalCount} items in enquiry`);

  if (!entries.length) {
    basketItemsElement.innerHTML = '<div class="basket-empty"><strong>Making a custom request?</strong><p>Describe it in the form or <a href="#menu">choose from the menu</a>.</p></div>';
    basketTotalElement.hidden = true;
    basketTotalElement.replaceChildren();
    return;
  }
  basketItemsElement.innerHTML = entries.map(([key, qty]) => {
    const item = ITEM_LOOKUP.get(key);
    const linePrice = item.priceType === 'quote'
      ? 'Price on request'
      : `${item.priceType === 'from' ? 'From ' : ''}${formatter.format(item.price * qty)}`;
    return `<div class="basket-line">
      <div class="basket-line-info">
        <div class="basket-line-title">${item.name}</div>
        <div class="basket-line-price">${priceText(item)}${item.priceType === 'quote' ? '' : ' each'}</div>
        <div class="basket-line-estimate">${linePrice} ${item.priceType === 'quote' ? '' : 'for ' + qty}</div>
      </div>
      <div class="quantity-controls">
        <button type="button" data-quantity="${key}" data-delta="-1" aria-label="Remove one ${item.name}">−</button>
        <span>${qty}</span>
        <button type="button" data-quantity="${key}" data-delta="1" ${qty >= MAX_QUANTITY ? 'disabled' : ''} aria-label="Add one ${item.name}">+</button>
      </div>
    </div>`;
  }).join('');

  basketTotalElement.hidden = false;
  const pricedEntries = entries.filter(([key]) => ITEM_LOOKUP.get(key).priceType !== 'quote');
  const estimatedTotal = pricedEntries.reduce((sum, [key, qty]) => sum + ITEM_LOOKUP.get(key).price * qty, 0);
  const containsStartingPrices = entries.some(([key]) => ITEM_LOOKUP.get(key).priceType === 'from');
  const containsQuotes = entries.some(([key]) => ITEM_LOOKUP.get(key).priceType === 'quote');
  if (!pricedEntries.length) {
    basketTotalElement.textContent = 'Price on request. Sharn will confirm your quote.';
    return;
  }
  basketTotalElement.innerHTML = `<span class="estimate-total-label">${containsStartingPrices ? 'Estimated total from' : 'Estimated total'}</span>
    <strong class="estimate-total-amount">${formatter.format(estimatedTotal)}</strong>
    <small>${containsQuotes ? 'Excludes items priced on request. ' : ''}Sharn will confirm the final price, including any delivery charge.</small>`;

}
function showToast(message) {
  toastElement.textContent = message;
  toastElement.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove('show'), 2900);
}
function addItem(key) {
  if (submitting || received || !ITEM_LOOKUP.has(key)) return;
  if ((cart[key] || 0) >= MAX_QUANTITY) {
    showToast('Up to 50 per item. Contact Sharn for larger quantities.');
    return;
  }
  cart[key] = (cart[key] || 0) + 1;
  if (notesField.getAttribute("aria-invalid")) clearEnquiryError();
  renderBasket();
  showToast(`${ITEM_LOOKUP.get(key).name} added to your enquiry`);
}
function updateQuantity(key, amount) {
  if (submitting || received || !ITEM_LOOKUP.has(key)) return;
  const newQuantity = Math.max(0, Math.min(MAX_QUANTITY, (cart[key] || 0) + amount));
  if (!newQuantity) delete cart[key];
  else cart[key] = newQuantity;
  renderBasket();
}
function clearEnquiry() {
  if (submitting) return;
  pendingRequest = null;
  received = false;
  enquirySection.classList.remove('received');
  document.querySelector('#clear-enquiry').textContent = 'Clear all';
  cart = {};
  form.reset();
  notesField.placeholder = 'Flavours, number of servings, theme or message on the cake…';
  setMinimumDate();
  clearEnquiryError();
  renderBasket();
  // A successfully submitted enquiry locks its button to prevent duplicates.
  // Clearing the enquiry intentionally starts a fresh submission.
  emailField.value = '';
  mobileField.value = '';
  const submitButton = document.querySelector('#submit-online-enquiry');
  if (submitButton) submitButton.disabled = false;
  toggleDeliveryAddress();
  const result = document.querySelector('#online-enquiry-result');
  if (result) { result.textContent = ''; result.className = 'enquiry-result'; }
  showToast('Enquiry cleared.');
}
renderFilters();
renderMenu();
renderBasket();
setMinimumDate();
if ('IntersectionObserver' in window) {
  const enquiryVisibility = new IntersectionObserver(entries => {
    enquiryShortcut.classList.toggle('enquiry-in-view', entries[0].isIntersecting);
  });
  enquiryVisibility.observe(enquirySection);
}
dateField.addEventListener('focus', setMinimumDate);
dateField.addEventListener('input', setMinimumDate);
form.addEventListener('input', clearEnquiryError);
document.querySelector('#clear-enquiry').addEventListener('click', () => {
  if (!received && (Object.keys(cart).length || [...form.querySelectorAll('input, textarea')].some(field => field.value)) &&
    !window.confirm('Clear all selections and your details?')) return;
  clearEnquiry();
  document.querySelector('#enquiry-title').focus();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (onlineEnabled) document.querySelector('#submit-online-enquiry').click();
});
document.querySelector('#year').textContent = new Date().getFullYear();

function showCategory(category) {
  activeFilter = category;
  renderMenu();
  menuLabel.focus({ preventScroll:true });
  document.querySelector('#menu-results').scrollIntoView({block:'start'});
}
filtersElement.addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (button) showCategory(button.dataset.filter);
});
allBakes.addEventListener('click', () => {
  activeFilter = 'all';
  renderMenu();
  filtersElement.querySelector('button').focus({preventScroll:true});
  document.querySelector('#menu').scrollIntoView();
});
document.addEventListener('click', event => {
  const add = event.target.closest('[data-add]');
  const cake = event.target.closest('[data-cake]');
  const custom = event.target.closest('[data-custom]');
  if (submitting) return;
  if (received && (add || cake || custom)) {
    if (!window.confirm('Start a new enquiry? Save your previous reference first.')) {
      event.preventDefault();
      return;
    }
    clearEnquiry();
  }
  if (add) addItem(add.dataset.add);
  if (cake && !cart[cakeKey]) {
    cart[cakeKey] = 1;
    renderBasket();
  }
  if (cake || custom) {
    if (cake && notesField.getAttribute('aria-invalid')) clearEnquiryError();
    if (custom) notesField.placeholder = 'Describe the bake, servings, flavours and design you have in mind…';
    document.querySelector('#enquiry-title').focus({preventScroll:true});
  }
  const button = event.target.closest('[data-quantity]');
  if (button) {
    const key = button.dataset.quantity;
    updateQuantity(key, Number(button.dataset.delta));
    const candidates = [...basketItemsElement.querySelectorAll('button:not(:disabled)')];
    const target = candidates.find(b => b.dataset.quantity === key && b.dataset.delta === button.dataset.delta)
      || candidates.find(b => b.dataset.quantity === key) || candidates[0] || document.querySelector('#enquiry-title');
    target.focus({ preventScroll:true });
  }
});

const orderConfig = window.CAKES_ORDER_CONFIG || {};
const onlineEnabled = Boolean(orderConfig.onlineSubmissionsEnabled === true && orderConfig.supabaseUrl && orderConfig.supabaseAnonKey);
const emailField = document.querySelector('#customer-email');
const mobileField = document.querySelector('#customer-mobile');
function normalizedUkMobile(value) {
  const compact = value.replace(/[\s().-]/g, '');
  return compact.startsWith('07') ? '+44' + compact.slice(1) : compact;
}
const fulfilmentField = document.querySelector('#fulfilment-method');
const deliveryAddressField = document.querySelector('#delivery-address-field');
function toggleDeliveryAddress() {
  deliveryAddressField.hidden = fulfilmentField.value !== 'delivery';
  document.querySelector('#delivery-address').required = !deliveryAddressField.hidden;
}
fulfilmentField.addEventListener('change', toggleDeliveryAddress);
toggleDeliveryAddress();
if (onlineEnabled) {
  document.querySelector('#online-enquiry-panel').hidden = false;
  document.querySelector('#enquiry-fallback').hidden = true;
}
document.querySelector('#submit-online-enquiry').addEventListener('click', async () => {
  if (!onlineEnabled || received || submitting || !validateEnquiry()) return;
  const name = document.querySelector('#customer-name').value.trim();
  const email = emailField.value.trim();
  const mobile = normalizedUkMobile(mobileField.value.trim());
  const preferredDate = dateField.value;
  const fulfilment = fulfilmentField.value;
  const deliveryAddress = document.querySelector('#delivery-address').value.trim();
  const button = document.querySelector('#submit-online-enquiry');
  const status = document.querySelector('#online-enquiry-result');
  if (button.disabled) return;
  const details = { name, email, mobile, preferredDate, fulfilment,
    deliveryAddress: fulfilment === 'delivery' ? deliveryAddress : null,
    notes: notesField.value.trim(), website: document.querySelector('#enquiry-website').value,
    items: Object.entries(cart).filter(([key]) => ITEM_LOOKUP.has(key)).map(([key, quantity]) => ({ key, quantity }))
  };
  const fingerprint = JSON.stringify(details);
  // Keep this only in memory. An unchanged retry after a timeout must use the same id.
  if (pendingRequest?.fingerprint !== fingerprint) {
    pendingRequest = { fingerprint, requestId: crypto.randomUUID() };
  }
  submitting = true;
  form.setAttribute('aria-busy','true');
  button.disabled = true;
  const controls = [...document.querySelectorAll('#enquiry-form input, #enquiry-form textarea, #enquiry-form select, #clear-enquiry, [data-add], [data-quantity]')].filter(el => !el.disabled);
  controls.forEach(control => control.disabled = true);
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 25000);
  status.className = 'enquiry-result enquiry-result--pending';
  status.textContent = 'Submitting your enquiry securely…';
  try {
    const response = await fetch(orderConfig.supabaseUrl + '/functions/v1/submit-enquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: orderConfig.supabaseAnonKey },
      signal: controller.signal,
      body: JSON.stringify({ ...details, requestId: pendingRequest.requestId })
    });
    const result = await response.json();
    if (!response.ok && [400, 413, 429].includes(response.status)) {
      button.disabled = false;
      status.className = 'enquiry-result enquiry-result--error';
      status.textContent = result.error || 'Please check your enquiry details.';
      return;
    }
    if (!response.ok || typeof result.reference !== 'string' || !result.reference.startsWith('CBS-')) {
      throw new Error('Receipt unavailable');
    }
    pendingRequest = null;
    received = true;
    enquirySection.classList.add('received');
    document.querySelector('#clear-enquiry').textContent = 'Start a new enquiry';
    enquiryShortcut.hidden = true;
    cart = {};
    form.reset();
    toggleDeliveryAddress();
    renderBasket();
    const emailConfirmed = result.acknowledgmentEmailSent === true;
    const heading = document.createElement('strong');
    heading.className = 'enquiry-result__heading';
    heading.textContent = '✓ Your enquiry has been received';
    const description = document.createElement('span');
    description.textContent = 'Thank you, ' + name + '. We have received your request and will review availability, pricing and the next steps.';
    const referenceLabel = document.createElement('span');
    referenceLabel.className = 'enquiry-result__reference-label';
    referenceLabel.textContent = 'Your enquiry reference';
    const reference = document.createElement('strong');
    reference.className = 'enquiry-result__reference';
    reference.textContent = result.reference;
    const emailMessage = document.createElement('span');
    emailMessage.textContent = emailConfirmed
      ? 'An acknowledgment email has been sent to ' + email + '. Check your junk folder if you cannot find it.'
      : 'Your enquiry was saved, but we could not confirm delivery of the acknowledgment email. Please keep your reference; we will contact you using the details provided.';
    const disclaimer = document.createElement('span');
    disclaimer.className = 'enquiry-result__notice';
    disclaimer.textContent = 'This is an enquiry, not a confirmed order. We will confirm the details with you before approving it.';
    status.className = 'enquiry-result enquiry-result--success';
    status.replaceChildren(heading,description,referenceLabel,reference,emailMessage,disclaimer);
    status.focus({preventScroll:true});
    status.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});

  } catch (error) {
    status.className = 'enquiry-result enquiry-result--error';
    const link = document.createElement('a');
    link.href = 'mailto:' + ENQUIRY_EMAIL;
    link.textContent = ENQUIRY_EMAIL;
    status.replaceChildren('We couldn’t confirm receipt. Check your email, then retry here without changing your details or refreshing the page. If you need help, contact ', link, '.');
    button.disabled = false;
  } finally {
    clearTimeout(deadline);
    submitting = false;
    form.removeAttribute('aria-busy');
    controls.forEach(control => control.disabled = false);
    syncMenu();
  }
});
