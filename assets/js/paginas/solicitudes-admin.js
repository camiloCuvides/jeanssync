/* =========================================================
   JeansSync · Garantías y devoluciones (panel del administrador)
   Dibuja la sección "Garantías y devoluciones" de admin.html con api/solicitudes.php:
   - Filtros por estado con contador
   - Cada solicitud: cliente, prenda, motivo, descripción
   - Acciones: Aprobar, Rechazar (con motivo), Completar (devolución → reintegra stock)
   ========================================================= */
document.addEventListener('DOMContentLoaded', async () => {
  await window.StoreReady;
  if (window.StoreAuth?.getSession()?.role !== 'admin') return;

  const host = document.querySelector('[data-admin-claims]');
  const filtersBox = document.querySelector('[data-claim-filters]');
  if (!host) return;
  const { money, toast } = window.StoreCart;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = (v) => new Date(String(v).replace(' ', 'T')).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  const ESTADOS = { pendiente: 'Pendientes', aprobada: 'Aprobadas', completada: 'Completadas', rechazada: 'Rechazadas' };
  const TIPOS = { garantia: 'Garantía', devolucion: 'Devolución' };
  let items = [];
  let filtro = 'pendiente';

  async function load() {
    try {
      items = (await window.StoreApi('solicitudes.php')).solicitudes;
      render();
    } catch (error) {
      host.innerHTML = `<p class="admin-empty">${esc(error.message)}</p>`;
    }
  }

  function acciones(s) {
    if (s.estado === 'pendiente') {
      return `<button class="button button-dark" data-act="aprobada">Aprobar</button><button class="button button-ghost" data-act="rechazada">Rechazar</button>`;
    }
    if (s.estado === 'aprobada') {
      const txt = s.tipo === 'devolucion' ? 'Completar (prenda recibida, reintegrar stock)' : 'Completar (prenda reparada o cambiada)';
      return `<button class="button button-dark" data-act="completada">${txt}</button><button class="button button-ghost" data-act="rechazada">Rechazar</button>`;
    }
    return '';
  }

  function render() {
    const cuenta = (e) => items.filter((s) => e === 'todas' || s.estado === e).length;
    filtersBox.innerHTML = ['pendiente', 'aprobada', 'completada', 'rechazada', 'todas'].map((e) =>
      `<button type="button" class="claim-filter${filtro === e ? ' is-active' : ''}" data-filter="${e}">${ESTADOS[e] || 'Todas'} <b>${cuenta(e)}</b></button>`).join('');
    const lista = items.filter((s) => filtro === 'todas' || s.estado === filtro);
    host.innerHTML = lista.length ? `<ul class="claim-admin-list">${lista.map((s) => `
      <li data-id="${s.id}">
        <div class="claim-top"><strong>${esc(s.codigo)} · ${TIPOS[s.tipo]}</strong><span class="claim-state is-${s.estado}">${esc(s.estado)}</span></div>
        <div class="claim-grid">
          <span><b>Cliente:</b> ${esc(s.cliente)} · ${esc(s.correo)} · ${esc(s.telefono)} · ${esc(s.ciudad)}</span>
          <span><b>Prenda:</b> ${esc(s.nombre_producto)} · talla ${esc(s.talla)} · ${s.cantidad} und × ${money(s.precio_unitario)} = ${money(s.cantidad * s.precio_unitario)}</span>
          <span><b>Pedido:</b> ${esc(s.pedido_id)} · solicitada el ${fecha(s.creado)}</span>
          <span><b>Motivo:</b> ${esc(s.motivo)}${s.descripcion ? ` — “${esc(s.descripcion)}”` : ''}</span>
          ${s.respuesta ? `<span><b>Respuesta:</b> ${esc(s.respuesta)}</span>` : ''}
        </div>
        ${acciones(s) ? `<textarea class="claim-reply-input" rows="2" maxlength="300" placeholder="Mensaje para el cliente (obligatorio si rechazas)">${esc(s.respuesta)}</textarea><div class="claim-actions">${acciones(s)}</div>` : ''}
      </li>`).join('')}</ul>` : '<p class="admin-empty">No hay solicitudes en este estado.</p>';
  }

  filtersBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (b) { filtro = b.dataset.filter; render(); }
  });

  host.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const li = b.closest('li');
    const estado = b.dataset.act;
    const respuesta = li.querySelector('.claim-reply-input')?.value || '';
    if (estado === 'rechazada' && !respuesta.trim()) { toast('Escribe el motivo del rechazo para el cliente.', { type: 'error' }); return; }
    li.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try {
      const r = await window.StoreApi('solicitudes.php', { method: 'POST', body: { accion: 'gestionar', id: Number(li.dataset.id), estado, respuesta } });
      toast(r.stockDevuelto ? 'Devolución completada. Las prendas volvieron al inventario.' : 'Solicitud actualizada.', { type: 'success' });
      await load();
    } catch (error) {
      toast(error.message, { type: 'error' });
      li.querySelectorAll('button').forEach((x) => { x.disabled = false; });
    }
  });

  load();
});
