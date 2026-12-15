# Perowba Gestão — Atualização consolidada

Esta versão reúne as quatro melhorias solicitadas:

## 1. Leitor contínuo no PDV
- A câmera permanece aberta após reconhecer um produto.
- O item é adicionado ao carrinho e o painel do carrinho é atualizado sem reconstruir a tela do PDV.
- O mesmo código não é adicionado repetidamente enquanto continuar diante da câmera. Para escanear novamente o mesmo produto, retire o código do campo de visão e apresente-o novamente.
- A câmera pode ser fechada manualmente.

## 2. Variações de produtos
- O cadastro e a edição permitem ativar variações por cor/modelo.
- Cada variação possui nome, código de barras e estoque próprios.
- O sistema calcula o estoque total do produto somando as variações.
- O controle por cor/modelo é mutuamente exclusivo ao controle por tamanho.
- Para manter compatibilidade com as rotinas existentes de vendas, compras e movimentações do Firestore, as variações usam a estrutura de itens `sizes` já suportada pelo projeto; o campo `variationType: "Cor"` identifica a apresentação como cor/modelo.
- Se não for informado um código para uma variação, o sistema gera um código derivado do código principal do produto.

## 3. Pesquisa no módulo Estoque
- Pesquisa por nome, SKU ou código de barras.
- Leitura pela câmera para localizar o produto.
- A posição do estoque exibe as quantidades por variação quando houver variações ou tamanhos.

## 4. Consulta rápida no PDV
- Nova área “Consultar estoque” dentro do PDV.
- Consulta por nome, SKU ou código de barras digitado.
- Consulta pela câmera.
- Exibe preço, código, estoque total e saldo individual das variações.
- A consulta não adiciona o produto ao carrinho.

## Publicação e testes
- Os arquivos JavaScript foram verificados com `node --check`.
- Esta atualização não foi publicada no Firebase.
- Teste o leitor em um endereço HTTPS e permita o acesso à câmera no navegador.
- Antes de publicar em produção, faça uma cópia de segurança dos dados e teste cadastro/edição de variações, venda, cancelamento, entrada e saída de estoque no ambiente utilizado pela empresa.
