import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";

import {
  getAuth,
  connectAuthEmulator,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";

import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  writeBatch,
  setDoc
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

import {
  getFunctions,
  connectFunctionsEmulator,
  httpsCallable
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-functions.js";

import {
  getStorage,
  connectStorageEmulator,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-storage.js";

import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app-check.js";


// =========================================================
// MAPA DAS COLEÃ‡Ã•ES
// =========================================================

const COLLECTION_MAP = {
  products: "produtos",
  customers: "clientes",
  suppliers: "fornecedores",
  sales: "vendas",
  purchases: "compras",
  stockMovements: "movimentacoesEstoque",
  financialEntries: "financeiro",
  cashSessions: "caixas",
  audit: "auditoria"
};


// =========================================================
// COLEÃ‡Ã•ES QUE PODEM SER SINCRONIZADAS DIRETAMENTE
// =========================================================

const DIRECT_SYNC_KEYS = [
  "products",
  "customers",
  "suppliers",
  "stockMovements",
  "financialEntries",
  "cashSessions",
  "audit"
];


// =========================================================
// PERMISSÃ•ES DE LEITURA POR FUNÃ‡ÃƒO
// Deve permanecer em conformidade com firestore.rules
// =========================================================

const canReadCollection = (role, stateKey) => {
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
};


// PermissÃµes de escrita espelhadas de firebase/firestore.rules.
// Evita que alteraÃ§Ãµes locais de coleÃ§Ãµes nÃ£o autorizadas pelo perfil
// contaminem um lote e faÃ§am operaÃ§Ãµes vÃ¡lidas falharem em conjunto.
const canWriteCollection = (role, stateKey) => {

  const normalizedRole =
    String(role || "")
      .trim()
      .toLowerCase();

  const writeRoles = {
    products: ["admin", "gerente", "estoquista"],
    customers: ["admin", "gerente", "vendedor"],
    suppliers: ["admin", "gerente", "estoquista"],
    stockMovements: ["admin", "gerente", "estoquista"],
    financialEntries: ["admin", "gerente", "financeiro"],
    cashSessions: ["admin", "gerente", "vendedor", "financeiro"],
    // A regra permite criar auditoria para qualquer usuÃ¡rio ativo
    // da empresa, mas nÃ£o permite atualizar ou excluir eventos existentes.
    audit: ["admin", "gerente", "vendedor", "estoquista", "financeiro"]
  };

  return (writeRoles[stateKey] || []).includes(normalizedRole);
};

// Estas coleÃ§Ãµes sÃ£o append-only nas regras atuais do Firestore.
// Um evento jÃ¡ existente nunca deve ser regravado com set(merge:true).
const CREATE_ONLY_SYNC_KEYS = new Set([
  "stockMovements",
  "audit"
]);


// =========================================================
// FUNÃ‡Ã•ES AUXILIARES
// =========================================================

const clone = value =>
  JSON.parse(
    JSON.stringify(
      value
    )
  );


const stable = value =>
  JSON.stringify(
    value ?? null
  );


// =========================================================
// FIREBASE SERVICE
// =========================================================

export class FirebaseService {

  constructor(settings) {

    this.enabled =
      Boolean(
        settings?.enabled
      );

    this.settings =
      settings;

    this.companyId =
      null;

    this.profile =
      null;

    this.snapshots =
      {};

    this.syncChain =
      Promise.resolve();

    this.errorHandler =
      console.error;


    if (!this.enabled) {

      return;
    }


    // =======================================================
    // FIREBASE APP
    // =======================================================

    this.app =
      initializeApp(
        settings.firebaseConfig
      );


    // =======================================================
    // AUTHENTICATION
    // =======================================================

    this.auth =
      getAuth(
        this.app
      );


    // =======================================================
    // FIRESTORE
    // =======================================================

    this.db =
      getFirestore(
        this.app
      );


    // =======================================================
    // CLOUD FUNCTIONS
    // =======================================================

    this.functions =
      getFunctions(
        this.app,
        settings.region ||
          "southamerica-east1"
      );


    // =======================================================
    // STORAGE
    // =======================================================

    this.storage =
      getStorage(
        this.app
      );


    // =======================================================
    // EMULADORES FIREBASE (SOMENTE DESENVOLVIMENTO LOCAL)
    // O site publicado nunca serÃ¡ conectado aos emuladores.
    // =======================================================

    const isLocalDevelopment =
      typeof window !== "undefined" &&
      ["localhost", "127.0.0.1"].includes(
        window.location.hostname
      );

    if (isLocalDevelopment) {
      connectAuthEmulator(
        this.auth,
        "http://127.0.0.1:9099",
        { disableWarnings: true }
      );

      connectFirestoreEmulator(
        this.db,
        "127.0.0.1",
        8080
      );

      connectFunctionsEmulator(
        this.functions,
        "127.0.0.1",
        5001
      );

      connectStorageEmulator(
        this.storage,
        "127.0.0.1",
        9199
      );

      console.info(
        "PEROWBA: conectado aos emuladores locais do Firebase."
      );
    }


    // =======================================================
    // APP CHECK
    // =======================================================

    if (
      settings.appCheckSiteKey
    ) {

      initializeAppCheck(
        this.app,
        {
          provider:
            new ReCaptchaEnterpriseProvider(
              settings.appCheckSiteKey
            ),

          isTokenAutoRefreshEnabled:
            true
        }
      );
    }
  }


  // =========================================================
  // TRATAMENTO DE ERROS
  // =========================================================

  setErrorHandler(handler) {

    this.errorHandler =
      typeof handler === "function"
        ? handler
        : console.error;
  }


  // =========================================================
  // AUTENTICAÃ‡ÃƒO
  // =========================================================

  onAuth(callback) {

    if (!this.enabled) {

      return () => {};
    }


    return onAuthStateChanged(
      this.auth,
      callback
    );
  }


  async signIn(
    email,
    password
  ) {

    return signInWithEmailAndPassword(
      this.auth,
      email,
      password
    );
  }


  async createAccount(
    email,
    password
  ) {

    return createUserWithEmailAndPassword(
      this.auth,
      email,
      password
    );
  }


  async signOut() {

    return firebaseSignOut(
      this.auth
    );
  }


  async resetPassword(
    email
  ) {

    return sendPasswordResetEmail(
      this.auth,
      email
    );
  }


  // =========================================================
  // PERFIL DO USUÃRIO
  // =========================================================

  async loadProfile(uid) {

    let snapshot;


    try {

      snapshot =
        await getDoc(
          doc(
            this.db,
            "usuarios",
            uid
          )
        );

    } catch (error) {

      console.error(
        `ERRO FIRESTORE EM: usuarios/${uid}`,
        error
      );


      throw new Error(
        `Falha ao carregar perfil do usuÃ¡rio: ${error.message}`
      );
    }


    if (!snapshot.exists()) {

      throw new Error(
        "Seu usuÃ¡rio existe no Authentication, mas ainda nÃ£o possui perfil no Firestore."
      );
    }


    const data =
      snapshot.data();


    if (
      data.active !== true
    ) {

      throw new Error(
        "Este usuÃ¡rio estÃ¡ desativado."
      );
    }


    const profile = {

      id:
        uid,

      name:
        data.name ||
        data.nome ||
        "UsuÃ¡rio",

      email:
        data.email ||
        this.auth.currentUser?.email ||
        "",

      role:
        String(
          data.role ||
          data.funcao ||
          "vendedor"
        )
          .trim()
          .toLowerCase(),

      active:
        data.active === true,

      companyId:
        data.companyId
    };


    if (!profile.companyId) {

      throw new Error(
        "O perfil nÃ£o possui companyId."
      );
    }


    this.profile =
      profile;

    this.companyId =
      profile.companyId;


    return profile;
  }


  // =========================================================
  // CARGOS E PERMISSÃ•ES DA EMPRESA
  // =========================================================

  async loadPermissionConfig() {
    if (!this.companyId) return { roles: [], users: {} };
    const snapshot = await getDoc(doc(this.db, "empresas", this.companyId, "permissoes", "config"));
    if (!snapshot.exists()) return { roles: [], users: {} };
    const data = snapshot.data() || {};
    const roles = Array.isArray(data.roles) ? data.roles : [];
    const users = data.users && typeof data.users === "object" ? data.users : {};
    const rolePermissions = Object.fromEntries(roles.map(role => [
      String(role.id), Array.isArray(role.permissions) ? role.permissions.filter(value => typeof value === "string") : []
    ]));
    const userPermissions = Object.fromEntries(Object.entries(users).map(([uid, value]) => [
      uid, Array.isArray(value?.permissions) ? value.permissions.filter(permission => typeof permission === "string") : []
    ]));
    // Migra automaticamente documentos criados na Etapa 2 para o formato
    // indexado exigido pelas regras de seguranÃ§a da Etapa 3.
    if (this.profile?.role === "admin" && (!data.rolePermissions || !data.userPermissions)) {
      await this.savePermissionConfig({ roles, users });
    }
    return { roles, users };
  }

  async savePermissionConfig(config) {
    if (!this.companyId || !this.profile || this.profile.role !== "admin") {
      throw new Error("Somente o administrador pode salvar cargos e permissÃµes.");
    }
    const roles = Array.isArray(config?.roles) ? config.roles : [];
    const users = config?.users && typeof config.users === "object" ? config.users : {};
    const rolePermissions = Object.fromEntries(roles.map(role => [
      String(role.id), Array.isArray(role.permissions) ? role.permissions.filter(value => typeof value === "string") : []
    ]));
    const userPermissions = Object.fromEntries(Object.entries(users).map(([uid, value]) => [
      uid, Array.isArray(value?.permissions) ? value.permissions.filter(permission => typeof permission === "string") : []
    ]));
    const safeConfig = {
      roles,
      users,
      rolePermissions,
      userPermissions,
      updatedAt: new Date().toISOString(),
      updatedBy: this.profile.id
    };
    await setDoc(doc(this.db, "empresas", this.companyId, "permissoes", "config"), safeConfig);
    return safeConfig;
  }


  // =========================================================
  // CARREGAR DADOS DA EMPRESA
  // =========================================================

  async loadCompanyState(
    profile = this.profile
  ) {

    if (!profile?.companyId) {

      throw new Error(
        "Empresa do usuÃ¡rio nÃ£o identificada."
      );
    }


    this.profile =
      profile;

    this.companyId =
      profile.companyId;


    const role =
      String(
        profile.role || ""
      )
        .trim()
        .toLowerCase();


    console.log(
      "======================================="
    );

    console.log(
      "PEROWBA - INICIANDO CARREGAMENTO"
    );

    console.log(
      "Perfil autenticado:",
      {
        uid:
          profile.id,

        email:
          profile.email,

        role,

        companyId:
          this.companyId
      }
    );


    // =======================================================
    // CARREGAR EMPRESA
    // =======================================================

    const companyPath =
      `empresas/${this.companyId}`;


    const companyRef =
      doc(
        this.db,
        "empresas",
        this.companyId
      );


    let companySnapshot;


    try {

      console.log(
        `Carregando: ${companyPath}`
      );


      companySnapshot =
        await getDoc(
          companyRef
        );


      console.log(
        `OK: ${companyPath}`
      );

    } catch (error) {

      console.error(
        `ERRO FIRESTORE EM: ${companyPath}`,
        error
      );


      throw new Error(
        `Falha ao carregar empresa "${this.companyId}": ${error.message}`
      );
    }


    if (!companySnapshot.exists()) {

      throw new Error(
        `A empresa ${this.companyId} ainda nÃ£o foi criada no Firestore.`
      );
    }


    const companyData =
      companySnapshot.data();


    // =======================================================
    // ESTADO INICIAL DA EMPRESA
    // =======================================================

    const state = {

      settings: {

        companyName:
          companyData.companyName ||
          companyData.nome ||
          "Perowba Sports",

        cnpj:
          companyData.cnpj ||
          "",

        phone:
          companyData.phone ||
          companyData.telefone ||
          "",

        city:
          companyData.city ||
          companyData.cidade ||
          "",

        allowNegativeStock:
          companyData.allowNegativeStock ??
          companyData.permitirEstoqueNegativo ??
          false,

        currency:
          companyData.currency ||
          "BRL"
      },

      users: [],

      cart: []
    };


    // =======================================================
    // DEFINIR COLEÃ‡Ã•ES PERMITIDAS
    // =======================================================

    const permittedCollections =
      Object.entries(
        COLLECTION_MAP
      )
        .filter(
          ([stateKey]) =>
            canReadCollection(
              role,
              stateKey
            )
        );


    console.log(
      "ColeÃ§Ãµes que serÃ£o carregadas:",
      permittedCollections.map(
        (
          [
            stateKey,
            firestoreName
          ]
        ) => ({
          stateKey,
          firestoreName
        })
      )
    );


    // =======================================================
    // CARREGAR COLEÃ‡Ã•ES UMA POR UMA
    // =======================================================

    const entries =
      [];


    for (
      const [
        stateKey,
        firestoreName
      ] of permittedCollections
    ) {

      const path =
        `empresas/${this.companyId}/${firestoreName}`;


      try {

        console.log(
          `Carregando: ${path}`
        );


        const snapshot =
          await getDocs(
            collection(
              this.db,
              "empresas",
              this.companyId,
              firestoreName
            )
          );


        const rows =
          snapshot.docs.map(
            item => ({
              id:
                item.id,

              ...item.data()
            })
          );


        rows.sort(
          (a, b) =>
            String(
              b.createdAt ||
              b.updatedAt ||
              ""
            ).localeCompare(
              String(
                a.createdAt ||
                a.updatedAt ||
                ""
              )
            )
        );


        console.log(
          `OK: ${path} (${rows.length} documentos)`
        );


        entries.push(
          [
            stateKey,
            rows
          ]
        );

      } catch (error) {

        console.error(
          `ERRO FIRESTORE EM: ${path}`,
          error
        );


        throw new Error(
          `Falha ao carregar "${firestoreName}": ${error.message}`
        );
      }
    }


    // =======================================================
    // INSERIR RESULTADOS NO ESTADO
    // =======================================================

    for (
      const [
        key,
        rows
      ] of entries
    ) {

      state[key] =
        rows;
    }


    // =======================================================
    // DADOS PROTEGIDOS DO VENDEDOR
    // =======================================================

    if (
      role === "vendedor"
    ) {

      console.log(
        "Carregando produtos e vendas protegidos..."
      );


      const sellerData =
        await this.call(
          "carregarDadosVendedor",
          {}
        );


      state.products =
        Array.isArray(
          sellerData?.products
        )
          ? sellerData.products
          : [];


      state.sales =
        Array.isArray(
          sellerData?.sales
        )
          ? sellerData.sales
          : [];


      console.log(
        "Dados protegidos carregados:",
        {
          products:
            state.products.length,

          sales:
            state.sales.length
        }
      );
    }


    // =======================================================
    // CARREGAR USUÃRIOS
    // SOMENTE ADMIN
    // =======================================================

    if (
      ["admin", "gerente"].includes(role)
    ) {

      try {

        console.log(
          "Carregando: usuarios"
        );


        const userQuery =
          query(
            collection(
              this.db,
              "usuarios"
            ),

            where(
              "companyId",
              "==",
              this.companyId
            )
          );


        const userSnapshot =
          await getDocs(
            userQuery
          );


        state.users =
          userSnapshot.docs.map(
            item => {

              const data =
                item.data();


              return {

                id:
                  item.id,

                name:
                  data.name ||
                  data.nome ||
                  "UsuÃ¡rio",

                email:
                  data.email ||
                  "",

                role:
                  data.role ||
                  data.funcao ||
                  "vendedor",

                active:
                  data.active === true
              };
            }
          );


        console.log(
          `OK: usuarios (${state.users.length} usuÃ¡rios)`
        );

      } catch (error) {

        console.error(
          "ERRO FIRESTORE EM: usuarios",
          error
        );


        throw new Error(
          `Falha ao carregar "usuarios": ${error.message}`
        );
      }

    } else {

      state.users =
        [
          profile
        ];
    }


    // =======================================================
    // SALVAR SNAPSHOTS
    // =======================================================

    this.captureSnapshots(
      state
    );


    console.log(
      "PEROWBA - CARREGAMENTO CONCLUÃDO"
    );

    console.log(
      "======================================="
    );


    return state;
  }


  // =========================================================
  // SNAPSHOTS
  // =========================================================

  captureSnapshots(state) {

    this.snapshots.settings =
      clone(
        state.settings ||
        {}
      );


    for (
      const key of
      Object.keys(
        COLLECTION_MAP
      )
    ) {

      this.snapshots[key] =
        new Map(
          (
            state[key] ||
            []
          ).map(
            item => [
              item.id,
              clone(
                item
              )
            ]
          )
        );
    }
  }


  // =========================================================
  // SINCRONIZAÃ‡ÃƒO COM FIRESTORE
  // =========================================================

  syncState(
    state,
    currentUser
  ) {

    if (
      !this.enabled ||
      !this.companyId ||
      !currentUser
    ) {

      return Promise.resolve();
    }

    // Congela o estado desta solicitaÃ§Ã£o. Sem a cÃ³pia, uma alteraÃ§Ã£o
    // posterior na tela poderia modificar os dados ainda aguardando a fila.
    const stateSnapshot = clone(state);

    const syncOperation = this.syncChain.then(
      () =>
        this.#syncStateNow(
          stateSnapshot,
          currentUser
        )
    );

    // MantÃ©m a fila disponÃ­vel para as prÃ³ximas gravaÃ§Ãµes, mas devolve
    // a rejeiÃ§Ã£o ao chamador atual para que a interface nÃ£o informe sucesso.
    this.syncChain = syncOperation.catch(error => {
      try {
        this.errorHandler(error);
      } catch (handlerError) {
        console.error(
          "Erro ao tratar falha de sincronizaÃ§Ã£o:",
          handlerError
        );
      }
    });

    return syncOperation;
  }


  async #syncStateNow(
    state,
    currentUser
  ) {

    const role =
      String(
        currentUser?.role || ""
      )
        .trim()
        .toLowerCase();


    const batch =
      writeBatch(
        this.db
      );


    let operations =
      0;


    const pendingPaths = [];

    // =======================================================
    // CONFIGURAÃ‡Ã•ES DA EMPRESA
    // =======================================================

    if (
      role === "admin" &&
      stable(state.settings) !== stable(this.snapshots.settings)
    ) {
      batch.set(
        doc(this.db, "empresas", this.companyId),
        clone(state.settings),
        { merge: true }
      );

      pendingPaths.push(`empresas/${this.companyId}`);
      operations += 1;
    }

    // =======================================================
    // COLEÃ‡Ã•ES SINCRONIZÃVEIS
    // =======================================================

    for (const stateKey of DIRECT_SYNC_KEYS) {

      // Nunca inclua no lote uma coleÃ§Ã£o que as regras nÃ£o autorizam
      // este perfil a gravar. OperaÃ§Ãµes especÃ­ficas (ex.: vendas e
      // movimentaÃ§Ãµes protegidas) continuam usando Cloud Functions.
      if (!canWriteCollection(role, stateKey)) {
        continue;
      }

      const firestoreName = COLLECTION_MAP[stateKey];
      const previous = this.snapshots[stateKey] || new Map();

      for (const item of state[stateKey] || []) {
        if (!item?.id) continue;

        const previousItem = previous.get(item.id);
        if (stable(item) === stable(previousItem)) continue;

        // As regras de estoque e auditoria autorizam CREATE, nÃ£o UPDATE.
        // NÃ£o tente regravar documentos existentes nessas coleÃ§Ãµes.
        if (CREATE_ONLY_SYNC_KEYS.has(stateKey) && previousItem) {
          console.warn(
            `[Perowba Sync] AlteraÃ§Ã£o ignorada em coleÃ§Ã£o somente de criaÃ§Ã£o: ${stateKey}/${item.id}`
          );
          continue;
        }

        const documentPath = `empresas/${this.companyId}/${firestoreName}/${item.id}`;

        batch.set(
          doc(this.db, "empresas", this.companyId, firestoreName, item.id),
          clone(item),
          { merge: true }
        );

        pendingPaths.push(documentPath);
        operations += 1;
      }
    }

    if (operations > 0) {
      try {
        await batch.commit();
      } catch (error) {
        // O commit em lote Ã© atÃ´mico: uma Ãºnica permissÃ£o recusada
        // cancela todas as gravaÃ§Ãµes. Registre os caminhos envolvidos
        // para facilitar o diagnÃ³stico sem abrir as regras de seguranÃ§a.
        console.error("[Perowba Sync] Falha ao confirmar lote do Firestore", {
          role,
          companyId: this.companyId,
          operationCount: operations,
          paths: pendingPaths,
          code: error?.code || null,
          message: error?.message || String(error)
        });
        throw error;
      }
    }

    this.captureSnapshots(state);
  }


  // =========================================================
  // ATUALIZAR ESTADO
  // =========================================================

  async refreshState() {

    return this.loadCompanyState(
      this.profile
    );
  }


  // =========================================================
  // CLOUD FUNCTIONS
  // =========================================================

  async call(
    name,
    payload
  ) {

    const callable =
      httpsCallable(
        this.functions,
        name
      );


    const result =
      await callable(
        payload
      );


    return result.data;
  }


  // =========================================================
  // CRIAR NOVA EMPRESA
  // =========================================================

  createMyCompany(payload) {

    return this.call(
      "criarMinhaEmpresa",
      payload
    );
  }


  // =========================================================
  // CANCELAR CADASTRO INCOMPLETO
  // =========================================================

  cancelIncompleteRegistration() {

    return this.call(
      "cancelarCadastroIncompleto",
      {}
    );
  }


  // =========================================================
  // VENDAS
  // =========================================================

  finalizeSale(payload) {

    return this.call(
      "finalizarVenda",
      payload
    );
  }


    cancelSale(payload) {

    return this.call(
      "cancelarVenda",
      payload
    );
  }


  importOldSales(sales) {

    return this.call(
      "importarVendasAntigas",
      {
        sales
      }
    );
  }


  // =========================================================
  // ESTOQUE
  // =========================================================

  registerStockMovement(
    payload
  ) {

    return this.call(
      "registrarMovimentacaoEstoque",
      payload
    );
  }


  // =========================================================
  // COMPRAS
  // =========================================================

  receivePurchase(
    payload
  ) {

    return this.call(
      "receberCompra",
      payload
    );
  }


  // =========================================================
  // USUÃRIOS DA EMPRESA
  // =========================================================

  createUser(payload) {

    return this.call(
      "criarUsuario",
      payload
    );
  }


  setUserRole(payload) {
    return this.call("alterarCargoUsuario", payload);
  }

  setUserActive(payload) {

    return this.call(
      "alterarStatusUsuario",
      payload
    );
  }


  // =========================================================
  resetUserPassword(payload) {

    return this.call(
      "redefinirSenhaUsuario",
      payload
    );
  }


  // IMAGENS DOS PRODUTOS
  // =========================================================

  async uploadProductImage(
    file,
    productId
  ) {

    if (!file) {

      return "";
    }


    if (
      !file.type.startsWith(
        "image/"
      )
    ) {

      throw new Error(
        "Selecione um arquivo de imagem."
      );
    }


    if (
      file.size >
      5 * 1024 * 1024
    ) {

      throw new Error(
        "A imagem deve ter no mÃ¡ximo 5 MB."
      );
    }


    if (!this.companyId) {

      throw new Error(
        "Empresa nÃ£o identificada para enviar a imagem."
      );
    }


    const safeName =
      file.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "-"
      );


    const path =
      `empresas/${this.companyId}/produtos/${productId}/${Date.now()}-${safeName}`;


    const fileRef =
      ref(
        this.storage,
        path
      );


    await uploadBytes(
      fileRef,
      file,
      {
        contentType:
          file.type
      }
    );


    return getDownloadURL(
      fileRef
    );
  }
}
