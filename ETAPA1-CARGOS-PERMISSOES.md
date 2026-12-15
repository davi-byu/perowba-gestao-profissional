# Etapa 1 — Interface de cargos e permissões

Esta versão prepara a interface administrativa para cargos personalizados e ajustes individuais.

## O que foi incluído
- Cadastro e exclusão de cargos personalizados.
- Seleção de módulos permitidos para cada cargo.
- Painel individual por funcionário para selecionar o cargo e ajustar permissões específicas.
- Registro das alterações no histórico de auditoria local do aplicativo.
- Controle de navegação por permissões para cargos personalizados e ajustes individuais.
- Preservação dos cinco cargos existentes: Administrador, Gerente, Vendedor, Estoquista e Financeiro.

## Importante — etapa Firebase ainda pendente
Conforme combinado, esta entrega é somente a preparação da pasta/código do aplicativo. As configurações de cargos e ajustes individuais ficam armazenadas no navegador (`localStorage`) nesta etapa. Portanto, ainda não são compartilhadas entre dispositivos/funcionários e não devem ser consideradas uma barreira de segurança.

Ainda será necessário, na próxima etapa:
1. Persistir cargos e permissões em documentos do Firestore por empresa.
2. Carregar a permissão efetiva do funcionário a partir do perfil autenticado.
3. Atualizar Cloud Functions para reconhecer cargos personalizados e validar permissões no servidor.
4. Atualizar `firebase/firestore.rules` para aplicar as permissões no banco de dados.
5. Atualizar criação/edição de usuários para atribuir cargos personalizados com segurança.
6. Testar acesso cruzado entre empresas e revogação de permissões.

Até a conclusão dessa etapa, não use a interface local de permissões como controle de segurança de produção. As permissões dos cinco cargos antigos continuam com o comportamento anterior.
