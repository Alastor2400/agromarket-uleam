// =========================================================================
// db.js — Encapsulamiento de Firestore, Transacciones y Cloudinary
// =========================================================================

// Configuración gratuita de Cloudinary (reemplaza Firebase Storage)
const CLOUDINARY_CLOUD_NAME = "TU_CLOUD_NAME";
const CLOUDINARY_UPLOAD_PRESET = "TU_UPLOAD_PRESET";

const TRANSICIONES_VALIDAS = {
  pendiente: ["confirmado", "cancelado"],
  confirmado: ["en_preparacion", "cancelado"],
  en_preparacion: ["en_camino", "listo_para_retirar", "cancelado"],
  en_camino: ["entregado", "cancelado"],
  listo_para_retirar: ["entregado", "cancelado"],
  entregado: [],
  cancelado: []
};

const ETIQUETAS_ESTADO = {
  pendiente: "Pendiente",
  confirmado: "Confirmado",
  en_preparacion: "En Preparación",
  en_camino: "En Camino",
  listo_para_retirar: "Listo para Retirar",
  entregado: "Entregado",
  cancelado: "Cancelado"
};

function puedeTransicionar(estadoActual, nuevoEstado) {
  return (TRANSICIONES_VALIDAS[estadoActual] || []).includes(nuevoEstado);
}

// -------------------------------------------------------------------------
// GESTOR DE ARCHIVOS (Cloudinary)
// -------------------------------------------------------------------------
const GestorArchivos = {
  async subirImagen(archivo, carpeta = "agromarket") {
    if (!archivo) return null;
    const formData = new FormData();
    formData.append("file", archivo);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("folder", carpeta);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      throw new Error("No se pudo subir la imagen a Cloudinary. Verifica tu Cloud Name y Preset.");
    }
    const data = await res.json();
    return data.secure_url;
  }
};

async function subirImagen(archivo, carpeta) {
  return await GestorArchivos.subirImagen(archivo, carpeta);
}

// -------------------------------------------------------------------------
// USUARIOS Y ROLES
// -------------------------------------------------------------------------
async function crearUsuarioDB(uid, datos, rol = "cliente") {
  const usuario = UsuarioFactory.crear({ uid, ...datos, rol, activo: true });
  await db.collection("usuarios").doc(uid).set({
    ...usuario.toFirestore(),
    created_at: firebase.firestore.FieldValue.serverTimestamp()
  });
  return usuario;
}

async function listarUsuariosPorRol(rol = null) {
  let ref = db.collection("usuarios");
  if (rol) ref = ref.where("rol", "==", rol);
  const snap = await ref.get();
  return snap.docs.map((d) => UsuarioFactory.crear({ id: d.id, ...d.data() }));
}

