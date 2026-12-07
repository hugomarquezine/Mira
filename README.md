# WinIsland

Dynamic Island + Dock minimalistas para **Windows 11**. Site: **[winisland-app.vercel.app](https://winisland-app.vercel.app)**

- **Ilha:** pílula preta fosca no topo da tela, por cima de qualquer janela. Mostra a música tocando (com capa), Pomodoro, CPU/RAM, e avisa quando o **Claude Code** precisa de você.
- **Dock:** substitui a barra de tarefas. Mostra seus apps fixados e as janelas abertas de verdade, mais uma bandeja com Wi‑Fi, som e relógio.

<p align="center">
  <img src="docs/compact-playing.png" width="420" alt="Ilha compacta tocando música" />
  <img src="docs/expanded-playing.png" width="420" alt="Ilha aberta na aba Mídia" />
</p>
<p align="center">
  <img src="docs/claude-notify-permission.png" width="420" alt="Aviso: Claude precisa de permissão" />
  <img src="docs/claude-expanded.png" width="420" alt="Aba Claude com os agentes abertos" />
</p>
<p align="center"><img src="docs/dock.png" width="440" alt="Dock" /></p>

## Baixar (mais fácil)
**[⬇ Baixar o instalador (WinIsland-Setup.exe)](https://github.com/hugomarquezine/WinIsland/releases/latest)**: abra, e a ilha aparece. Não precisa instalar mais nada.

O Windows pode avisar **"O Windows protegeu o computador"**, porque o instalador não tem assinatura digital paga. Clique em **Mais informações → Executar assim mesmo**. Para desinstalar: Configurações → Aplicativos → WinIsland (a barra do Windows volta ao normal e os avisos do Claude são desligados).

## Rodar pelo código
Precisa do **Windows 10/11** e do **[Node.js](https://nodejs.org) 18 ou mais novo**.

```powershell
git clone https://github.com/hugomarquezine/WinIsland.git
cd WinIsland
npm install
```

Depois é só abrir o **`INICIAR_ILHA.bat`** (ou `npm start`). Sem git: baixe o ZIP pelo botão **Code → Download ZIP**, extraia e abra o `INICIAR_ILHA.bat`. Na primeira vez ele instala as dependências sozinho.

## Abrir e fechar
| | |
|---|---|
| **`INICIAR_ILHA.bat`** | abre (na 1ª vez instala as dependências sozinho) |
| `Ctrl+Alt+Shift+Q` ou **×** na aba PC | fecha e devolve a barra do Windows |
| **`RESTAURAR_BARRA.bat`** | emergência: fecha tudo e devolve a barra do Windows |

## Ajustes (aba PC → engrenagem)
- **Iniciar com o Windows:** cria uma tarefa "ao fazer logon" no Agendador de Tarefas, só para o seu usuário e sem precisar de administrador. Assim a ilha abre logo depois do login, em vez de esperar a pasta Inicializar, que o Windows abre por último. Dá pra desligar no mesmo ajuste ou no Agendador de Tarefas (tarefa "WinIsland"). Se você mudar a pasta do projeto de lugar, a ilha atualiza a tarefa na próxima vez que abrir.
- **Avisos do Claude Code:** liga/desliga o monitor do Claude (ver abaixo).

<p align="center"><img src="docs/pc-settings.png" width="420" alt="Ajustes" /></p>

## A barra de tarefas do Windows (como é devolvida)
Ao abrir, o WinIsland liga o **"ocultar automaticamente"** da barra do Windows, esconde ela e reserva uma faixa de 64px embaixo para o dock. Assim janelas maximizadas param acima do dock, como numa barra de verdade.

Ela volta ao estado original de 3 jeitos, um como reserva do outro:
1. Fechando o app normalmente (`Ctrl+Alt+Shift+Q` / ×).
2. **Vigia:** um processo separado espera o app fechar. Se o app travar ou for morto, o vigia devolve a barra em ~1s. Testado matando o app à força. O log fica em `%APPDATA%\WinIsland\vigia.log`.
3. `RESTAURAR_BARRA.bat`.

O estado original (se você já usava auto-ocultar ou não) é guardado em `%APPDATA%\WinIsland\taskbar-state.json` e respeitado na volta.

## Ilha
| Estado | Conteúdo |
|---|---|
| **Compacta** (190×34) | capa do álbum / status · relógio, **equalizador** quando há áudio, ou **contagem do Pomodoro** |
| **Expandida** (390×124) | abas **Mídia** (capa, título com letreiro, barra de progresso, anterior/play/próxima), **Foco** (Pomodoro 25:00) e **PC** (CPU/RAM reais) |
| **Notificação** | expande e retrai sozinha: troca de faixa (com a capa), início/fim do foco, demo |

- Abre depois de ~0,2s com o mouse parado em cima, para não abrir quando você só passa pelo topo da tela (abas do Chrome, barra de título). Clicar abre na hora.
- A capa do álbum "viaja" do canto da pílula compacta até o painel de mídia.
- Some sozinha (junto com o dock) quando algum app entra em **tela cheia**: vídeo, jogo, apresentação.
- `Ctrl+Alt+Shift+I` dispara uma notificação de demonstração.

## Monitor do Claude
Um bonequinho laranja aparece na ilha quando algum agente do **Claude Code** (terminal, VS Code ou o app Claude) precisa de você:
- **Pedindo permissão** (`!`): a ilha avisa com um som suave, mostra a ferramenta e o comando ("Bash: npm run build") e o projeto. A pílula fica com um brilho laranja até você responder.
- **Fazendo uma pergunta** (`?`): mostra a pergunta.
- **Terminou** uma tarefa longa (mais de 20s): avisa em verde. **Erro**: avisa também.
- **Trabalhando:** com a ilha parada, o bonequinho anda no canto esquerdo. Com música tocando, ele vira uma bolinha redonda colada à esquerda da ilha.
- Aba **Claude**: todos os agentes abertos, o que cada um está fazendo e há quanto tempo. **Clicar num agente (ou no aviso) leva até a janela dele.**
- Passar o mouse com um pedido pendente já abre direto na aba Claude.
- `Ctrl+Alt+Shift+C`: abre e fecha o painel do Claude.
- `Ctrl+Alt+Shift+D`: demonstração (um agente falso pede permissão, pergunta e termina).

Como funciona: hooks do Claude Code em `~/.claude/settings.json` chamam `scripts/claude-hook.mjs`, que só manda um resumo para a ilha em `127.0.0.1:47823` (nada sai do PC, nunca bloqueia o Claude e não faz nada com a ilha fechada).
- Ligar/desligar: **aba PC → engrenagem → Avisos do Claude Code**, ou pelo terminal `node scripts/claude-hooks-install.js` (`--remove` para tirar). Sempre faz backup do `settings.json` ao lado dele e não mexe em outros hooks que você já tenha.
- Sessões do Claude já abertas só passam a avisar depois de reiniciadas.

## Dock
- **Iniciar** (abre o menu Iniciar do Windows) e **Pesquisar**.
- Apps **fixados** (os mesmos da sua barra do Windows) e apps **abertos**, com ícone real.
- Indicador embaixo: tracinho = aberto; traço maior e branco = janela em foco.
- **Clique:** abre / traz pra frente / minimiza se já estiver na frente / alterna entre janelas do mesmo app.
- **Clique do meio:** nova janela. **Clique direito:** lista das janelas (clicar foca, × fecha), "Nova janela", "Fechar todas".
- **Bandeja:** Wi‑Fi + som (+ bateria em notebook) abre as Configurações Rápidas (Win+A). O relógio abre notificações e calendário (Win+N).

## Configuração (`config.json`)
```json
{ "island": true, "dock": true, "hideTaskbar": true,
  "claudeMonitor": true, "claudeSound": true, "claudeDoneAlerts": true }
```
- `"claudeSound": false`: avisos do Claude sem som. `"claudeDoneAlerts": false`: não avisa quando termina, só pedidos.
- `"dock": false`: só a ilha, sem mexer na barra do Windows.
- `"hideTaskbar": false`: dock flutuando por cima, com a barra do Windows intacta.

## Técnico
- Electron; janelas transparentes, sem moldura, sempre no topo, **sem pegar foco** (não roubam o teclado do app em uso). Click‑through fora da pílula/dock.
- `scripts/win-helper.ps1` + `WinNative.cs`: ponte nativa (lista de janelas estilo Alt+Tab, ícones, ativar/minimizar/fechar, teclas de mídia, tela cheia, barra do Windows, reserva de espaço via AppBar).
- `scripts/media-watcher.ps1`: mídia do Windows (`GlobalSystemMediaTransportControls`) a cada 2s, com posição/duração.
- `scripts/watchdog.js`: o vigia da barra.
- `npm run dist`: gera o instalador em `dist/` (electron-builder + NSIS). Uma tag `v*` no GitHub faz o mesmo na nuvem e publica a Release (`.github/workflows/instalador.yml`).
- No app instalado, ajustes extras do `config.json` vão em `%APPDATA%\WinIsland\config.json`.
- `npm test`: abre em modo teste, salva PNG de cada estado em `test_output/` (inclusive a tela inteira em `desktop.png`), simula mouse na ilha e no dock, e fecha devolvendo a barra.
- GPU ligada (animações suaves). Para forçar renderização por software: `set WINISLAND_SOFTWARE=1`.

## Licença
MIT — veja [LICENSE](LICENSE).
