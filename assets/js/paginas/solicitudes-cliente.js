/* =========================================================
   JeansSync · Garantías y devoluciones (cliente, en "Mi cuenta")
   login.js llama a StoreClaims.mount(host, pedidos) después de dibujar "Mis pedidos".
   - Botón "Solicitar garantía o devolución" → ventana con el formulario
   - Lista "Mis solicitudes" con su estado y la respuesta de la tienda
   Todo se guarda en api/solicitudes.php.
   ========================================================= */
(function () {
  const ESTADOS = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada', completada: 'Completada' };
  const TIPOS = { garantia: 'Garantía', devolucion: 'Devolución' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = (v) => new Date(String(v).replace(' ', 'T')).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

  async function mount(host, pedidos) {
    const box = document.createElement('div');
    box.className = 'claims';
    host.after(box);

    let info;
    try { info = await window.StoreApi('solicitudes.php'); } catch (error) {
      box.innerHTML = `<p class="auth-note">${esc(error.message)}</p>`;
      return;
    }
    const { solicitudes, motivos, dias } = info;

    // Unidades que todavía se pueden reclamar por prenda (las rechazadas se liberan)
    const usadas = {};
    solicitudes.filter((s) => s.estado !== 'rechazada').forEach((s) => { usadas[s.detalle_id] = (usadas[s.detalle_id] || 0) + s.cantidad; });
    const lineas = pedidos.filter((p) => p.estado !== 'cancelado').flatMap((p) => p.lineas.map((l) => ({
      ...l, pedido: p.id, creado: p.creado,
      edad: Math.floor((Date.now() - new Date(p.creado.replace(' ', 'T'))) / 86400000),
      libres: Number(l.cantidad) - (usadas[l.id] || 0),
    }))).filter((l) => l.libres > 0 && l.edad <= dias.garantia);

    box.innerHTML = `
      <h2 class="auth-subtitle">Garantías y devoluciones</h2>
      <p class="auth-note">Devoluciones hasta ${dias.devolucion} días y garantía hasta ${dias.garantia} días después de la compra.</p>
      ${lineas.length ? '<button class="button button-ghost button-wide" type="button" data-claim-open>Solicitar garantía o devolución</button>' : ''}
      ${solicitudes.length ? `<ul class="claim-list">${solicitudes.map((s) => `
        <li>
          <div class="claim-top"><strong>${esc(s.codigo)}</strong><span class="claim-state is-${s.estado}">${ESTADOS[s.estado]}</span></div>
          <span>${TIPOS[s.tipo]} · ${esc(s.nombre_producto)} · talla ${esc(s.talla)} · ${s.cantidad} und · pedido ${esc(s.pedido_id)}</span>
          <small>${esc(s.motivo)} · ${fecha(s.creado)}</small>
          ${s.respuesta ? `<p class="claim-reply"><b>Respuesta de la tienda:</b> ${esc(s.respuesta)}</p>` : ''}
        </li>`).join('')}</ul>` : ''}`;

    const openBtn = box.querySelector('[data-claim-open]');
    if (!openBtn) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'claim-modal';
    dialog.innerHTML = `
      <form method="dialog" class="claim-form">
        <h2>Solicitar garantía o devolución</h2>
        <label>Prenda
          <select name="detalle" required>${lineas.map((l) => `<option value="${l.id}">${esc(l.pedido)} · ${esc(l.nombre_producto)} · talla ${esc(l.talla)} (${l.libres} und)</option>`).join('')}</select>
        </label>
        <fieldset class="claim-type">
          <label><input type="radio" name="tipo" value="devolucion" checked> Devolución</label>
          <label><input type="radio" name="tipo" value="garantia"> Garantía (defecto)</label>
        </fieldset>
        <label>Motivo <select name="motivo" required></select></label>
        <label>Cantidad <input type="number" name="cantidad" min="1" value="1" required></label>
        <label>Descripción <textarea name="descripcion" rows="3" maxlength="500" placeholder="Cuéntanos qué pasó con la prenda"></textarea></label>
        <p class="claim-error" role="alert" hidden></p>
        <div class="claim-actions">
          <button class="button button-ghost" type="button" data-claim-cancel>Cancelar</button>
          <button class="button button-dark" type="submit">Enviar solicitud</button>
        </div>
      </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const err = dialog.querySelector('.claim-error');

    function sync() {
      const tipo = form.tipo.value;
      const linea = lineas.find((l) => String(l.id) === form.detalle.value);
      form.motivo.innerHTML = motivos[tipo].map((m) => `<option>${esc(m)}</option>`).join('');
      form.cantidad.max = linea.libres;
      if (Number(form.cantidad.value) > linea.libres) form.cantidad.value = linea.libres;
      form.descripcion.required = tipo === 'garantia';
      const vencida = tipo === 'devolucion' && linea.edad > dias.devolucion;
      err.hidden = !vencida;
      err.textContent = vencida ? `El plazo de devolución (${dias.devolucion} días) ya pasó para esta prenda; aún puedes pedir garantía.` : '';
    }
    form.addEventListener('change', (e) => { if (e.target.name !== 'motivo') sync(); });
    openBtn.addEventListener('click', () => { form.reset(); sync(); dialog.showModal(); });
    dialog.querySelector('[data-claim-cancel]').addEventListener('click', () => dialog.close());

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const boton = form.querySelector('[type=submit]');
      boton.disabled = true;
      try {
        const r = await window.StoreApi('solicitudes.php', { method: 'POST', body: {
          accion: 'crear', detalle_id: Number(form.detalle.value), tipo: form.tipo.value,
          motivo: form.motivo.value, cantidad: Number(form.cantidad.value), descripcion: form.descripcion.value,
        } });
        dialog.close();
        dialog.remove();
        window.StoreCart?.toast?.(`Solicitud ${r.codigo} enviada. Te responderemos pronto.`, { type: 'success' });
        box.remove();
        mount(host, pedidos);
      } catch (error) {
        err.hidden = false;
        err.textContent = error.message;
      } finally {
        boton.disabled = false;
      }
    });
  }

  window.StoreClaims = { mount };
})();
