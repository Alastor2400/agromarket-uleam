// =========================================================================
// modelos.js — Arquitectura Orientada a Objetos (Agro Market ULEAM)
// Implementa: Herencia, Polimorfismo, Encapsulamiento, State y Strategy
// =========================================================================

// -------------------------------------------------------------------------
// 1. HERENCIA Y POLIMORFISMO: Jerarquía de Usuarios
// -------------------------------------------------------------------------
class Usuario {
  constructor({ id, uid, nombre, apellido, correo, rol, activo = true }) {
    this.uid = uid || id;
    this.nombre = nombre;
    this.apellido = apellido;
    this.correo = correo;
    this.rol = rol;
    this.activo = activo;
  }

  get nombreCompleto() {
    return `${this.nombre} ${this.apellido}`.trim();
  }

  obtenerRutaInicio() {
    return "/catalogo.html";
  }

  puedeAcceder(rolesPermitidos = []) {
    if (!this.activo) return false;
    if (rolesPermitidos.length === 0) return true;
    return rolesPermitidos.includes(this.rol);
  }

  toFirestore() {
    return {
      nombre: this.nombre,
      apellido: this.apellido,
      correo: this.correo,
      rol: this.rol,
      activo: this.activo
    };
  }
}

class Cliente extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "cliente" });
  }

  obtenerRutaInicio() {
    return "/catalogo.html";
  }
}

class Administrador extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "administrador" });
  }

  obtenerRutaInicio() {
    return "/admin/dashboard.html";
  }

  puedeAcceder() {
    return this.activo;
  }
}

class Repartidor extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "repartidor" });
  }

  obtenerRutaInicio() {
    return "/repartidor/entregas.html";
  }
}

class UsuarioFactory {
  static crear(datos) {
    if (!datos) return null;
    switch (datos.rol) {
      case "administrador":
        return new Administrador(datos);
      case "repartidor":
        return new Repartidor(datos);
      case "cliente":
      default:
        return new Cliente(datos);
    }
  }
}

// -------------------------------------------------------------------------
// 2. PATRÓN STATE: Estados y Transiciones de Pedido
// -------------------------------------------------------------------------
class EstadoPedido {
  constructor(codigo, etiqueta) {
    this.codigo = codigo;
    this.etiqueta = etiqueta;
  }

  transicionesPermitidas() {
    return [];
  }

  puedeTransicionarA(nuevoEstado) {
    return this.transicionesPermitidas().includes(nuevoEstado);
  }

  requiereDevolucionStock() {
    return false;
  }
}

class EstadoPendiente extends EstadoPedido {
  constructor() { super("pendiente", "Pendiente"); }
  transicionesPermitidas() { return ["confirmado", "cancelado"]; }
}

class EstadoConfirmado extends EstadoPedido {
  constructor() { super("confirmado", "Confirmado"); }
  transicionesPermitidas() { return ["en_preparacion", "cancelado"]; }
}

class EstadoEnPreparacion extends EstadoPedido {
  constructor() { super("en_preparacion", "En Preparación"); }
  transicionesPermitidas() { return ["en_camino", "listo_para_retirar", "cancelado"]; }
}

class EstadoEnCamino extends EstadoPedido {
  constructor() { super("en_camino", "En Camino"); }
  transicionesPermitidas() { return ["entregado", "cancelado"]; }
}

class EstadoListoRetiro extends EstadoPedido {
  constructor() { super("listo_para_retirar", "Listo para Retirar"); }
  transicionesPermitidas() { return ["entregado", "cancelado"]; }
}

class EstadoEntregado extends EstadoPedido {
  constructor() { super("entregado", "Entregado"); }
}

class EstadoCancelado extends EstadoPedido {
  constructor() { super("cancelado", "Cancelado"); }
  requiereDevolucionStock() { return true; }
}

class Pedido {
  static obtenerInstanciaEstado(codigo) {
    const mapa = {
      pendiente: new EstadoPendiente(),
      confirmado: new EstadoConfirmado(),
      en_preparacion: new EstadoEnPreparacion(),
      en_camino: new EstadoEnCamino(),
      listo_para_retirar: new EstadoListoRetiro(),
      entregado: new EstadoEntregado(),
      cancelado: new EstadoCancelado()
    };
    return mapa[codigo] || new EstadoPendiente();
  }

  constructor(datos) {
    this.id = datos.id || null;
    this.cliente_id = datos.cliente_id;
    this.cliente_nombre = datos.cliente_nombre;
    this.tipo = datos.tipo || "delivery";
    this.estadoActual = Pedido.obtenerInstanciaEstado(datos.estado || "pendiente");
    this.detalles = datos.detalles || [];
    this.tarifa_envio = Number(datos.tarifa_envio || 0);
    this.zona_id = datos.zona_id || null;
    this.direccion_entrega = datos.direccion_entrega || "Retiro en punto Agro Market";
    this.forma_pago = datos.forma_pago || "efectivo";
    this.comprobante_url = datos.comprobante_url || null;
    this.repartidor_id = datos.repartidor_id || null;
    this.tiempo_estimado = datos.tiempo_estimado || null;
    this.notas = datos.notas || "";
    this.historial = datos.historial || [];
  }

  get estado() {
    return this.estadoActual.codigo;
  }

  get subtotal() {
    return this.detalles.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
  }

  get total() {
    return Number((this.subtotal + this.tarifa_envio).toFixed(2));
  }

  cambiarEstado(nuevoCodigo, nota = "") {
    if (!this.estadoActual.puedeTransicionarA(nuevoCodigo)) {
      throw new Error(
        `Transición inválida: no se puede pasar de "${this.estadoActual.etiqueta}" a "${nuevoCodigo}".`
      );
    }
    const siguienteEstado = Pedido.obtenerInstanciaEstado(nuevoCodigo);
    this.estadoActual = siguienteEstado;
    this.historial.push({
      estado_nuevo: nuevoCodigo,
      fecha: new Date().toISOString(),
      nota: nota || `Estado actualizado a ${siguienteEstado.etiqueta}`
    });
    return siguienteEstado;
  }
}

// -------------------------------------------------------------------------
// 3. PATRÓN STRATEGY: Procesamiento de Pagos (Efectivo o Transferencia)
// -------------------------------------------------------------------------
class EstrategiaPago {
  constructor(tipo) {
    this.tipo = tipo;
  }

  async procesar() {
    throw new Error("El método procesar() debe ser implementado por la estrategia concreta.");
  }
}

class PagoEfectivo extends EstrategiaPago {
  constructor() {
    super("efectivo");
  }

  async procesar() {
    return {
      forma_pago: this.tipo,
      comprobante_url: null
    };
  }
}

class PagoTransferencia extends EstrategiaPago {
  constructor(archivoComprobante, gestorArchivos) {
    super("transferencia");
    this.archivo = archivoComprobante;
    this.gestorArchivos = gestorArchivos;
  }

  async procesar() {
    if (!this.archivo) {
      throw new Error("Debes adjuntar la imagen del comprobante de transferencia.");
    }
    const url = await this.gestorArchivos.subirImagen(this.archivo, "comprobantes");
    return {
      forma_pago: this.tipo,
      comprobante_url: url
    };
  }
}

class ContextoPago {
  constructor(estrategia) {
    this.estrategia = estrategia;
  }

  setEstrategia(estrategia) {
    this.estrategia = estrategia;
  }

  async ejecutarPago() {
    if (!this.estrategia) {
      throw new Error("No se ha seleccionado una estrategia de pago.");
    }
    return await this.estrategia.procesar();
  }
}