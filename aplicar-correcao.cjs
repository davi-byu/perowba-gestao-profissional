const fs = require("fs");

const file = "scripts/firebase-service.js";
let source = fs.readFileSync(file, "utf8");
const original = source;

const oldRead = `const canReadCollection = (role, stateKey) => {
  const normalizedRole = String(role || "")
    .trim()
    .toLowerCase();

  const readRoles = {
    products: ["admin", "gerente", "vendedor", "estoquista"],
    customers: ["admin", "gerente", "vendedor"],
    suppliers: ["admin", "gerente", "estoquista"],
    sales: ["admin", "gerente", "vendedor"],
    purchases: ["admin", "gerente", "estoquista", "financeiro"],
    stockMovements: ["admin", "gerente", "estoquista"],
    financialEntries: ["admin", "gerente", "financeiro"],
    cashSessions: ["admin", "gerente", "vendedor", "financeiro"],
    audit: ["admin"]
  };

  const builtInRoles = [
    "admin",
    "gerente",
    "vendedor",
    "estoquista",
    "financeiro"
  ];

  // Cargos personalizados continuam sendo autorizados
  // pelas regras efetivas do Firestore.
  if (!builtInRoles.includes(normalizedRole)) {
    return true;
  }

  // Vendedor consulta produtos e vendas pela Cloud Function.
  if (
    normalizedRole === "vendedor" &&
    ["products", "sales"].includes(stateKey)
  ) {
    return false;
  }

  return (readRoles[stateKey] || []).includes(normalizedRole);
};`;

const newRead = `const canReadCollection = (role, stateKey, profile, permissionConfig) => {
  const normalizedRole = String(role || "").trim().toLowerCase();

  const moduleByCollection = {
    products: "produtos",
    customers: "clientes",
    suppliers: "fornecedores",
    sales: "pdv",
    purchases: "compras",
    stockMovements: "estoque",
    financialEntries: "financeiro",
    cashSessions: "caixa",
    audit: "auditoria"
  };

  const readRoles = {
    products: ["admin", "gerente", "vendedor", "estoquista"],
    customers: ["admin", "gerente", "vendedor"],
    suppliers: ["admin", "gerente", "estoquista"],
    sales: ["admin", "gerente", "vendedor"],
    purchases: ["admin", "gerente", "estoquista", "financeiro"],
    stockMovements: ["admin", "gerente", "estoquista"],
    financialEntries: ["admin", "gerente", "financeiro"],
    cashSessions: ["admin", "gerente", "vendedor", "financeiro"],
    audit: ["admin"]
  };

  if (normalizedRole === "admin") return true;

  // O vendedor recebe produtos e vendas pela Cloud Function.
  if (normalizedRole === "vendedor" && ["products", "sales"].includes(stateKey)) {
    return false;
  }

  const module = moduleByCollection[stateKey];
  if (!module) return false;

  const users = permissionConfig?.users || {};
  const roles = Array.isArray(permissionConfig?.roles) ? permissionConfig.roles : [];

  // Permissão individual tem prioridade, inclusive quando a lista está vazia.
  if (profile?.id && Object.prototype.hasOwnProperty.call(users, profile.id)) {
    const permissions = Array.isArray(users[profile.id]?.permissions)
      ? users[profile.id].permissions
      : [];
    return permissions.includes(module);
  }

  // Depois, verifica as permissões configuradas para o cargo.
  const configuredRole = roles.find(
    item => String(item?.id || "").trim().toLowerCase() === normalizedRole
  );

  if (configuredRole) {
    const permissions = Array.isArray(configuredRole.permissions)
      ? configuredRole.permissions
      : [];
    return permissions.includes(module);
  }

  // Sem configuração individual ou do cargo, aplica as regras padrão.
  return (readRoles[stateKey] || []).includes(normalizedRole);
};`;

if (!source.includes(oldRead)) {
  throw new Error("Não encontrei o bloco original canReadCollection. Nenhuma alteração foi feita.");
}
source = source.replace(oldRead, newRead);

const oldConfig = `    const roles = Array.isArray(data.roles) ? data.roles : [];
    const users = data.users && typeof data.users === "object" ? data.users : {};`;

const newConfig = `    const roles = Array.isArray(data.roles)
      ? data.roles
      : Object.entries(data.rolePermissions || {}).map(([id, permissions]) => ({
          id,
          permissions: Array.isArray(permissions) ? permissions : []
        }));
    const users = data.users && typeof data.users === "object"
      ? data.users
      : Object.fromEntries(
          Object.entries(data.userPermissions || {}).map(([uid, permissions]) => [
            uid,
            { permissions: Array.isArray(permissions) ? permissions : [] }
          ])
        );`;

if (!source.includes(oldConfig)) {
  throw new Error("Não encontrei o trecho de loadPermissionConfig. Nenhuma alteração foi gravada.");
}
source = source.replace(oldConfig, newConfig);

const oldCollections = `    const permittedCollections =
      Object.entries(
        COLLECTION_MAP
      )
        .filter(
          ([stateKey]) =>
            canReadCollection(
              role,
              stateKey
            )
        );`;

const newCollections = `    // Carrega as permissões antes de decidir quais coleções consultar.
    // A prioridade segue as regras do Firestore: usuário > cargo > padrão.
    const permissionConfig = await this.loadPermissionConfig();

    const permittedCollections =
      Object.entries(
        COLLECTION_MAP
      )
        .filter(
          ([stateKey]) =>
            canReadCollection(
              role,
              stateKey,
              profile,
              permissionConfig
            )
        );`;

if (!source.includes(oldCollections)) {
  throw new Error("Não encontrei o bloco permittedCollections. Nenhuma alteração foi gravada.");
}
source = source.replace(oldCollections, newCollections);

if (source === original) {
  throw new Error("Nenhuma alteração foi aplicada.");
}

fs.writeFileSync(file, source, "utf8");
console.log("Correções aplicadas com sucesso em " + file);
