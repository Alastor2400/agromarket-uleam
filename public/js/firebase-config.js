// ═══════════════════════════════════════════════════════
// firebase-config.js
// Reemplaza los 6 valores con los datos de tu proyecto.
// Firebase Console → ⚙️ → Tu app web → SDK de Firebase
// ═══════════════════════════════════════════════════════

const firebaseConfig = {
  apiKey: "AIzaSyAeCdDnrcHimXZjDXTVSUWiLVY5ZkGh8rs",
  authDomain: "agromarket-uleam-3c305.firebaseapp.com",
  projectId: "agromarket-uleam-3c305",
  storageBucket: "agromarket-uleam-3c305.firebasestorage.app",
  messagingSenderId: "394843159060",
  appId: "1:394843159060:web:375dd92872d7fdad974501",
  measurementId: "G-89ELXHMQRD"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db   = firebase.firestore();

const DOMINIO = "@uleam.edu.ec";
