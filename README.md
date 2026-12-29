# Cardápio Digital NFC — Coleta e Arte QR

Site de trabalho de Olnair Gonzaga Pereira, Implantador de Cardápio Digital NFC.

Coleta os dados do comércio, gera a arte do QR Code no tamanho do suporte de acrílico, com download em PNG e compartilhamento. Os comércios salvos ficam no aparelho de quem usa (localStorage), nada é enviado para servidor.

## Como usar
1. Preencher nome do comércio e link do cardápio.
2. Escolher tamanho do suporte e cor.
3. Baixar a arte PNG e imprimir no tamanho do suporte.
4. Colar a etiqueta NFC em branco atrás do cartão e gravar o mesmo link com o aplicativo NFC Tools.
5. Testar encostando o celular e escaneando o QR Code antes de entregar.

## Publicação
Site estático: `index.html` na raiz. No Render, criar Static Site apontando para este repositório, branch `main`, publish directory `.` e sem build command.
