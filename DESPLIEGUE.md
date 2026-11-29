# Despliegue de JeansSync en el servidor

La tienda (páginas + API PHP) va en **un solo servidor web** y la base de datos en **otro**.
No se separa frontend y backend: comparten dominio para que la sesión (cookie) funcione.

## 1. Servidor de base de datos (MySQL 8 o MariaDB 11)
Crea la base `jeanssync` con un usuario y clave propios (no root). Anota host, puerto, usuario y clave.

## 2. Servidor web (PHP 8 · Apache, o el `Dockerfile` de este repo)
Despliega el repositorio completo y define estas variables de entorno (ver `.env.example`):

| Variable | Ejemplo |
|---|---|
| `DB_HOST` | host o IP del servidor MySQL |
| `DB_PORT` | `3306` |
| `DB_NAME` | `jeanssync` |
| `DB_USER` / `DB_PASS` | usuario y clave de MySQL |
| `APP_URL` | `https://tu-dominio.com/` |
| `ADMIN_CLAVE` | clave del usuario `admin` |
| `SMTP_USUARIO` / `SMTP_CLAVE` | opcional, para "¿Olvidaste tu clave?" |

Si no usas el Dockerfile, verifica que la imagen tenga la extensión `pdo_mysql`
y que la carpeta `assets/img/productos` tenga permisos de escritura para Apache.

## 3. Instalar las tablas y el catálogo (una sola vez)
- Con consola del contenedor: `php api/instalar.php`
- Sin consola: define `INSTALAR_CLAVE=algo-largo`, abre
  `https://tu-dominio.com/api/instalar.php?clave=algo-largo` y **luego borra la variable**.

Se puede repetir sin borrar datos.

## 4. Después de instalar
Entra a `paginas/login.html` con el usuario `admin` y la clave de `ADMIN_CLAVE`.
Si no definiste `ADMIN_CLAVE`, la clave es `JeansSync#2026`: cámbiala de inmediato.

En XAMPP todo sigue igual: sin variables de entorno se usan 127.0.0.1, root y clave vacía.
