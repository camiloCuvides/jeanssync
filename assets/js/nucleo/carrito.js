/* ==================================================================
   ARCHIVO: assets/js/nucleo/carrito.js
   Se carga en TODAS las páginas. Contiene:
     1. Utilidades ........ formato de pesos (money), escapeHtml, aviso emergente (toast)
     2. Envío gratis ...... cálculo y barra de progreso hacia $250.000
     3. Agregar al carrito  addToCart (valida talla y unidades disponibles)
     4. Tarjeta y detalle . productCard (foto, nombre, descripción, precio, "Ver detalles")
                           y ventana centrada openProduct / refreshModal: materiales,
                           elaboración, talla, cantidad, Agregar y Finalizar compra
     5. Página del carrito  renderCart (lista, avisos de agotado, resumen)
     6. Resumen del pago .. renderCheckoutSummary (lo usa checkout.html)
     7. Arranque .......... menú del celular, anuncios que rotan, menú fijo,
                           listado de cada colección y actualizaciones
   Lo que otras páginas pueden usar queda en window.StoreCart (al final).
   ================================================================== */
(function () {
  'use strict';

  // ========== 1. UTILIDADES ==========
  // Formato de pesos colombianos: money(149900) → "$ 149.900"
  const currency = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  const money = (value) => currency.format(value);
  // Evita que un texto con < > " rompa el HTML (se usa con nombres, correos, etc.)
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const inventory = window.StoreInventory;
  // Envío gratis desde este valor (mismo valor que ENVIO_GRATIS_DESDE en api/config.php)
  const FREE_SHIPPING_FROM = 250000;
  // Ruta a la raíz del sitio: '' en index.html y '../' en las páginas dentro de /paginas.
  const ROOT = document.body.dataset.root || '';
  const page = (file) => `${ROOT}paginas/${file}`;

  let toastTimer;
  // Muestra un aviso abajo de la pantalla por 3,2 s. type: 'info' | 'success' | 'error'; action: enlace opcional {href, label}
  function toast(message, { type = 'info', action } = {}) {
    let node = document.querySelector('[data-toast]');
    if (!node) {
      node = document.createElement('div');
      node.className = 'toast';
      node.dataset.toast = '';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      document.body.appendChild(node);
    }
    node.className = `toast toast-${type}`;
    node.innerHTML = `<span>${escapeHtml(message)}</span>${action ? `<a href="${action.href}">${escapeHtml(action.label)}</a>` : ''}`;
    requestAnimationFrame(() => node.classList.add('toast-visible'));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => node.classList.remove('toast-visible'), 3200);
  }

  // ========== 2. ENVÍO GRATIS ==========
  // Calcula si el pedido ya tiene envío gratis y cuánto falta (para la barra de progreso)
  function shippingInfo(subtotal) {
    const free = subtotal >= FREE_SHIPPING_FROM;
    return { free, missing: Math.max(0, FREE_SHIPPING_FROM - subtotal), progress: Math.min(100, Math.round((subtotal / FREE_SHIPPING_FROM) * 100)) };
  }

  // HTML de la fila "Envío" + barra de progreso + texto "Te faltan $X para envío gratis"
  function shippingRows(subtotal) {
    const info = shippingInfo(subtotal);
    const row = `<div class="summary-row"><span>Envío</span><span>${info.free ? '<strong class="shipping-free">Gratis</strong>' : 'Se calcula al entregar'}</span></div>`;
    const meter = info.free
      ? '<p class="shipping-meter-text">¡Tu pedido tiene envío gratis!</p>'
      : `<p class="shipping-meter-text">Te faltan <strong>${money(info.missing)}</strong> para envío gratis.</p>`;
    return `${row}<div class="shipping-meter" aria-hidden="true"><span style="width:${info.progress}%"></span></div>${meter}`;
  }

  // Total de prendas en el carrito (suma de cantidades)
  function lineCount() {
    return inventory.getCart().reduce((sum, line) => sum + line.quantity, 0);
  }

  // Actualiza todos los contadores del carrito (menú y título de carrito.html)
  function updateCounts() {
    document.querySelectorAll('[data-cart-count]').forEach((node) => { node.textContent = lineCount(); });
  }

  // ========== 3. AGREGAR AL CARRITO ==========
  // Agrega una prenda validando talla y unidades. Devuelve { ok, message }
  function addToCart(productId, size, quantity = 1) {
    const product = window.StoreProducts.find(productId);
    if (!product || !size) return { ok: false, message: 'Selecciona una talla antes de agregar.' };
    const cart = inventory.getCart();
    const existing = cart.find((line) => line.id === productId && line.size === size);
    const requested = (existing?.quantity || 0) + quantity;
    const stock = inventory.getStock(productId, size);
    if (stock === 0) return { ok: false, message: `Lo sentimos, "${product.name}" en talla ${size} está agotado. Prueba con otra talla.` };
    if (requested > stock) {
      return {
        ok: false,
        message: existing
          ? `Ya tienes ${existing.quantity} en tu carrito y solo hay ${unitsText(stock)} en talla ${size}.`
          : `Solo hay ${unitsText(stock)} disponible${stock === 1 ? '' : 's'} en talla ${size}.`
      };
    }
    if (existing) existing.quantity = requested;
    else cart.push({ id: productId, size, quantity });
    inventory.setCart(cart);
    return { ok: true, message: `${product.name} se agregó al carrito.` };
  }

  // ========== 4. TARJETA DE PRODUCTO Y VENTANA DE DETALLE ==========
  // Tarjeta (inicio, caballero, dama y niños): foto, nombre, descripción corta, precio y botón "Ver detalles".
  // El botón (o la foto) abre la VENTANA DE DETALLE, un <dialog> centrado en la pantalla con:
  // foto, materiales, elaboración, talla, cantidad, "Agregar al carrito" y luego "Finalizar compra".

  // Desde cuántas unidades se considera "pocas" (mismo valor que STOCK_BAJO en api/config.php).
  const LOW_STOCK = 3;
  const unitsText = (n) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`;

  // Cuántas unidades de esa talla ya están en el carrito
  function inCart(id, size) {
    return inventory.getCart().find((line) => line.id === id && line.size === size)?.quantity || 0;
  }

  // Unidades que todavía se pueden agregar de una talla (stock menos lo que ya está en el carrito).
  function available(id, size) {
    return Math.max(0, inventory.getStock(id, size) - inCart(id, size));
  }

  // Íconos de los botones (dibujos SVG)
  const EYE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const CART_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.76L20 8H6.2"/><circle cx="9.5" cy="19" r="1.5" fill="currentColor"/><circle cx="17" cy="19" r="1.5" fill="currentColor"/></svg>';

  // Arma el HTML de una tarjeta: foto con su referencia, nombre, descripción corta, precio y botón "Ver detalles"
  function productCard(product, index) {
    const name = escapeHtml(product.name);
    const total = inventory.totalStock(product.id);
    const fewLeft = product.sizes.some((size) => { const units = inventory.getStock(product.id, size); return units > 0 && units <= LOW_STOCK; });
    const badge = total > 0 && fewLeft ? '<span class="stock-badge stock-low">¡Últimas unidades!</span>' : '';
    const soldOutOverlay = total === 0 ? '<span class="soldout-overlay"><strong>Agotado</strong><small>Muy pronto vuelve</small></span>' : '';
    return `<article class="product-card reveal${total === 0 ? ' is-soldout' : ''}" style="--delay:${(index % 4) * 70}ms" data-product-id="${product.id}">
      <div class="product-photo" data-open-product>
        <img src="${escapeHtml(product.image)}" alt="${name}, jean de ${escapeHtml(product.categoryLabel.toLowerCase())}" loading="lazy">
        <span class="product-ref">${escapeHtml(product.reference)}</span>${badge}${soldOutOverlay}
      </div>
      <div class="product-info">
        <h3 class="product-name">${name}</h3>
        <p class="product-desc">${escapeHtml(product.description || '')}</p>
        <strong class="product-price">${money(product.finalPrice)}</strong>
        <button type="button" class="product-button" data-open-product aria-label="Ver detalles de ${name}">${EYE_ICON}<span>Ver detalles</span></button>
      </div>
    </article>`;
  }

  // Clic en una tarjeta: el botón "Ver detalles" o la foto abren la ventana de ese producto
  function handleCardClick(event) {
    const trigger = event.target.closest('[data-open-product]');
    if (trigger) openProduct(trigger.closest('[data-product-id]').dataset.productId);
  }

  // ---------- Ventana de detalle ----------
  let modal; // el <dialog> se crea una sola vez, la primera vez que se abre un producto

  // Crea el <dialog> y le conecta los clics (cerrar, talla, cantidad, agregar, finalizar compra)
  function getModal() {
    if (modal) return modal;
    modal = document.createElement('dialog');
    modal.className = 'product-modal';
    modal.setAttribute('aria-labelledby', 'product-modal-title');
    document.body.appendChild(modal);
    modal.addEventListener('click', handleModalClick);
    // Al cerrarse (×, "Seguir comprando", Escape o clic fuera) la página vuelve a poder desplazarse
    modal.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      modal.dataset.productId = '';
    });
    return modal;
  }

  // Composición "98% Algodón · 2% Elastano" como filas con barra de porcentaje
  function compositionRows(composition) {
    return composition.map(([pct, fiber]) => `<li><span>${escapeHtml(fiber)}</span><strong>${escapeHtml(pct)}</strong><i style="width:${parseInt(pct, 10)}%"></i></li>`).join('');
  }

  // HTML completo de la ventana de detalle de un producto
  function modalContent(product) {
    const name = escapeHtml(product.name);
    const spec = window.StoreProducts.specs(product);
    const sizes = product.sizes.map((size) => `<button type="button" class="size-chip" data-size="${escapeHtml(size)}" aria-pressed="false">${escapeHtml(size)}</button>`).join('');
    const list = (items) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
    const facts = (rows) => rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
    const steps = spec.elaboracion.map(([title, text]) => `<li><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></li>`).join('');
    return `<button type="button" class="modal-close" data-modal-close aria-label="Cerrar">×</button>
      <div class="pm-layout">
        <div class="pm-photo">
          <img src="${escapeHtml(product.image)}" alt="${name}, jean de ${escapeHtml(product.categoryLabel.toLowerCase())}">
          <span class="product-ref">${escapeHtml(product.reference)}</span>
        </div>
        <div class="pm-info">
          <span class="eyebrow">${escapeHtml(product.categoryLabel.toUpperCase())} · ${escapeHtml(product.reference)}</span>
          <h2 id="product-modal-title">${name}</h2>
          <strong class="pm-price">${money(product.finalPrice)}</strong>
          <p class="pm-description">${escapeHtml(product.description || '')}</p>

          <!-- Paso 1: talla -->
          <div class="size-picker" role="group" aria-labelledby="pm-size-label">
            <span class="picker-label" id="pm-size-label">1. Elige tu talla</span>
            <div class="size-chips">${sizes}</div>
          </div>
          <span class="stock-note" data-stock-note aria-live="polite">Elige tu talla</span>

          <!-- Paso 2: cantidad (con el total que se va a pagar) -->
          <span class="picker-label">2. ¿Cuántas prendas?</span>
          <div class="pm-qty">
            <div class="qty-stepper" role="group" aria-label="Cantidad">
              <button type="button" data-qty="-1" aria-label="Quitar una unidad">−</button>
              <output data-qty-value aria-live="polite">1</output>
              <button type="button" data-qty="1" aria-label="Agregar una unidad">+</button>
            </div>
            <span class="pm-subtotal">Total <strong data-subtotal>${money(product.finalPrice)}</strong></span>
          </div>

          <!-- Paso 3: agregar al carrito; después aparece el cuadro para finalizar la compra -->
          <button class="add-button" data-add type="button">${CART_ICON}<span data-add-text>Agregar al carrito</span></button>
          <div class="pm-added" data-added hidden>
            <p id="pm-added-text" data-added-text></p>
            <div class="pm-added-actions">
              <button type="button" class="button button-lime" data-checkout aria-describedby="pm-added-text">Finalizar compra <span>↗</span></button>
              <button type="button" class="pm-keep" data-modal-close>Seguir comprando</button>
            </div>
          </div>

          <!-- Ficha técnica: cada bloque se abre y se cierra (materiales y elaboración empiezan abiertos) -->
          <div class="pm-specs">
            <details open>
              <summary>Materiales</summary>
              <ul class="pm-composition">${compositionRows(spec.composicion)}</ul>
              <dl class="pm-facts">${facts([['Peso de la tela', spec.peso], ['Tejido', spec.tejido], ['Elasticidad', spec.elasticidad], ['Acabado', spec.lavado]])}</dl>
            </details>
            <details open>
              <summary>Elaboración</summary>
              <ol class="pm-steps">${steps}</ol>
              <h3 class="pm-subtitle">Detalles de confección</h3>
              <ul class="pm-list">${list(spec.detalles)}</ul>
            </details>
            <details>
              <summary>Corte y medidas</summary>
              <dl class="pm-facts">${facts([['Corte', spec.corte], ['Tiro', spec.tiro], ['Bota', spec.bota], ['Tallas', product.sizes.join(' · ')]])}</dl>
            </details>
            <details>
              <summary>Cuidados</summary>
              <ul class="pm-list">${list(spec.cuidados)}</ul>
            </details>
          </div>
        </div>
      </div>`;
  }

  // Abre la ventana de detalle del producto con ese id
  function openProduct(id) {
    const product = window.StoreProducts.find(id);
    if (!product) return;
    const dialog = getModal();
    dialog.dataset.productId = id;
    dialog.dataset.size = '';
    dialog.classList.remove('needs-size');
    dialog.innerHTML = modalContent(product);
    refreshModal();
    document.body.classList.add('modal-open');
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.size-chip:not(.is-soldout)')?.focus({ preventScroll: true }); // sin mover la ventana
  }

  // Lee el estado de la ventana: producto, talla elegida y cantidad
  function modalState() {
    return { id: modal.dataset.productId, size: modal.dataset.size || '', qty: Number(modal.querySelector('[data-qty-value]').textContent) || 1 };
  }

  // Muestra un mensaje debajo de las tallas. kind: '' | 'stock-ok' | 'stock-low' | 'stock-out'
  // (dentro de la ventana no se usa el aviso "toast" porque quedaría tapado por el fondo oscuro)
  function showNote(text, kind = '') {
    const note = modal.querySelector('[data-stock-note]');
    note.textContent = text;
    note.className = `stock-note ${kind}`.trim();
  }

  // Cambia la cantidad sin pasar de las unidades disponibles de la talla elegida y actualiza el total
  function setQty(qty) {
    const { id, size } = modalState();
    const max = size ? available(id, size) : 10;
    const value = Math.min(Math.max(1, qty), Math.max(1, max));
    modal.querySelector('[data-qty-value]').textContent = value;
    modal.querySelector('[data-qty="-1"]').disabled = value <= 1;
    modal.querySelector('[data-qty="1"]').disabled = value >= max;
    modal.querySelector('[data-subtotal]').textContent = money(window.StoreProducts.find(id).finalPrice * value);
  }

  // Actualiza la ventana según el stock: tallas tachadas, "Agotado", "¡Solo quedan N!" y el botón Agregar
  function refreshModal() {
    if (!modal?.dataset.productId) return;
    const { id, size, qty } = modalState();
    const addButton = modal.querySelector('[data-add]');
    modal.querySelectorAll('.size-chip').forEach((chip) => {
      const soldOut = inventory.getStock(id, chip.dataset.size) === 0;
      chip.classList.toggle('is-soldout', soldOut);
      if (soldOut) { chip.setAttribute('aria-disabled', 'true'); chip.title = 'Talla agotada'; } else { chip.removeAttribute('aria-disabled'); chip.removeAttribute('title'); }
    });

    // Producto agotado en todas las tallas
    if (inventory.totalStock(id) === 0) {
      showNote('Este jean se agotó en todas las tallas. Muy pronto volverá a estar disponible.', 'stock-out');
      addButton.disabled = true;
      setQty(1);
      return;
    }
    let left = 1;
    if (!size) {
      showNote('Elige tu talla');
    } else {
      left = available(id, size);
      if (inventory.getStock(id, size) === 0) showNote(`La talla ${size} está agotada. Elige otra talla.`, 'stock-out');
      else if (left === 0) showNote('Ya tienes en tu carrito todas las unidades disponibles de esta talla.', 'stock-low');
      else if (left <= LOW_STOCK) showNote(left === 1 ? `¡Última unidad en talla ${size}!` : `¡Solo quedan ${left} en talla ${size}!`, 'stock-low');
      else showNote(`${unitsText(left)} disponibles en talla ${size}`, 'stock-ok');
    }
    addButton.disabled = left === 0;
    setQty(qty);
  }

  // Elegir una talla (si está agotada, la sacude y lo explica)
  function chooseSize(chip) {
    if (chip.classList.contains('is-soldout')) {
      chip.classList.remove('shake'); void chip.offsetWidth; chip.classList.add('shake');
      showNote(`La talla ${chip.dataset.size} está agotada. Prueba con otra talla o vuelve pronto.`, 'stock-out');
      return;
    }
    modal.dataset.size = chip.dataset.size;
    modal.querySelectorAll('.size-chip').forEach((other) => other.setAttribute('aria-pressed', String(other === chip)));
    modal.classList.remove('needs-size');
    refreshModal();
  }

  // Si no eligieron talla: sacude los botones de talla y muestra "Primero elige una talla"
  function askForSize() {
    modal.classList.remove('needs-size');
    void modal.offsetWidth; // reinicia la animación
    modal.classList.add('needs-size');
    showNote('Primero elige una talla', 'stock-low');
    modal.querySelector('.size-chip:not(.is-soldout)')?.focus();
  }

  // Animación de "salto" del contador del carrito en el menú
  function bumpCartCount() {
    document.querySelectorAll('.cart-link').forEach((link) => {
      link.classList.remove('cart-bump');
      void link.offsetWidth; // reinicia la animación
      link.classList.add('cart-bump');
    });
  }

  // "Agregar al carrito": guarda la prenda y muestra el cuadro "Finalizar compra / Seguir comprando"
  function addFromModal() {
    const { id, size, qty } = modalState();
    if (!size) { askForSize(); return; }
    const result = addToCart(id, size, qty);
    if (!result.ok) { showNote(result.message, 'stock-out'); return; }
    bumpCartCount();
    // El botón se pone verde con "¡Agregado!" por un momento
    const button = modal.querySelector('[data-add]');
    const label = button.querySelector('[data-add-text]');
    button.classList.add('is-added');
    label.textContent = '¡Agregado!';
    window.setTimeout(() => { button.classList.remove('is-added'); label.textContent = 'Agregar al carrito'; }, 1400);
    // Cuadro de confirmación con lo que hay en el carrito
    const { subtotal } = totals(inventory.getCart());
    const count = lineCount();
    const box = modal.querySelector('[data-added]');
    box.querySelector('[data-added-text]').innerHTML = `<strong>¡Listo!</strong> Agregaste ${qty} × ${escapeHtml(window.StoreProducts.find(id).name)} (talla ${escapeHtml(size)}).<small>En tu carrito: ${count} ${count === 1 ? 'prenda' : 'prendas'} · ${money(subtotal)}</small>`;
    box.hidden = false;
    setQty(1);
    box.querySelector('[data-checkout]').focus(); // lleva la vista al cuadro y deja listo "Finalizar compra"
  }

  // "Finalizar compra": cliente → pago (checkout); sin sesión → ingresar y luego volver al pago
  function goToPayment() {
    const session = window.StoreAuth?.getSession();
    if (session?.role === 'admin') {
      modal.querySelector('[data-added-text]').textContent = 'Estás como administrador. Para comprar, cierra sesión e ingresa con una cuenta de cliente.';
      return;
    }
    window.location.href = session?.role === 'client' ? page('checkout.html') : `${page('login.html')}?volver=checkout`;
  }

  // Clics dentro de la ventana
  function handleModalClick(event) {
    // Clic en el fondo oscuro (fuera de la ventana), en la × o en "Seguir comprando": cerrar
    if (event.target === modal || event.target.closest('[data-modal-close]')) { modal.close(); return; }
    const chip = event.target.closest('.size-chip');
    const qtyButton = event.target.closest('[data-qty]');
    if (chip) chooseSize(chip);
    else if (qtyButton) {
      if (!modal.dataset.size) askForSize();
      else setQty(modalState().qty + Number(qtyButton.dataset.qty));
    } else if (event.target.closest('[data-add]')) addFromModal();
    else if (event.target.closest('[data-checkout]')) goToPayment();
  }

  // Aparición suave de las tarjetas al hacer scroll.
  const revealObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); revealObserver.unobserve(entry.target); }
    }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    : null;

  // Activa la animación de aparición en los elementos con la clase .reveal
  function observeReveal(root = document) {
    root.querySelectorAll('.reveal:not(.is-visible)').forEach((node) => {
      if (revealObserver) revealObserver.observe(node); else node.classList.add('is-visible');
    });
  }

  // Dibuja una lista de productos dentro de un contenedor (colecciones e inicio)
  function renderCards(container, products) {
    if (!container) return;
    container.innerHTML = products.map(productCard).join('');
    if (!container.dataset.bound) {
      container.addEventListener('click', handleCardClick);
      container.dataset.bound = 'true';
    }
    observeReveal(container);
  }

  // Suma el subtotal del carrito con los precios actuales
  function totals(lines) {
    const subtotal = lines.reduce((sum, line) => {
      const product = window.StoreProducts.find(line.id);
      return sum + product.finalPrice * line.quantity;
    }, 0);
    return { subtotal, total: subtotal };
  }

  // ========== 5. PÁGINA DEL CARRITO ==========
  // Dibuja carrito.html: prendas, avisos de agotado/menos unidades y el resumen con el botón para pagar
  function renderCart() {
    const host = document.querySelector('[data-cart-items]');
    const summary = document.querySelector('[data-cart-summary]');
    if (!host || !summary) return;
    const cart = inventory.getCart();
    if (!cart.length) {
      host.innerHTML = '<div class="empty-cart"><span class="empty-mark">I</span><h2>Tu próximo jean te espera.</h2><p>El carrito está vacío por ahora.</p><div class="empty-actions"><a class="button button-dark" href="' + page('caballero.html') + '">Caballero <span>↗</span></a><a class="button button-dark" href="' + page('dama.html') + '">Dama <span>↗</span></a><a class="button button-dark" href="' + page('ninos.html') + '">Niños <span>↗</span></a></div></div>';
      summary.innerHTML = '';
      return;
    }
    let blocked = false;
    host.innerHTML = cart.map((line) => {
      const product = window.StoreProducts.find(line.id);
      const stock = inventory.getStock(line.id, line.size);
      let warning = '';
      if (stock === 0) {
        blocked = true;
        warning = `<div class="cart-warning is-out" role="alert"><strong>Agotado.</strong> Esta talla se acabó mientras comprabas. Retírala del carrito para continuar.</div>`;
      } else if (line.quantity > stock) {
        blocked = true;
        warning = `<div class="cart-warning" role="alert"><strong>Solo quedan ${unitsText(stock)}.</strong> Ajusta la cantidad para continuar. <button type="button" data-fit="${stock}">Dejar ${stock}</button></div>`;
      }
      return `<article class="cart-item${warning ? ' has-warning' : ''}" data-line="${product.id}|${escapeHtml(line.size)}"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}"><div class="cart-item-info"><span class="eyebrow">${product.reference}</span><h2>${escapeHtml(product.name)}</h2><p>${product.categoryLabel} · Talla ${escapeHtml(line.size)}</p><strong>${money(product.finalPrice)}</strong></div><div class="cart-item-controls"><div class="quantity-control"><button type="button" data-quantity="-1" aria-label="Disminuir cantidad">−</button><span>${line.quantity}</span><button type="button" data-quantity="1" aria-label="Aumentar cantidad">+</button></div><span class="line-total">${money(product.finalPrice * line.quantity)}</span><button class="remove-line" type="button" data-remove>Eliminar</button></div>${warning}</article>`;
    }).join('');
    const { subtotal, total } = totals(cart);
    summary.innerHTML = `<span class="eyebrow">RESUMEN</span><h2>Tu pedido</h2><div class="summary-row"><span>Subtotal</span><strong>${money(subtotal)}</strong></div>${shippingRows(subtotal)}<div class="summary-total"><span>Total</span><strong>${money(total)}</strong></div>${blocked ? '<p class="summary-alert is-error">Hay prendas agotadas o con menos unidades en tu carrito. Corrígelas para finalizar la compra.</p>' : checkoutButton()}<a class="continue-link" href="${ROOT}index.html#colecciones">← Seguir comprando</a><button class="clear-cart" type="button" data-clear-cart>Vaciar carrito</button><p class="summary-note">Pago de demostración. No se realizará ningún cobro.</p>`;
    host.querySelectorAll('[data-quantity]').forEach((button) => button.addEventListener('click', () => changeQuantity(button.closest('[data-line]').dataset.line, Number(button.dataset.quantity))));
    host.querySelectorAll('[data-remove]').forEach((button) => button.addEventListener('click', () => removeLine(button.closest('[data-line]').dataset.line)));
    host.querySelectorAll('[data-fit]').forEach((button) => button.addEventListener('click', () => {
      const { id, size } = parseLineKey(button.closest('[data-line]').dataset.line);
      inventory.setCart(inventory.getCart().map((line) => (line.id === id && line.size === size ? { ...line, quantity: Number(button.dataset.fit) } : line)));
    }));
    summary.querySelector('[data-clear-cart]').addEventListener('click', () => {
      if (window.confirm('¿Quieres vaciar tu carrito?')) inventory.setCart([]);
    });
  }

  // Para comprar hay que tener cuenta de cliente.
  // Botón del resumen: "Finalizar compra" (cliente), "Ingresa para comprar" (sin sesión) o aviso (administrador)
  function checkoutButton() {
    const session = window.StoreAuth?.getSession();
    if (session?.role === 'client') return `<a class="button button-lime button-wide" href="${page('checkout.html')}">Finalizar compra <span>↗</span></a>`;
    if (session?.role === 'admin') return '<p class="summary-alert">Estás como administrador. Para comprar, cierra sesión e ingresa con una cuenta de cliente.</p>';
    return `<a class="button button-lime button-wide" href="${page('login.html')}?volver=checkout">Ingresa para comprar <span>↗</span></a><p class="summary-alert">Para hacer tu compra necesitas una cuenta. <a href="${page('login.html')}?volver=checkout&modo=registro">Regístrate gratis</a>.</p>`;
  }

  // Convierte "caballero-01|32" en { id: 'caballero-01', size: '32' }
  function parseLineKey(key) {
    const separator = key.indexOf('|');
    return { id: key.slice(0, separator), size: key.slice(separator + 1) };
  }

  // Botones + / − del carrito (no deja pasar del stock)
  function changeQuantity(key, delta) {
    const { id, size } = parseLineKey(key);
    const cart = inventory.getCart();
    const line = cart.find((item) => item.id === id && item.size === size);
    if (!line) return;
    if (delta > 0 && line.quantity + 1 > inventory.getStock(id, size)) {
      const stock = inventory.getStock(id, size);
      toast(stock === 0 ? `Esta talla se agotó. Retírala del carrito para continuar.` : `No hay más unidades: solo quedan ${unitsText(stock)} en talla ${size}.`, { type: 'error' });
      return;
    }
    line.quantity += delta;
    inventory.setCart(cart);
  }

  // Botón "Eliminar" de una línea del carrito
  function removeLine(key) {
    const { id, size } = parseLineKey(key);
    inventory.setCart(inventory.getCart().filter((line) => !(line.id === id && line.size === size)));
  }

  // ========== 6. RESUMEN DEL PAGO ==========
  // Dibuja el resumen del pedido en checkout.html
  function renderCheckoutSummary() {
    const summary = document.querySelector('[data-checkout-summary]');
    if (!summary) return;
    const cart = inventory.getCart();
    const { subtotal, total } = totals(cart);
    summary.innerHTML = `<span class="eyebrow">TU SELECCIÓN</span><h2>Resumen del pedido</h2>${cart.map((line) => {
      const product = window.StoreProducts.find(line.id);
      return `<div class="checkout-line"><span>${escapeHtml(product.name)} · ${line.quantity} × talla ${escapeHtml(line.size)}</span><strong>${money(product.finalPrice * line.quantity)}</strong></div>`;
    }).join('')}${cart.length ? shippingRows(subtotal) : ''}<div class="summary-total"><span>Total</span><strong>${money(total)}</strong></div><p class="summary-note">${cart.length ? `${cart.reduce((sum, line) => sum + line.quantity, 0)} prendas · Valores en COP` : 'Tu carrito está vacío.'}</p>`;
    summary.dataset.subtotal = String(subtotal);
  }

  // Vuelve a pintar todo lo que depende del carrito (contadores, carrito, resumen y ventana de detalle)
  function updateAll() {
    updateCounts();
    renderCart();
    renderCheckoutSummary();
    refreshModal(); // si la ventana de detalle está abierta, actualiza las unidades disponibles
  }

  // ========== 7. ARRANQUE: se ejecuta en cada página cuando el HTML terminó de cargar ==========
  document.addEventListener('DOMContentLoaded', async () => {
    // Menú del celular: abrir/cerrar con el botón, con Escape o tocando fuera
    const menuButton = document.querySelector('.menu-toggle');
    const nav = document.querySelector('.main-nav');
    const setMenu = (open) => {
      menuButton?.setAttribute('aria-expanded', String(open));
      menuButton?.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
      nav?.classList.toggle('nav-open', open);
    };
    // Barra de anuncios: rota mensajes cortos de la tienda.
    const announcement = document.querySelector('[data-announcement-text]');
    if (announcement && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const messages = [
        'Envío gratis en compras desde $250.000',
        'Nueva colección 2026 para caballero, dama y niños',
        'Paga contra entrega al recibir tu pedido',
        'Crea tu cuenta y compra más rápido'
      ];
      let messageIndex = 0;
      window.setInterval(() => {
        announcement.classList.add('is-leaving');
        window.setTimeout(() => {
          messageIndex = (messageIndex + 1) % messages.length;
          announcement.textContent = messages[messageIndex];
          announcement.classList.remove('is-leaving');
        }, 350);
      }, 4500);
    }

    // Menú fijo: agrega sombra cuando la página se desplaza.
    const header = document.querySelector('.site-header');
    const onScroll = () => header?.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    menuButton?.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && nav?.classList.contains('nav-open')) { setMenu(false); menuButton.focus(); }
    });
    document.addEventListener('click', (event) => {
      if (nav?.classList.contains('nav-open') && !nav.contains(event.target) && !menuButton.contains(event.target)) setMenu(false);
    });
    observeReveal();

    // Espera los productos y la sesión desde la base de datos.
    await window.StoreReady;
    // Páginas de colección (caballero, dama, niños): listado con orden por precio
    if (document.body.dataset.page === 'catalog') {
      const category = document.body.dataset.category;
      const grid = document.querySelector('[data-product-grid]');
      const sort = document.querySelector('[data-sort]');
      const render = () => {
        const items = window.StoreProducts.byCategory(category);
        if (sort.value === 'price-asc') items.sort((a, b) => a.finalPrice - b.finalPrice);
        if (sort.value === 'price-desc') items.sort((a, b) => b.finalPrice - a.finalPrice);
        document.querySelector('[data-product-count]').textContent = String(items.length).padStart(2, '0');
        const side = document.querySelector('.collection-side');
        if (side) side.textContent = side.textContent.replace(/^\d+ MODELOS?/,`${items.length} ${items.length === 1 ? 'MODELO' : 'MODELOS'}`);
        renderCards(grid, items);
      };
      sort.addEventListener('change', render);
      render();
    }
    // Pinta todo y lo vuelve a pintar cuando cambia el carrito o la sesión
    updateAll();
    window.addEventListener('store:cart-updated', updateAll);
    window.addEventListener('store:session-changed', renderCart);
    window.addEventListener('storage', updateAll);
  });

  // Funciones disponibles para inicio.js, checkout.js, login.js y admin.js
  window.StoreCart = { ROOT, page, addToCart, totals, money, escapeHtml, toast, renderCards, openProduct, renderCheckoutSummary, updateCounts, observeReveal };
})();