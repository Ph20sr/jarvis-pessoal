# Jarvis Barra — assistente no topo da tela + app no celular

Um assistente pessoal com voz que vive numa barra no topo da tela do PC e
conversa com um app no Android. Tudo grátis: voz offline, IA grátis (Gemini,
Groq, OpenRouter ou Ollama) e nenhum servidor pago.

## Instalar

1. Baixe os dois arquivos da release **barra-latest** do repositório:
   - `Jarvis-Barra-Instalador.exe` → abra no PC. Se o Windows avisar
     ("O Windows protegeu o computador"), clique em **Mais informações › Executar assim mesmo**.
   - `Jarvis-Android.apk` → abra no celular e permita instalar de fonte desconhecida.
2. No PC abre a tela de configuração: escolha nome, personalidade, cor e cole
   sua chave grátis do Gemini (https://aistudio.google.com/apikey).
3. No celular: **Procurar meu PC** e digite o código de 6 números que aparece em
   Configurações › Celular no PC. Na primeira vez, permita o app no firewall
   do Windows (Redes privadas).

## Como usar

- Diga **"Ei, Jarvis"** (ou o nome que você deu) e o pedido, ou aperte **Ctrl+Shift+Espaço** para digitar.
- Passe o mouse na barra para ver os botões de microfone, teclado e configurações.
- No celular: toque no microfone, ou use a aba **Controle do PC**.

Exemplos: "toca lofi", "volume do Spotify em 20", "me lembra de ligar pro cliente às 15h",
"manda pro meu celular o link desse vídeo", "abre o WhatsApp no celular com a mensagem
cheguei", "limpa o PC", "como está o tempo amanhã", "abre o Claude Code e cria um site de
portfólio", "atalho gravar obs", "lembra que meu time é o Corinthians".

## O que ele faz

| Área | Ações |
| --- | --- |
| Música e mídia | YouTube (toca o primeiro resultado), Spotify, play/pausa/próxima, volume geral e **por app** |
| PC | abrir/fechar programas, bloquear, desligar/reiniciar/suspender (com confirmação), status de CPU/RAM/disco, limpar temporários com ponto de restauração, apps de inicialização, digitar texto, área de transferência |
| Produtividade | lembretes (tocam no PC e no celular), tarefas, memória de longo prazo, hábitos (sugere o que você costuma fazer naquele horário) |
| Comunicação | WhatsApp, Gmail/Outlook, Telegram (deixa pronto, você só envia) |
| Internet | pesquisa na web, notícias, clima |
| Programação | Claude Code por voz numa pasta de projeto |
| Automação | atalhos de teclado (OBS, jogos), comandos, sites e webhooks (Home Assistant, n8n, Zapier, Make, IFTTT) |
| Celular ↔ PC | conversa pelo celular usando o PC, controle remoto de mídia/volume, enviar copiado, fazer o PC falar, avisos do PC no celular |

Sem internet a palavra de ativação continua funcionando; sem chave de IA ele
entende comandos diretos (modo simples). Se o PC estiver desligado, o celular
usa a própria IA (cole a chave do Gemini em Ajustes no app).

## Fora de casa

Instale o Tailscale (grátis) no PC e no celular com a mesma conta e conecte
usando o endereço que começa com `100.` mostrado em Configurações › Celular.

## Privacidade

- O microfone é processado offline (Vosk). Só o texto do pedido vai para a IA escolhida.
- Chaves de API ficam criptografadas pelo Windows.
- Ações perigosas (desligar, fechar app, limpar) pedem confirmação.
- A barra some em jogos e vídeos em tela cheia.

## Para desenvolvedores

```
cd jarvis-barra && npm install && npm run recursos && npm start
cd jarvis-barra-android && npm install && npm run build
```

O GitHub Actions (`.github/workflows/jarvis-barra.yml`) gera os dois instaladores.
Créditos: Vosk (Apache 2.0), Piper (MIT), Electron (MIT), Capacitor (MIT).
