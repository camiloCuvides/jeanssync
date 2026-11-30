<?php
// =========================================================
// JeansSync · Reporte detallado de ventas (solo el administrador)
//   GET reporte_ventas.php?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
//   Devuelve una página HTML lista para imprimir o guardar como PDF.
//   Los pedidos cancelados se listan, pero no suman en los totales.
// =========================================================
declare(strict_types=1);
require __DIR__ . '/config.php';

exigir_admin();
$pdo = db();

function fecha_valida(?string $valor): ?string
{
    if (!$valor || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $valor)) {
        return null;
    }
    [$a, $m, $d] = array_map('intval', explode('-', $valor));
    return checkdate($m, $d, $a) ? $valor : null;
}

$desde = fecha_valida($_GET['desde'] ?? null);
$hasta = fecha_valida($_GET['hasta'] ?? null);
if ($desde && $hasta && $desde > $hasta) {
    [$desde, $hasta] = [$hasta, $desde];
}

$filtro = [];
$params = [];
if ($desde) { $filtro[] = 'p.creado >= ?'; $params[] = $desde . ' 00:00:00'; }
if ($hasta) { $filtro[] = 'p.creado < DATE_ADD(?, INTERVAL 1 DAY)'; $params[] = $hasta; }
$where = $filtro ? 'WHERE ' . implode(' AND ', $filtro) : '';
$validos = ($where ? $where . ' AND' : 'WHERE') . " p.estado <> 'cancelado'";

function consultar(PDO $pdo, string $sql, array $params): array
{
    $c = $pdo->prepare($sql);
    $c->execute($params);
    return $c->fetchAll();
}

