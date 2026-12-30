# SinceMark

**Veja o que mudou no seu projeto desde que você pediu ajuda ao Claude Code.**

[English](README.md) · [Licença MIT](LICENSE)

Você já ajustou o preço no carrinho e ainda não fez commit. Depois pede ao Claude para corrigir a quantidade dos itens no mesmo arquivo. O SinceMark usa como referência o conteúdo que estava no disco quando você criou a marca. Assim, o ajuste anterior de preço já faz parte do ponto de partida.

## Teste em um minuto

Com Node.js 20 ou superior e Git 2.30 ou superior, abra o terminal na pasta extraída e execute o comando abaixo.

```sh
node examples/demo.mjs
```

Abra o arquivo `review.html`. A demonstração cria um projeto temporário com três mudanças, gera o relatório e remove o projeto de teste. Nenhuma chave de API é necessária.

## Use no Claude Code

Guarde a pasta do SinceMark fora do projeto que você quer analisar. Abra o terminal no projeto e substitua o caminho do exemplo pela pasta do SinceMark.

```powershell
claude --plugin-dir "C:\Ferramentas\sincemark"
```

1. Antes de pedir a mudança, digite `/sincemark:start carrinho`.
2. Peça a alteração normalmente. Salve os arquivos.
3. Digite `/sincemark:review carrinho`. Primeiro aparecem os nomes e as contagens. A leitura do conteúdo no chat depende da sua aprovação.
4. Quando terminar, use `/sincemark:forget carrinho` para apagar a marca local. Os arquivos do projeto ficam como estão.

Use um nome com até 64 letras sem acento, números, pontos, traços ou sublinhados. Comece com letra ou número. Sem nome, a marca se chama `default`.

## Gere um relatório fora do chat

Para usar diretamente pelo PowerShell, abra a pasta do seu projeto Git no terminal. Ajuste o caminho e execute cada etapa no momento indicado.

```powershell
$sm = "C:\Ferramentas\sincemark\bin\sincemark.mjs"
node $sm start carrinho
# Faça suas alterações e salve os arquivos.
node $sm status carrinho
node $sm report carrinho --output ..\revisao.html
node $sm diff carrinho --output ..\mudancas.patch
node $sm forget carrinho
```

Use a mesma marca no terminal e no Claude Code. Se já criou a marca no Claude, comece pelo comando de status. Os arquivos de saída precisam ter nomes disponíveis.

## Cuidados

- A comparação inclui mudanças de qualquer pessoa ou programa no intervalo. Ela não identifica quem alterou o código.
- As marcas ficam compactadas e sem criptografia na pasta de metadados do Git, em `sincemark-v1/`. Use em projetos confiáveis e evite editar durante a leitura.
- O programa inclui arquivos rastreados e arquivos novos que o Git não ignora. Ignora links simbólicos, nomes comuns de segredo e arquivos maiores que 2 MiB. O limite da leitura é de 32 MiB e 20 mil caminhos. Veja [todos os limites](README.md#storage-and-limits).
- Relatórios e patches podem incluir informações privadas. Confira antes de compartilhar. A ferramenta não desfaz edições automaticamente nem substitui um backup.

Execute `node --test` na pasta do SinceMark para conferir os testes locais.
