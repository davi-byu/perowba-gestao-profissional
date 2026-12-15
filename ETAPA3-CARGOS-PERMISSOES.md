# Perowba Gestão — Etapa 3: cargos e permissões

Esta etapa integra a configuração de cargos/permissões do Firestore com a interface e com as Cloud Functions.

## O que foi alterado

- Cargos personalizados continuam sendo armazenados em `empresas/{companyId}/permissoes/config`.
- O documento também grava os índices `rolePermissions` e `userPermissions`, usados pelas regras de segurança.
- Perfis de funcionários podem receber cargo personalizado pelo callable `alterarCargoUsuario` (somente administrador; não permite alterar o próprio cargo).
- Permissões individuais e permissões do cargo são carregadas pelo servidor para autorizar operações nas Cloud Functions.
- Operações de venda, estoque, compras, usuários e integrações passaram a verificar o módulo de permissão correspondente; ações administrativas sensíveis continuam exclusivas do administrador.
- As regras do Firestore verificam permissões por módulo e mantêm compatibilidade de fallback com os cargos antigos quando a configuração ainda não foi criada/migrada.
- Documentos de configuração criados na Etapa 2 são migrados para os índices de segurança quando o administrador carrega a configuração.

## Estrutura do documento de permissões

`empresas/{companyId}/permissoes/config`

- `roles`: lista de cargos personalizados (`id`, `name`, `permissions`).
- `users`: lista de exceções individuais (`uid: { permissions: [...] }`).
- `rolePermissions`: mapa de `cargoId` para lista de módulos autorizados.
- `userPermissions`: mapa de `uid` para lista de módulos autorizados.

## Antes de publicar

1. Não faça deploy diretamente em produção sem testar as regras e as funções no Firebase Emulator Suite.
2. Faça backup do Firestore e confirme que existe pelo menos um perfil `admin` ativo.
3. Teste login com cada cargo antigo e com um cargo personalizado.
4. Teste permissões negadas tanto pela interface quanto chamando as operações diretamente.
5. Só depois publique regras e funções e valide no ambiente real.

## Limite de validação desta entrega

Os arquivos JavaScript foram verificados com `node --check` e o ZIP foi validado quanto à integridade. A compilação das regras do Firestore e os testes de integração ainda precisam ser executados no Firebase Emulator Suite/ambiente Firebase, pois isso exige o projeto e a configuração de Firebase do proprietário. Nenhum deploy foi realizado.
