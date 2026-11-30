// =========================================================================
// auth.js — Autenticación, Control de Roles y Polimorfismo
// =========================================================================

async function obtenerUsuario(uid) {
  const doc = await db.collection("usuarios").doc(uid).get();
  if (!doc.exists) return null;
  return UsuarioFactory.crear({ id: doc.id, ...doc.data() });
}

function protegerPagina(rolesPermitidos = []) {
  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      window.location.href = "/login.html";
      return;
    }

    const usuarioObj = await obtenerUsuario(user.uid);
    if (!usuarioObj || !usuarioObj.puedeAcceder(rolesPermitidos)) {
      const destino = usuarioObj ? usuarioObj.obtenerRutaInicio() : "/login.html";
      if (window.location.pathname !== destino) {
        window.location.href = destino;
      }
      return;
    }

    window.usuarioActual = usuarioObj;
    if (typeof iniciarPagina === "function") {
      iniciarPagina(usuarioObj);
    }
  });
}

function cerrarSesion() {
  auth.signOut().then(() => {
    window.location.href = "/login.html";
  });
}

// Atajo oculto Ctrl+Shift+A exclusivo para instancias Administrador
document.addEventListener("keydown", async (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === "A") {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    const usuarioObj = await obtenerUsuario(user.uid);
    if (usuarioObj instanceof Administrador) {
      window.location.href = usuarioObj.obtenerRutaInicio();
    }
  }
});

async function cargarNavbar() {
  const user = auth.currentUser;
  if (!user) return;
  const usuarioObj = window.usuarioActual || (await obtenerUsuario(user.uid));
  const el = document.getElementById("usuario-nombre");
  if (el && usuarioObj) {
    el.textContent = usuarioObj.nombre;
  }
}

function mostrarToast(mensaje, tipo = "success") {
  const colores = {
    success: "bg-success",
    danger: "bg-danger",
    warning: "bg-warning text-dark"
  };
  const toast = document.createElement("div");
  toast.className = `toast align-items-center text-white ${colores[tipo] || "bg-success"} border-0 show`;
  toast.innerHTML = `
    <div class="d-flex">
      <div class="toast-body">${mensaje}</div>
      <button class="btn-close btn-close-white me-2 m-auto" onclick="this.closest('.toast').remove()"></button>
    </div>`;

  let container = document.querySelector(".toast-container");
  if (!container) {
    container = document.createElement("div");
    container.className = "toast-container position-fixed bottom-0 end-0 p-3";
    container.style.zIndex = "1080";
    document.body.appendChild(container);
  }
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

const fmt = (n) => "$" + parseFloat(n || 0).toFixed(2);