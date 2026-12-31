# Cardápio Digital NFC — Coleta, Arte QR e Vídeo Anúncio

Site de trabalho de Olnair Gonzaga Pereira, Implantador de Cardápio Digital NFC.

Coleta os dados do comércio, gera a arte do QR Code no tamanho do suporte de acrílico, grava a etiqueta NFC direto pelo site (Web NFC) e gera vídeo anúncio da loja a partir de foto, usando o Cloudinary. Os comércios salvos ficam no aparelho de quem usa (localStorage). Fotos e vídeos ficam na conta Cloudinary do dono.

## Como usar
1. Preencher nome do comércio e link do cardápio.
2. Escolher tamanho do suporte e cor.
3. Baixar a arte PNG e imprimir no tamanho do suporte.
4. Colar a etiqueta NFC em branco atrás do cartão e gravar o mesmo link pelo botão Gravar etiqueta NFC (ou pelo NFC Tools). Não bloquear a etiqueta.
5. Testar encostando o celular e escaneando o QR Code antes de entregar.
6. Vídeo anúncio: digitar o PIN, enviar a foto do comércio e gerar o vídeo vertical.

## Publicação no Render
Web service Node (`server.js`, sem dependências), mesma URL de sempre. O backend serve a página e protege as credenciais do Cloudinary.

Variáveis de ambiente no Render (Environment), colocadas pelo dono no dashboard — nunca no código, no chat ou no GitHub:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `APP_PIN` — PIN do operador para enviar foto e gerar vídeo (evita que visitantes gastem os créditos)

Também é preciso ativar o Image to Video no console do Cloudinary para liberar os créditos de geração de vídeo.