// -------------------------------------------------------------------------
// CATEGORÍAS Y ZONAS DE DELIVERY
// -------------------------------------------------------------------------
async function listarCategorias() {
  const snap = await db.collection("categorias").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function listarZonas() {
  const snap = await db.collection("zonas_delivery").where("activa", "==", true).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// -------------------------------------------------------------------------
// PRODUCTOS E INVENTARIO (Con Transacciones Atómicas)
// -------------------------------------------------------------------------
async function listarProductos(soloActivos = true) {
  let ref = db.collection("productos");
  if (soloActivos) ref = ref.where("activo", "==", true);
  const snap = await ref.get();
  const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return lista.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

async function obtenerProducto(id) {
  const doc = await db.collection("productos").doc(id).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

async function crearProducto(datos) {
  return await db.collection("productos").add({
    nombre: datos.nombre,
    descripcion: datos.descripcion || "",
    precio: Number(datos.precio),
    unidad: datos.unidad || "unidad",
    stock_actual: Number(datos.stock_actual || 0),
    categoria_id: datos.categoria_id || "",
    imagen_url: datos.imagen_url || null,
    activo: true,
    created_at: firebase.firestore.FieldValue.serverTimestamp()
  });
}

async function actualizarProducto(id, datos) {
  await db.collection("productos").doc(id).update(datos);
}

async function descontarStock(productoId, cantidad, motivo, usuarioId) {
  await db.runTransaction(async (transaction) => {
    const ref = db.collection("productos").doc(productoId);
    const doc = await transaction.get(ref);
    if (!doc.exists) throw new Error("El producto no existe.");

    const stockActual = Number(doc.data().stock_actual || 0);
    if (stockActual < cantidad) {
      throw new Error(`Stock insuficiente para "${doc.data().nombre}". Disponible: ${stockActual}`);
    }
    transaction.update(ref, { stock_actual: stockActual - cantidad });
  });

  await db.collection("movimientos_stock").add({
    producto_id: productoId,
    tipo: "salida",
    cantidad: Number(cantidad),
    motivo,
    usuario_id: usuarioId,
    created_at: firebase.firestore.FieldValue.serverTimestamp()
  });
}

async function devolverStock(productoId, cantidad, motivo, usuarioId) {
  await db.runTransaction(async (transaction) => {
    const ref = db.collection("productos").doc(productoId);
    const doc = await transaction.get(ref);
    if (!doc.exists) return;

    const stockActual = Number(doc.data().stock_actual || 0);
    transaction.update(ref, { stock_actual: stockActual + Number(cantidad) });
  });

  await db.collection("movimientos_stock").add({
    producto_id: productoId,
    tipo: "entrada",
    cantidad: Number(cantidad),
    motivo,
    usuario_id: usuarioId,
    created_at: firebase.firestore.FieldValue.serverTimestamp()
  });
}

// -------------------------------------------------------------------------
// PEDIDOS (Patrón State + Descuento/Devolución de Stock)
// -------------------------------------------------------------------------
async function crearPedido(datos) {
  const pedidoObj = new Pedido(datos);

  for (const item of pedidoObj.detalles) {
    await descontarStock(
      item.producto_id,
      item.cantidad,
      `Pedido cliente ${pedidoObj.cliente_nombre}`,
      pedidoObj.cliente_id
    );
  }

  return await db.collection("pedidos").add({
    cliente_id: pedidoObj.cliente_id,
    cliente_nombre: pedidoObj.cliente_nombre,
    tipo: pedidoObj.tipo,
    estado: "pendiente",
    subtotal: pedidoObj.subtotal,
    tarifa_envio: pedidoObj.tarifa_envio,
    total: pedidoObj.total,
    zona_id: pedidoObj.zona_id,
    direccion_entrega: pedidoObj.direccion_entrega,
    forma_pago: pedidoObj.forma_pago,
    comprobante_url: pedidoObj.comprobante_url,
    repartidor_id: null,
    tiempo_estimado: null,
    notas: pedidoObj.notas,
    detalles: pedidoObj.detalles,
    historial: [
      {
        estado_nuevo: "pendiente",
        fecha: new Date().toISOString(),
        nota: "Pedido creado por el cliente"
      }
    ],
    created_at: firebase.firestore.FieldValue.serverTimestamp()
  });
}

async function listarPedidosCliente(clienteId) {
  const snap = await db.collection("pedidos").where("cliente_id", "==", clienteId).get();
  const pedidos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return pedidos.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
}

async function listarTodosPedidos(filtroEstado = "") {
  let ref = db.collection("pedidos");
  if (filtroEstado) ref = ref.where("estado", "==", filtroEstado);
  const snap = await ref.get();
  const pedidos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return pedidos.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
}

async function obtenerPedido(pedidoId) {
  const doc = await db.collection("pedidos").doc(pedidoId).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

async function cambiarEstadoPedido(pedidoId, nuevoEstado, nota = "", extras = {}) {
  const datosActuales = await obtenerPedido(pedidoId);
  if (!datosActuales) throw new Error("Pedido no encontrado.");

  const pedidoObj = new Pedido(datosActuales);
  const estadoResultante = pedidoObj.cambiarEstado(nuevoEstado, nota);

  if (estadoResultante.requiereDevolucionStock()) {
    const uid = auth.currentUser ? auth.currentUser.uid : "sistema";
    for (const item of pedidoObj.detalles) {
      await devolverStock(
        item.producto_id,
        item.cantidad,
        `Cancelación pedido #${pedidoId.slice(0, 6)}`,
        uid
      );
    }
  }

  await db.collection("pedidos").doc(pedidoId).update({
    estado: pedidoObj.estado,
    historial: pedidoObj.historial,
    ...extras
  });
}

// -------------------------------------------------------------------------
// SEMILLA DE DATOS INICIALES (Ejecutar desde consola F12: cargarDatosIniciales())
// -------------------------------------------------------------------------
async function cargarDatosIniciales() {
  const categorias = [
    { nombre: "Verduras y Hortalizas", icono: "🥬" },
    { nombre: "Frutas Frescas", icono: "🍌" },
    { nombre: "Lácteos y Huevos", icono: "🥛" },
    { nombre: "Granos y Tubérculos", icono: "🥔" }
  ];

  const zonas = [
    { nombre: "Bloque A — Facultad Ciencias de la Vida", tarifa: 0.50, activa: true },
    { nombre: "Bloque B — Ingeniería / Tecnología", tarifa: 0.50, activa: true },
    { nombre: "Bloque C — Ciencias Administrativas", tarifa: 0.75, activa: true },
    { nombre: "Biblioteca / Rectorado / Plaza Central", tarifa: 0.50, activa: true }
  ];

  for (const cat of categorias) {
    await db.collection("categorias").add(cat);
  }
  for (const zona of zonas) {
    await db.collection("zonas_delivery").add(zona);
  }
  console.log(" Categorías y zonas iniciales creadas en Firestore.");
  mostrarToast("Datos iniciales cargados correctamente");
}