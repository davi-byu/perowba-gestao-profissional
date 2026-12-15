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
// MAPA DAS COLEÇÕES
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
// COLEÇÕES QUE PODEM SER SINCRONIZADAS DIRETAMENTE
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
// PERMISSÕES DE LEITURA POR FUNÇÃO
// Deve permanecer em conformidade com firestore.rules
// =========================================================

const canReadCollection = (role, stateKey) => {

  const normalizedRole =
    String(role || "")
      .trim()
      .toLowerCase();


  // Vendedor recebe produtos e vendas pela Cloud Function segura.
  if (
    normalizedRole === "vendedor" &&
    [
      "products",
      "sales"
    ].includes(stateKey)
  ) {
    return false;
  }


  // Somente administrador pode consultar auditoria.
  if (stateKey === "audit") {

    return normalizedRole === "admin";
  }


  // Compras.
  if (stateKey === "purchases") {

    return [
      "admin",
      "gerente",
      "estoquista",
      "financeiro"
    ].includes(
      normalizedRole
    );
  }


  // Financeiro.
  if (stateKey === "financialEntries") {

    return [
      "admin",
      "gerente",
      "financeiro"
    ].includes(
      normalizedRole
    );
  }


  // As demais coleções possuem leitura para usuários
  // ativos pertencentes à mesma empresa.
  return true;
};


// Permissões de escrita espelhadas de firebase/firestore.rules.
// Evita que alterações locais de coleções não autorizadas pelo perfil
// contaminem um lote e façam operações válidas falharem em conjunto.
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
    // A regra permite criar auditoria para qualquer usuário ativo
    // da empresa, mas não permite atualizar ou excluir eventos existentes.
    audit: ["admin", "gerente", "vendedor", "estoquista", "financeiro"]
  };

  return (writeRoles[stateKey] || []).includes(normalizedRole);
};

// Estas coleções são append-only nas regras atuais do Firestore.
// Um evento já existente nunca deve ser regravado com set(merge:true).
const CREATE_ONLY_SYNC_KEYS = new Set([
  "stockMovements",
  "audit"
]);


// =========================================================
// FUNÇÕES AUXILIARES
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
    // O site publicado nunca será conectado aos emuladores.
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
  // AUTENTICAÇÃO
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
  // PERFIL DO USUÁRIO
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
        `Falha ao carregar perfil do usuário: ${error.message}`
      );
    }


    if (!snapshot.exists()) {

      throw new Error(
        "Seu usuário existe no Authentication, mas ainda não possui perfil no Firestore."
      );
    }


    const data =
      snapshot.data();


    if (
      data.active !== true
    ) {

      throw new Error(
        "Este usuário está desativado."
      );
    }


    const profile = {

      id:
        uid,

      name:
        data.name ||
        data.nome ||
        "Usuário",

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
        "O perfil não possui companyId."
      );
    }


    this.profile =
      profile;

    this.companyId =
      profile.companyId;


    return profile;
  }


  // =========================================================
  // CARGOS E PERMISSÕES DA EMPRESA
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
    // indexado exigido pelas regras de segurança da Etapa 3.
    if (this.profile?.role === "admin" && (!data.rolePermissions || !data.userPermissions)) {
      await this.savePermissionConfig({ roles, users });
    }
    return { roles, users };
  }

  async savePermissionConfig(config) {
    if (!this.companyId || !this.profile || this.profile.role !== "admin") {
      throw new Error("Somente o administrador pode salvar cargos e permissões.");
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
        "Empresa do usuário não identificada."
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
        `A empresa ${this.companyId} ainda não foi criada no Firestore.`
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
    // DEFINIR COLEÇÕES PERMITIDAS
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
      "Coleções que serão carregadas:",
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
    // CARREGAR COLEÇÕES UMA POR UMA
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
    // CARREGAR USUÁRIOS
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
                  "Usuário",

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
          `OK: usuarios (${state.users.length} usuários)`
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
      "PEROWBA - CARREGAMENTO CONCLUÍDO"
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
  // SINCRONIZAÇÃO COM FIRESTORE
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

    // Congela o estado desta solicitação. Sem a cópia, uma alteração
    // posterior na tela poderia modificar os dados ainda aguardando a fila.
    const stateSnapshot = clone(state);

    const syncOperation = this.syncChain.then(
      () =>
        this.#syncStateNow(
          stateSnapshot,
          currentUser
        )
    );

    // Mantém a fila disponível para as próximas gravações, mas devolve
    // a rejeição ao chamador atual para que a interface não informe sucesso.
    this.syncChain = syncOperation.catch(error => {
      try {
        this.errorHandler(error);
      } catch (handlerError) {
        console.error(
          "Erro ao tratar falha de sincronização:",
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
    // CONFIGURAÇÕES DA EMPRESA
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
    // COLEÇÕES SINCRONIZÁVEIS
    // =======================================================

    for (const stateKey of DIRECT_SYNC_KEYS) {

      // Nunca inclua no lote uma coleção que as regras não autorizam
      // este perfil a gravar. Operações específicas (ex.: vendas e
      // movimentações protegidas) continuam usando Cloud Functions.
      if (!canWriteCollection(role, stateKey)) {
        continue;
      }

      const firestoreName = COLLECTION_MAP[stateKey];
      const previous = this.snapshots[stateKey] || new Map();

      for (const item of state[stateKey] || []) {
        if (!item?.id) continue;

        const previousItem = previous.get(item.id);
        if (stable(item) === stable(previousItem)) continue;

        // As regras de estoque e auditoria autorizam CREATE, não UPDATE.
        // Não tente regravar documentos existentes nessas coleções.
        if (CREATE_ONLY_SYNC_KEYS.has(stateKey) && previousItem) {
          console.warn(
            `[Perowba Sync] Alteração ignorada em coleção somente de criação: ${stateKey}/${item.id}`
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
        // O commit em lote é atômico: uma única permissão recusada
        // cancela todas as gravações. Registre os caminhos envolvidos
        // para facilitar o diagnóstico sem abrir as regras de segurança.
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
  // USUÁRIOS DA EMPRESA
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
        "A imagem deve ter no máximo 5 MB."
      );
    }


    if (!this.companyId) {

      throw new Error(
        "Empresa não identificada para enviar a imagem."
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