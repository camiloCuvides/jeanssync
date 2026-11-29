# =========================================================
# JeansSync · Imagen para el servidor (PHP 8.2 + Apache)
# Toda la tienda (páginas + API) vive en este único contenedor.
# La base de datos MySQL va en otro servidor: se conecta con las
# variables de entorno DB_HOST, DB_PORT, DB_NAME, DB_USER y DB_PASS.
# =========================================================
FROM php:8.2-apache

RUN docker-php-ext-install pdo_mysql \
 && a2enmod headers rewrite

COPY docker/apache-jeanssync.conf /etc/apache2/conf-available/jeanssync.conf
RUN a2enconf jeanssync

COPY . /var/www/html/

# El administrador sube fotos de productos a esta carpeta.
RUN mkdir -p /var/www/html/assets/img/productos \
 && chown -R www-data:www-data /var/www/html/assets/img/productos

EXPOSE 80
