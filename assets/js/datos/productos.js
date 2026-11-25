/* ==================================================================
   ARCHIVO: assets/js/datos/productos.js   (1.º script de cada página)
   - StoreApi(ruta, {method, body}) → hace las peticiones a la API en PHP (carpeta api/)
   - StoreProducts → el catálogo en memoria: all, byCategory(), find(), load()
                     y specs(): ficha técnica (materiales, elaboración, corte, cuidados) de cada jean
   Los productos vienen de api/productos.php (tabla "productos" de MySQL).
   ================================================================== */
(function () {
    'use strict';

    // ------------------------------------------------------------------
    // Catálogo de JeansSync: se carga desde la base de datos (api/productos.php).
    // La tienda debe abrirse desde XAMPP: http://localhost/jeanssync/
    // El catálogo de fábrica (nombres, precios y fotos) está en api/datos_base.php.
    // ------------------------------------------------------------------

    const ROOT = document.body.dataset.root || '';
    const API = `${ROOT}api/`;

    // Nombres y tallas de cada sección (deben coincidir con api/config.php).
    const configs = {
        caballero: { label: 'Caballero', sizes: ['28', '30', '32', '34', '36'] },
        dama: { label: 'Dama', sizes: ['6', '8', '10', '12', '14', '16'] },
        ninos: { label: 'Niños', sizes: ['2', '4', '6', '8', '10', '12'] }
    };

    // Llamada a la API en PHP. Devuelve el JSON o lanza un error con el mensaje del servidor.
    async function api(path, { method = 'GET', body } = {}) {
        let response;
        try {
            response = await fetch(API + path, {
                method,
                credentials: 'same-origin',
                headers: body ? { 'Content-Type': 'application/json; charset=utf-8' } : {},
                body: body ? JSON.stringify(body) : undefined
            });
        } catch {
            throw new Error('No hay conexión con el servidor. Verifica que XAMPP (Apache y MySQL) esté encendido.');
        }
        let data;
        try { data = await response.json(); } catch { data = null; }
        if (!response.ok || !data || data.ok === false) {
            const error = new Error(data?.error || 'Ocurrió un error en el servidor.');
            error.status = response.status;
            throw error;
        }
        return data;
    }

    const products = [];

    // Completa cada producto con lo que necesita la tienda: ruta de la foto, nombre de la sección y precio final
    function normalize(product) {
        const config = configs[product.category];
        const image = /^(https?:|data:)/i.test(product.image) ? product.image : ROOT + product.image;
        const price = Number(product.price) || 0;
        return {
            ...product,
            image,
            categoryLabel: config.label,
            sizes: product.sizes || config.sizes,
            price,
            discount: 0,
            finalPrice: price,
            inventory: product.inventory || {}
        };
    }

    // Reemplaza el catálogo en memoria (lo usan la carga inicial y el panel de administración).
    function setAll(list) {
        products.splice(0, products.length, ...list.filter((product) => configs[product.category]).map(normalize));
        return products;
    }

    // Pide el catálogo al servidor (api/productos.php) y lo guarda en StoreProducts.all
    async function load() {
        const data = await api('productos.php');
        return setAll(data.productos);
    }

    // ------------------------------------------------------------------
    // FICHA TÉCNICA de cada jean (la muestra la ventana de detalle del producto).
    // La base de datos no guarda materiales, así que la ficha se arma aquí:
    //   1. Se parte de la tela típica de la sección (caballero, dama o niños).
    //   2. Palabras del nombre ajustan la ficha: "Negro", "Crudo", "Elástico",
    //      "Holgado", "Recto", "Ajustado", "Campana", "Trabajo", "Retro"...
    //   3. Con esos datos se arman los pasos de ELABORACIÓN (del hilo a la prenda).
    // Para cambiar un material, edita los textos de "bases" o de "reglas".
    // ------------------------------------------------------------------
    const TENIDO_INDIGO = 'El hilo de algodón se tiñe en índigo por inmersión, capa por capa; así el color se desgasta de forma natural con el uso';
    const RIGIDO = 'Sin elasticidad: denim rígido que se amolda a tu cuerpo con el uso';
    const bases = {
        caballero: {
            composicion: [['98%', 'Algodón'], ['2%', 'Elastano']],
            peso: '12,5 oz (424 g/m²)',
            tejido: 'Sarga 3×1 de mano firme, hilo índigo en la urdimbre y crudo en la trama',
            elasticidad: 'Media: cede al sentarte y recupera la forma',
            tenido: TENIDO_INDIGO,
            confeccion: 'Costuras dobles en tiro y entrepierna con hilo de poliéster recubierto de algodón, más resistente al roce',
            lavado: 'Lavado medio con enzimas para un tacto suave desde el primer uso',
            corte: 'Regular: holgura moderada en cadera y muslo',
            tiro: 'Tiro medio (26 cm aprox. en talla 32)',
            bota: 'Bota de 18 cm',
            detalles: ['Cinco bolsillos con remaches de cobre', 'Bragueta con cremallera YKK metálica', 'Costuras dobles en tiro y entrepierna', 'Botón de metal grabado JeansSync', 'Etiqueta trasera en cuero sintético']
        },
        dama: {
            composicion: [['92%', 'Algodón'], ['6%', 'Poliéster'], ['2%', 'Elastano']],
            peso: '10,5 oz (356 g/m²)',
            tejido: 'Sarga 2×1 elástica que recupera la forma después de cada uso',
            elasticidad: 'Media-alta: se adapta a tu silueta sin deformarse',
            tenido: TENIDO_INDIGO,
            confeccion: 'Costuras dobles y pretina con entretela para que la cintura mantenga su forma',
            lavado: 'Lavado medio con suavizado, sin químicos agresivos',
            corte: 'Tiro alto que estiliza la silueta',
            tiro: 'Tiro alto (29 cm aprox. en talla 8)',
            bota: 'Bota de 15 cm',
            detalles: ['Cinco bolsillos con bolsillos traseros elevados', 'Cremallera metálica reforzada', 'Pretina con entretela para que no se doble', 'Botón metálico grabado', 'Costuras en hilo tono mostaza']
        },
        ninos: {
            composicion: [['99%', 'Algodón'], ['1%', 'Elastano']],
            peso: '9 oz (305 g/m²)',
            tejido: 'Sarga suave y transpirable, pensada para la piel de los niños',
            elasticidad: 'Ligera: cómodo para correr, saltar y jugar',
            tenido: 'El hilo se tiñe en índigo y se fija con varios enjuagues para que no destiña al lavarlo',
            confeccion: 'Costuras planas que no rozan y rodillas con doble tela para resistir el juego diario',
            lavado: 'Prelavado: no encoge al lavarlo en casa',
            corte: 'Recto cómodo con espacio para moverse',
            tiro: 'Tiro medio',
            bota: 'Bota de 14 cm',
            detalles: ['Cintura ajustable con elástico interno y botón', 'Rodillas reforzadas por dentro', 'Remaches cubiertos para no rayar muebles ni piel', 'Cremallera con tope de seguridad', 'Costuras planas que no rozan']
        }
    };
    // Cada regla: si el nombre contiene la palabra (sin importar tildes ni mayúsculas), reemplaza esos datos de la ficha.
    // Van en orden: si dos reglas cambian el mismo dato, gana la de más abajo.
    const reglas = [
        { palabras: ['ajustado', 'entubado'], cambios: { corte: 'Ajustado: pegado de la cadera al tobillo', bota: 'Bota angosta de 14 cm' } },
        { palabras: ['recto'], cambios: { corte: 'Recto: misma amplitud desde la rodilla hasta la bota', bota: 'Bota recta de 19 cm' } },
        { palabras: ['holgado', 'relajado'], cambios: { corte: 'Holgado: amplio en cadera, muslo y pierna', bota: 'Bota ancha de 22 cm', composicion: [['100%', 'Algodón']], tejido: 'Sarga rígida 3×1 que se amolda al cuerpo con el uso', elasticidad: RIGIDO } },
        { palabras: ['conico'], cambios: { corte: 'Cónico: amplio arriba y se cierra hacia el tobillo', bota: 'Bota de 15 cm' } },
        { palabras: ['bota ancha'], cambios: { corte: 'Bota ancha: ajustado arriba y amplio desde la rodilla', bota: 'Bota de 24 cm' } },
        { palabras: ['campana'], cambios: { corte: 'Bota campana: ajustado hasta la rodilla y abierto abajo', bota: 'Bota de 26 cm' } },
        { palabras: ['tiro alto', 'cintura alta'], cambios: { tiro: 'Tiro alto (30 cm aprox.)' } },
        { palabras: ['elastico', 'comodo', 'nube', 'suave'], cambios: { composicion: [['90%', 'Algodón'], ['8%', 'Poliéster'], ['2%', 'Elastano']], tejido: 'Denim súper elástico (stretch en 4 direcciones) para máxima comodidad', elasticidad: 'Alta: se estira en todas las direcciones' } },
        { palabras: ['negro', 'noche'], cambios: { tenido: 'El hilo se tiñe en negro profundo con fijador para que el color aguante más lavadas', lavado: 'Lavado suave que conserva el negro intenso; se recomienda lavar al revés' } },
        { palabras: ['piedra', 'desgastado', 'retro', 'noventero', 'lavado'], cambios: { lavado: 'Lavado a la piedra para un tono gastado y un tacto vivido' } },
        { palabras: ['claro', 'marea', 'cielo'], cambios: { lavado: 'Lavado claro con blanqueo suave' } },
        { palabras: ['oscuro', 'profundo', 'indigo'], cambios: { lavado: 'Lavado oscuro: conserva el color índigo intenso' } },
        { palabras: ['crudo', 'original'], cambios: { composicion: [['100%', 'Algodón']], peso: '14 oz (475 g/m²)', elasticidad: RIGIDO, lavado: 'Sin lavar (denim crudo): se desgasta con tu uso y toma tu forma' } },
        { palabras: ['trabajo', 'trabajador'], cambios: { peso: '14 oz (475 g/m²)', confeccion: 'Costuras triples en tiro, entrepierna y bolsillos, las zonas que más se esfuerzan', detalles: ['Costuras triples en las zonas de más esfuerzo', 'Bolsillo lateral para herramientas o celular', 'Presilla para martillo', 'Remaches de cobre reforzados', 'Cremallera metálica de alta resistencia'] } }
    ];
    const cuidados = ['Lavar al revés con agua fría (máx. 30 °C)', 'Usar detergente suave, sin blanqueador', 'No secar en secadora: secar a la sombra', 'Planchar a temperatura media por el revés', 'Lavar con colores parecidos'];
    // Quita tildes y pasa a minúsculas: "Cónico" → "conico" (NFD separa la tilde de la letra y luego se borra)
    const simple = (texto) => String(texto).toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '');

    // Devuelve la ficha técnica completa de un producto:
    // composición, tela, elasticidad, pasos de elaboración, corte, detalles y cuidados
    function specs(product) {
        const ficha = { ...bases[product.category], cuidados };
        const nombre = simple(product.name);
        reglas.forEach((regla) => {
            if (regla.palabras.some((palabra) => nombre.includes(palabra))) Object.assign(ficha, regla.cambios);
        });
        // Elaboración: [paso, explicación], del hilo a la prenda terminada
        ficha.elaboracion = [
            ['Hilado y teñido', ficha.tenido],
            ['Tejido', `${ficha.tejido}. La tela terminada pesa ${ficha.peso}`],
            ['Corte', 'Cada talla tiene su propio molde y las piezas se cortan por capas, así todas conservan la misma silueta'],
            ['Confección', ficha.confeccion],
            ['Lavado y acabado', ficha.lavado],
            ['Control de calidad', 'Se revisan medidas, costuras, cremallera y botones prenda por prenda antes de empacar']
        ];
        return ficha;
    }

    window.StoreApi = api;
    window.StoreProducts = {
        all: products,
        configs,
        specs,
        load,
        setAll,
        byCategory: (category) => products.filter((product) => product.category === category),
        find: (id) => products.find((product) => product.id === id)
    };
})();
