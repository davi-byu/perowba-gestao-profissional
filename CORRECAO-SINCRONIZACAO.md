# Perowba Gestão — correção de sincronização

## O que foi ajustado

- A sincronização direta agora respeita os perfis definidos nas regras atuais do Firestore para cada coleção.
- As coleções `movimentacoesEstoque` e `auditoria`, cujas regras permitem criação mas não atualização, não tentam mais regravar documentos existentes com `set(..., { merge: true })`.
- Falhas de lote registram no console o perfil, a empresa, os caminhos envolvidos e o código do erro, sem ampliar permissões.
- O salvamento de produto não restaura uma cópia antiga do estado local se outra alteração tiver ocorrido enquanto a gravação aguardava resposta.
- A fila de sincronização existente foi mantida.

## Arquivos alterados

- `scripts/firebase-service.js`
- `scripts/app.js`

## Regras e dados

- `firebase/firestore.rules` não foi alterado.
- Nenhuma migração de dados foi executada.
- Nenhuma operação de exclusão foi adicionada.

## Aplicação

Substitua os dois arquivos alterados no projeto atual, mantendo o restante da pasta. Faça backup da versão atual antes da substituição. Como os arquivos são servidos pelo site, publique a atualização do Hosting/site após testar em ambiente local. Não é necessário executar `firebase deploy --only firestore:rules` para esta alteração.

## Testes realizados nesta entrega

- Verificação sintática de todos os arquivos JavaScript do projeto (excluindo dependências `node_modules`): aprovada.

Os testes de integração com o Firestore real ainda precisam ser feitos na conta/projeto do usuário, pois dependem da autenticação, dos dados e das regras ativas no ambiente publicado.
