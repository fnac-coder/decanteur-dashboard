/**
 * Serveur principal — Dashboard Décanteur Lamellaire
 * ─────────────────────────────────────────────────
 * • Authentification JWT (login / logout)
 * • Deux rôles : "employe" (accès complet) et "client" (lecture seule)
 * • Import Excel côté employé → données stockées en mémoire
 * • API JSON pour le dashboard client
 */

const express  = require("express");
const jwt      = require("jsonwebtoken");
const bcrypt   = require("bcryptjs");
const multer   = require("multer");
const XLSX     = require("xlsx");
const fs       = require("fs");
const path     = require("path");
require("dotenv").config();

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const JWT_SECRET  = process.env.JWT_SECRET  || "changez_ce_secret_en_production";
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || "8h";
const PORT        = process.env.PORT || 3000;
const MES_SEUIL   = parseFloat(process.env.MES_SEUIL_DEFAULT) || 2000;

// ── Stockage en mémoire des dernières données importées ─────────────────────
let appState = {
  data:        [],       // [{ id, turbidity, mes, timestamp }]
  seuil:       MES_SEUIL,
  lastImport:  null,
  importedBy:  null,
};

// ── Chargement des utilisateurs ──────────────────────────────────────────────
function loadUsers() {
  const f = path.join(__dirname, "config", "users.json");
  return JSON.parse(fs.readFileSync(f, "utf8")).filter(u => u.actif);
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Middleware d'authentification
function requireAuth(role) {
  return (req, res, next) => {
    const token = req.headers["authorization"]?.split(" ")[1]
      || req.query.token;
    if (!token) return res.status(401).json({ error: "Non authentifié" });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (role && payload.role !== role && payload.role !== "employe") {
        return res.status(403).json({ error: "Accès refusé" });
      }
      req.user = payload;
      next();
    } catch {
      return res.status(401).json({ error: "Session expirée — reconnectez-vous" });
    }
  };
}

// ── Routes d'authentification ─────────────────────────────────────────────────
app.post("/api/login", (req, res) => {
  const { login, motdepasse } = req.body;
  const users = loadUsers();
  const user  = users.find(u => u.login === login);
  if (!user || !bcrypt.compareSync(motdepasse, user.motdepasse_hash)) {
    return res.status(401).json({ error: "Identifiant ou mot de passe incorrect" });
  }
  const token = jwt.sign(
    { id: user.id, nom: user.nom, login: user.login, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
  res.json({ token, role: user.role, nom: user.nom });
});

// ── API Employé : import Excel ────────────────────────────────────────────────
app.post("/api/import", requireAuth("employe"), upload.single("fichier"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Aucun fichier reçu" });
  try {
    const wb   = XLSX.read(req.file.buffer, { type: "buffer" });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    const data = [];
    for (let i = 4; i < rows.length && i < 24; i++) {
      const turb = parseFloat(rows[i][2]);
      const mes  = parseFloat(rows[i][3]);
      if (!isNaN(turb) && !isNaN(mes) && turb > 0 && mes > 0) {
        data.push({ id: data.length + 1, turbidity: turb, mes, timestamp: new Date().toISOString() });
      }
    }
    if (data.length === 0) return res.status(422).json({ error: "Aucune donnée valide dans les colonnes C et D (lignes 5-24)" });
    appState.data       = data;
    appState.lastImport = new Date().toISOString();
    appState.importedBy = req.user.nom;
    res.json({ ok: true, count: data.length, message: `${data.length} échantillons importés` });
  } catch (err) {
    res.status(500).json({ error: "Erreur de lecture du fichier Excel" });
  }
});

// ── API Employé : modifier le seuil ──────────────────────────────────────────
app.post("/api/seuil", requireAuth("employe"), (req, res) => {
  const s = parseFloat(req.body.seuil);
  if (isNaN(s) || s < 0) return res.status(400).json({ error: "Valeur invalide" });
  appState.seuil = s;
  res.json({ ok: true, seuil: s });
});

// ── API commune : lire les données ────────────────────────────────────────────
app.get("/api/data", requireAuth(), (req, res) => {
  res.json({
    data:       appState.data,
    seuil:      appState.seuil,
    lastImport: appState.lastImport,
    importedBy: appState.importedBy,
    role:       req.user.role,
    nom:        req.user.nom,
  });
});

// ── Fichiers statiques (HTML/CSS/JS des dashboards) ───────────────────────────
app.use("/shared", express.static(path.join(__dirname, "public", "shared")));
app.get("/",            (_, res) => res.sendFile(path.join(__dirname, "public", "login.html")));
app.get("/employe",     (_, res) => res.sendFile(path.join(__dirname, "public", "employe", "index.html")));
app.get("/client",      (_, res) => res.sendFile(path.join(__dirname, "public", "client",  "index.html")));

app.listen(PORT, () => {
  console.log(`\n✅ Dashboard décanteur démarré sur http://localhost:${PORT}`);
  console.log(`   → Employés : http://localhost:${PORT}/employe`);
  console.log(`   → Clients  : http://localhost:${PORT}/client\n`);
});
