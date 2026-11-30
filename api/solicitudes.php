<?php
// =========================================================
// JeansSync · Garantías y devoluciones
//   Cliente:
//     GET  solicitudes.php                        → sus solicitudes
//     POST solicitudes.php {accion:"crear", detalle_id, tipo, motivo, descripcion, cantidad}
//   Administrador:
//     GET  solicitudes.php                        → todas las solicitudes
//     POST solicitudes.php {accion:"gestionar", id, estado, respuesta}
//   Reglas:
//     - Devolución: hasta DIAS_DEVOLUCION días después de la compra.
//     - Garantía:   hasta DIAS_GARANTIA días después de la compra.
//     - No se puede pedir más unidades de las compradas (descontando solicitudes activas).
//     - Al COMPLETAR una devolución, las unidades vuelven al inventario (una sola vez).
// =========================================================
declare(strict_types=1);
require __DIR__ . '/config.php';

const DIAS_DEVOLUCION = 30;
const DIAS_GARANTIA = 90;
const MOTIVOS = [
    'devolucion' => ['Talla incorrecta', 'No era lo que esperaba', 'Producto equivocado', 'Otro'],
    'garantia'   => ['Costura defectuosa', 'Cremallera o botón dañado', 'Desgaste prematuro', 'Decoloración', 'Otro'],
];
const ESTADOS = ['pendiente', 'aprobada', 'rechazada', 'completada'];

$usuario = usuario_actual();
if (!$usuario) {
    fallar('Inicia sesión para continuar.', 401);
}
$esAdmin = $usuario['rol'] === 'admin';
$pdo = db();