$pedidos = consultar($pdo, "SELECT p.* FROM pedidos p $where ORDER BY p.creado DESC", $params);
$detalles = consultar($pdo, "SELECT d.*, pr.referencia, pr.categoria FROM pedido_detalle d
    JOIN pedidos p ON p.id = d.pedido_id LEFT JOIN productos pr ON pr.id = d.producto_id $where
    ORDER BY d.id", $params);
$porPedido = [];
foreach ($detalles as $d) {
    $porPedido[$d['pedido_id']][] = $d;
}

$totales = consultar($pdo, "SELECT COUNT(*) AS pedidos, COALESCE(SUM(p.subtotal),0) AS subtotal,
    COALESCE(SUM(p.envio),0) AS envio, COALESCE(SUM(p.total),0) AS total,
    COUNT(DISTINCT p.usuario_id) AS clientes FROM pedidos p $validos", $params)[0];
$prendas = (int) consultar($pdo, "SELECT COALESCE(SUM(d.cantidad),0) AS n FROM pedido_detalle d
    JOIN pedidos p ON p.id = d.pedido_id $validos", $params)[0]['n'];
$cancelados = (int) consultar($pdo, 'SELECT COUNT(*) AS n FROM pedidos p ' . ($where ? $where . ' AND' : 'WHERE') . " p.estado = 'cancelado'", $params)[0]['n'];

$porProducto = consultar($pdo, "SELECT COALESCE(pr.referencia, d.producto_id) AS referencia, d.nombre_producto,
    COALESCE(pr.categoria, '—') AS categoria, SUM(d.cantidad) AS unidades, SUM(d.cantidad * d.precio_unitario) AS valor
    FROM pedido_detalle d JOIN pedidos p ON p.id = d.pedido_id LEFT JOIN productos pr ON pr.id = d.producto_id
    $validos GROUP BY d.producto_id, d.nombre_producto, pr.referencia, pr.categoria ORDER BY valor DESC", $params);
$porSeccion = consultar($pdo, "SELECT COALESCE(pr.categoria, '—') AS grupo, SUM(d.cantidad) AS unidades, SUM(d.cantidad * d.precio_unitario) AS valor
    FROM pedido_detalle d JOIN pedidos p ON p.id = d.pedido_id LEFT JOIN productos pr ON pr.id = d.producto_id
    $validos GROUP BY pr.categoria ORDER BY valor DESC", $params);
$porTalla = consultar($pdo, "SELECT d.talla AS grupo, SUM(d.cantidad) AS unidades, SUM(d.cantidad * d.precio_unitario) AS valor
    FROM pedido_detalle d JOIN pedidos p ON p.id = d.pedido_id $validos
    GROUP BY d.talla ORDER BY CAST(d.talla AS UNSIGNED), d.talla", $params);
$porPago = consultar($pdo, "SELECT p.metodo_pago AS grupo, COUNT(*) AS pedidos, SUM(p.total) AS valor
    FROM pedidos p $validos GROUP BY p.metodo_pago ORDER BY valor DESC", $params);
$porCiudad = consultar($pdo, "SELECT p.ciudad AS grupo, COUNT(*) AS pedidos, SUM(p.total) AS valor
    FROM pedidos p $validos GROUP BY p.ciudad ORDER BY valor DESC", $params);
$porDia = consultar($pdo, "SELECT DATE(p.creado) AS grupo, COUNT(*) AS pedidos, SUM(p.total) AS valor
    FROM pedidos p $validos GROUP BY DATE(p.creado) ORDER BY grupo", $params);

$e = fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
$m = fn ($v) => '$' . number_format((float) $v, 0, ',', '.');
$n = fn ($v) => number_format((float) $v, 0, ',', '.');
$secciones = ['caballero' => 'Caballero', 'dama' => 'Dama', 'ninos' => 'Niños'];
$sec = fn ($v) => $secciones[$v] ?? $v;
$ticket = $totales['pedidos'] ? $totales['total'] / $totales['pedidos'] : 0;
$periodo = ($desde || $hasta)
    ? ($desde ? date('d/m/Y', strtotime($desde)) : 'el inicio') . ' – ' . ($hasta ? date('d/m/Y', strtotime($hasta)) : 'hoy')
    : 'Todos los pedidos';

// Tabla de resumen por grupo (sección, talla, pago, ciudad, día)
function tabla_grupo(string $titulo, string $col, array $filas, string $tipo, callable $m, callable $n, callable $e, ?callable $fmt = null): string
{
    if (!$filas) return '';
    $total = array_sum(array_column($filas, 'valor')) ?: 1;
    $h = "<div class=\"bloque\"><h3>$titulo</h3><table><tr><th>$col</th><th class=\"r\">" . ($tipo === 'u' ? 'Unidades' : 'Pedidos') . '</th><th class="r">Valor</th><th class="r">%</th></tr>';
    foreach ($filas as $f) {
        $g = $fmt ? $fmt($f['grupo']) : $f['grupo'];
        $h .= '<tr><td>' . $e($g) . '</td><td class="r">' . $n($tipo === 'u' ? $f['unidades'] : $f['pedidos']) . '</td><td class="r">' . $m($f['valor']) . '</td><td class="r">' . number_format($f['valor'] * 100 / $total, 1, ',', '.') . '%</td></tr>';
    }
    return $h . '</table></div>';
}

header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reporte de ventas · JeansSync</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #14213D; margin: 0; background: #F4F1EA; font-size: 13px; }
  .hoja { max-width: 1100px; margin: 24px auto; background: #fff; padding: 40px; border-radius: 12px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #14213D; padding-bottom: 14px; }
  h1 { margin: 0; font-size: 26px; } h2 { font-size: 17px; margin: 30px 0 10px; border-bottom: 1px solid #d9dce6; padding-bottom: 6px; }
  h3 { font-size: 14px; margin: 0 0 6px; }
  .meta { color: #4A5568; text-align: right; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 20px; }
  .kpi { background: #F4F6FB; border-radius: 8px; padding: 12px 14px; }
  .kpi b { display: block; font-size: 20px; } .kpi span { color: #4A5568; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e6e8ef; vertical-align: top; }
  th { background: #14213D; color: #fff; font-weight: 600; } .r { text-align: right; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .pedido { border: 1px solid #d9dce6; border-radius: 8px; margin-bottom: 12px; break-inside: avoid; }
  .pedido-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 20px; padding: 10px 12px; background: #F4F6FB; border-radius: 8px 8px 0 0; }
  .pedido table th { background: #e9ecf4; color: #14213D; }
  .estado { padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #dfe7f5; }
  .estado.cancelado { background: #f6d8d2; color: #8a2a17; }
  .suma td { font-weight: 700; border-bottom: 0; }
  .acciones { max-width: 1100px; margin: 20px auto 0; display: flex; gap: 10px; justify-content: flex-end; }
  .acciones button, .acciones a { font: inherit; padding: 10px 20px; border-radius: 99px; border: 0; background: #14213D; color: #fff; cursor: pointer; text-decoration: none; }
  .acciones a { background: #d9dce6; color: #14213D; }
  .vacio { padding: 30px; text-align: center; color: #4A5568; }
  @media print { body { background: #fff; } .acciones { display: none; } .hoja { margin: 0; padding: 0; max-width: none; } th { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
<div class="acciones"><a href="../paginas/admin.html">← Volver al panel</a><button onclick="window.print()">Imprimir / Guardar PDF</button></div>
<div class="hoja">
  <header>
    <div><h1>Reporte detallado de ventas</h1><div>JeansSync · Tienda en línea de jeans</div></div>
    <div class="meta">Periodo: <b><?= $e($periodo) ?></b><br>Generado: <?= date('d/m/Y H:i') ?></div>
  </header>

  <div class="kpis">
    <div class="kpi"><b><?= $m($totales['total']) ?></b><span>Ventas totales</span></div>
    <div class="kpi"><b><?= $n($totales['pedidos']) ?></b><span>Pedidos válidos<?= $cancelados ? ' · ' . $cancelados . ' cancelado' . ($cancelados > 1 ? 's' : '') : '' ?></span></div>
    <div class="kpi"><b><?= $n($prendas) ?></b><span>Prendas vendidas</span></div>
    <div class="kpi"><b><?= $m($ticket) ?></b><span>Ticket promedio</span></div>
    <div class="kpi"><b><?= $m($totales['subtotal']) ?></b><span>Subtotal productos</span></div>
    <div class="kpi"><b><?= $m($totales['envio']) ?></b><span>Total envíos</span></div>
    <div class="kpi"><b><?= $n($totales['clientes']) ?></b><span>Clientes que compraron</span></div>
    <div class="kpi"><b><?= $n(count($porProducto)) ?></b><span>Productos distintos vendidos</span></div>
  </div>

<?php if (!$pedidos): ?>
  <p class="vacio">No hay pedidos en este periodo.</p>
<?php else: ?>
  <h2>Ventas por producto</h2>
  <table>
    <tr><th>#</th><th>Referencia</th><th>Producto</th><th>Sección</th><th class="r">Unidades</th><th class="r">Valor</th></tr>
    <?php foreach ($porProducto as $i => $p): ?>
    <tr><td><?= $i + 1 ?></td><td><?= $e($p['referencia']) ?></td><td><?= $e($p['nombre_producto']) ?></td><td><?= $e($sec($p['categoria'])) ?></td><td class="r"><?= $n($p['unidades']) ?></td><td class="r"><?= $m($p['valor']) ?></td></tr>
    <?php endforeach; ?>
  </table>

  <h2>Resúmenes</h2>
  <div class="grid">
    <?= tabla_grupo('Por sección', 'Sección', $porSeccion, 'u', $m, $n, $e, $sec) ?>
    <?= tabla_grupo('Por talla', 'Talla', $porTalla, 'u', $m, $n, $e) ?>
    <?= tabla_grupo('Por método de pago', 'Método', $porPago, 'p', $m, $n, $e) ?>
    <?= tabla_grupo('Por ciudad', 'Ciudad', $porCiudad, 'p', $m, $n, $e) ?>
  </div>
  <?= tabla_grupo('Ventas por día', 'Fecha', $porDia, 'p', $m, $n, $e, fn ($d) => date('d/m/Y', strtotime($d))) ?>

  <h2>Detalle de pedidos (<?= count($pedidos) ?>)</h2>
  <?php foreach ($pedidos as $p): ?>
  <div class="pedido">
    <div class="pedido-head">
      <span><b><?= $e($p['id']) ?></b> · <?= date('d/m/Y H:i', strtotime($p['creado'])) ?></span>
      <span class="estado <?= $e($p['estado']) ?>"><?= $e($p['estado']) ?></span>
      <span><b><?= $e($p['nombre']) ?></b> · <?= $e($p['correo']) ?> · <?= $e($p['telefono']) ?></span>
      <span><?= $e($p['direccion']) ?>, <?= $e($p['ciudad']) ?> · Pago: <?= $e($p['metodo_pago']) ?></span>
    </div>
    <table>
      <tr><th>Producto</th><th>Talla</th><th class="r">Cant.</th><th class="r">Precio unit.</th><th class="r">Subtotal</th></tr>
      <?php foreach ($porPedido[$p['id']] ?? [] as $d): ?>
      <tr><td><?= $e($d['nombre_producto']) ?> <small>(<?= $e($d['referencia'] ?? $d['producto_id']) ?>)</small></td><td><?= $e($d['talla']) ?></td><td class="r"><?= $n($d['cantidad']) ?></td><td class="r"><?= $m($d['precio_unitario']) ?></td><td class="r"><?= $m($d['cantidad'] * $d['precio_unitario']) ?></td></tr>
      <?php endforeach; ?>
      <tr class="suma"><td colspan="4" class="r">Subtotal · Envío · <b>Total</b></td><td class="r"><?= $m($p['subtotal']) ?> · <?= $m($p['envio']) ?> · <?= $m($p['total']) ?></td></tr>
    </table>
  </div>
  <?php endforeach; ?>
<?php endif; ?>
</div>
</body>
</html>
