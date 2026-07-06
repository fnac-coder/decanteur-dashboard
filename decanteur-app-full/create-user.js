/**
 * Utilitaire de gestion des utilisateurs
 * Utilisation :
 *   node create-user.js add <login> <motdepasse> <role>   → ajouter un utilisateur
 *   node create-user.js list                              → lister les utilisateurs
 *   node create-user.js remove <login>                    → supprimer un utilisateur
 *
 * Exemples :
 *   node create-user.js add jean.dupont MonMotDePasse123 employe
 *   node create-user.js add client.abc MotDePasseClient client
 *   node create-user.js list
 */

const bcrypt = require("bcryptjs");
const fs     = require("fs");
const path   = require("path");

const USERS_FILE = path.join(__dirname, "config", "users.json");

function loadUsers() {
  return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), "utf8");
}

const [,, action, ...args] = process.argv;

if (action === "add") {
  const [login, mdp, role] = args;
  if (!login || !mdp || !["employe","client"].includes(role)) {
    console.error("Usage : node create-user.js add <login> <motdepasse> <employe|client>");
    process.exit(1);
  }
  const users = loadUsers();
  if (users.find(u => u.login === login)) {
    console.error(`Utilisateur "${login}" existe déjà.`);
    process.exit(1);
  }
  const hash = bcrypt.hashSync(mdp, 10);
  const newUser = {
    id: Math.max(0, ...users.map(u => u.id)) + 1,
    nom: login,
    login,
    motdepasse_hash: hash,
    role,
    actif: true
  };
  users.push(newUser);
  saveUsers(users);
  console.log(`✅ Utilisateur "${login}" (${role}) créé avec succès.`);

} else if (action === "list") {
  const users = loadUsers();
  console.log("\nUtilisateurs enregistrés :");
  console.log("─".repeat(50));
  users.forEach(u => {
    console.log(`  ${u.actif ? "✓" : "✗"} [${u.role.padEnd(7)}] ${u.login} (${u.nom})`);
  });
  console.log("─".repeat(50));

} else if (action === "remove") {
  const [login] = args;
  const users = loadUsers();
  const idx = users.findIndex(u => u.login === login);
  if (idx === -1) { console.error(`Utilisateur "${login}" introuvable.`); process.exit(1); }
  users.splice(idx, 1);
  saveUsers(users);
  console.log(`✅ Utilisateur "${login}" supprimé.`);

} else {
  console.log("Commandes disponibles :");
  console.log("  node create-user.js add <login> <motdepasse> <employe|client>");
  console.log("  node create-user.js list");
  console.log("  node create-user.js remove <login>");
}