// La tabla se crea sola si la base se instaló antes de este módulo
$pdo->exec("CREATE TABLE IF NOT EXISTS solicitudes (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codigo        VARCHAR(20)  NOT NULL UNIQUE,
  tipo          ENUM('garantia','devolucion') NOT NULL,
  pedido_id     VARCHAR(20)  NOT NULL,
  detalle_id    INT UNSIGNED NOT NULL,
  usuario_id    INT UNSIGNED NOT NULL,
  cantidad      INT UNSIGNED NOT NULL,
  motivo        VARCHAR(60)  NOT NULL,
  descripcion   VARCHAR(500) NOT NULL DEFAULT '',
  estado        ENUM('pendiente','aprobada','rechazada','completada') NOT NULL DEFAULT 'pendiente',
  respuesta     VARCHAR(300) NOT NULL DEFAULT '',
  stock_devuelto TINYINT(1)  NOT NULL DEFAULT 0,
  creado        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_usuario (usuario_id, creado),
  INDEX idx_estado (estado, creado),
  CONSTRAINT fk_solicitud_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  CONSTRAINT fk_solicitud_detalle FOREIGN KEY (detalle_id) REFERENCES pedido_detalle(id) ON DELETE CASCADE,
  CONSTRAINT fk_solicitud_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB");

$select = "SELECT s.id, s.codigo, s.tipo, s.pedido_id, s.detalle_id, s.cantidad, s.motivo, s.descripcion, s.estado,
    s.respuesta, s.creado, s.actualizado, d.nombre_producto, d.talla, d.precio_unitario,
    p.nombre AS cliente, p.correo, p.telefono, p.ciudad
    FROM solicitudes s JOIN pedido_detalle d ON d.id = s.detalle_id JOIN pedidos p ON p.id = s.pedido_id";

function normalizar(array $s): array
{
    foreach (['id', 'detalle_id', 'cantidad', 'precio_unitario'] as $k) {
        $s[$k] = (int) $s[$k];
    }
    return $s;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if ($esAdmin) {
        $filas = $pdo->query("$select ORDER BY FIELD(s.estado,'pendiente','aprobada','completada','rechazada'), s.creado DESC")->fetchAll();
    } else {
        $c = $pdo->prepare("$select WHERE s.usuario_id = ? ORDER BY s.creado DESC");
        $c->execute([$usuario['id']]);
        $filas = $c->fetchAll();
    }
    responder(['ok' => true, 'solicitudes' => array_map('normalizar', $filas), 'motivos' => MOTIVOS,
        'dias' => ['devolucion' => DIAS_DEVOLUCION, 'garantia' => DIAS_GARANTIA]]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    fallar('Método no permitido.', 405);
}
$datos = leer_json();

// ---------- Cliente: crear solicitud ----------
if (($datos['accion'] ?? '') === 'crear') {
    if ($esAdmin) fallar('Solo los clientes pueden crear solicitudes.', 403);
    $tipo = $datos['tipo'] ?? '';
    if (!isset(MOTIVOS[$tipo])) fallar('Elige garantía o devolución.');
    $motivo = texto($datos['motivo'] ?? '', 60);
    if (!in_array($motivo, MOTIVOS[$tipo], true)) fallar('Elige un motivo de la lista.');
    $descripcion = texto($datos['descripcion'] ?? '', 500);
    if ($tipo === 'garantia' && mb_strlen($descripcion) < 10) fallar('Describe el defecto (mínimo 10 caracteres).');
    $cantidad = (int) ($datos['cantidad'] ?? 0);
    $detalleId = (int) ($datos['detalle_id'] ?? 0);

    $c = $pdo->prepare('SELECT d.id, d.pedido_id, d.cantidad, p.estado, p.creado, DATEDIFF(NOW(), p.creado) AS dias
        FROM pedido_detalle d JOIN pedidos p ON p.id = d.pedido_id WHERE d.id = ? AND p.usuario_id = ?');
    $c->execute([$detalleId, $usuario['id']]);
    $linea = $c->fetch();
    if (!$linea) fallar('No encontramos esa prenda en tus pedidos.', 404);
    if ($linea['estado'] === 'cancelado') fallar('Ese pedido fue cancelado.');
    $limite = $tipo === 'garantia' ? DIAS_GARANTIA : DIAS_DEVOLUCION;
    if ((int) $linea['dias'] > $limite) {
        fallar("El plazo para " . ($tipo === 'garantia' ? 'garantía' : 'devolución') . " es de $limite días desde la compra.");
    }
    $c = $pdo->prepare("SELECT COALESCE(SUM(cantidad),0) FROM solicitudes WHERE detalle_id = ? AND estado <> 'rechazada'");
    $c->execute([$detalleId]);
    $disponible = (int) $linea['cantidad'] - (int) $c->fetchColumn();
    if ($disponible <= 0) fallar('Ya tienes solicitudes por todas las unidades de esta prenda.');
    if ($cantidad < 1 || $cantidad > $disponible) fallar("Puedes solicitar entre 1 y $disponible unidad(es).");

    $codigo = ($tipo === 'garantia' ? 'GAR-' : 'DEV-') . strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
    $pdo->prepare('INSERT INTO solicitudes (codigo, tipo, pedido_id, detalle_id, usuario_id, cantidad, motivo, descripcion) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$codigo, $tipo, $linea['pedido_id'], $detalleId, $usuario['id'], $cantidad, $motivo, $descripcion]);
    responder(['ok' => true, 'codigo' => $codigo], 201);
}

// ---------- Administrador: cambiar estado ----------
if (($datos['accion'] ?? '') === 'gestionar') {
    if (!$esAdmin) fallar('Acceso solo para el administrador.', 403);
    $id = (int) ($datos['id'] ?? 0);
    $estado = $datos['estado'] ?? '';
    if (!in_array($estado, ESTADOS, true)) fallar('Estado no válido.');
    $respuesta = texto($datos['respuesta'] ?? '', 300);
    if ($estado === 'rechazada' && $respuesta === '') fallar('Escribe el motivo del rechazo para el cliente.');

    $pdo->beginTransaction();
    $c = $pdo->prepare('SELECT s.*, d.producto_id, d.talla FROM solicitudes s JOIN pedido_detalle d ON d.id = s.detalle_id WHERE s.id = ? FOR UPDATE');
    $c->execute([$id]);
    $s = $c->fetch();
    if (!$s) { $pdo->rollBack(); fallar('Solicitud no encontrada.', 404); }
    if (in_array($s['estado'], ['completada', 'rechazada'], true)) { $pdo->rollBack(); fallar('Esta solicitud ya está cerrada.'); }

    // Devolución completada: las prendas vuelven al inventario (una sola vez)
    $devolver = $estado === 'completada' && $s['tipo'] === 'devolucion' && !(int) $s['stock_devuelto'];
    if ($devolver) {
        $pdo->prepare('INSERT INTO inventario (producto_id, talla, unidades) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE unidades = unidades + VALUES(unidades)')
            ->execute([$s['producto_id'], $s['talla'], (int) $s['cantidad']]);
    }
    $pdo->prepare('UPDATE solicitudes SET estado = ?, respuesta = ?, stock_devuelto = stock_devuelto OR ? WHERE id = ?')
        ->execute([$estado, $respuesta, $devolver ? 1 : 0, $id]);
    $pdo->commit();
    responder(['ok' => true, 'stockDevuelto' => $devolver]);
}

fallar('Acción no válida.');
