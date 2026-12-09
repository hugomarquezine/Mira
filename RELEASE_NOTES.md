## Novidades da 1.0.29

- Corrigido: cliques no dock que às vezes não abriam o app. O clique esperava numa fila atrás de tarefas de fundo (lixeira, bandeja, ícones), que chegava a 1,5 s; agora o que você faz passa na frente.
- Menos mini travadas: a Mira não congela mais por até 12 s logo depois de abrir, nem a cada 30 s ao reler os apps fixados. A faixa do dock na tela só é refeita quando realmente se perde, em vez de a cada 3 s.
- O dock fica pronto bem mais rápido ao ligar o PC.
- Quando algo fica lento, o log anota onde foi.
## Novidades da 1.0.28

- O dock agora é opcional: em PC → engrenagem, desligue "Dock no lugar da barra de tarefas" e a barra do Windows volta na hora, sem reiniciar. A Mira fica só com a ilha e mais leve. Para trazer o dock de volta, é só ligar de novo.
- Os ajustes foram redesenhados: "Concluído" no canto fecha o painel, a linha inteira é clicável e cliques repetidos enquanto um ajuste é aplicado são ignorados.
- Mais acessível: os interruptores funcionam com o alto contraste do Windows, respeitam "reduzir movimento" e são anunciados corretamente por leitores de tela.
## Novidades da 1.0.27

- Corrigido: ao ligar o PC, a Mira podia abrir invisível (sem ilha e sem dock) e com a barra do Windows já escondida. No login, um app que abre maximizado era confundido com tela cheia e a Mira se escondia. Agora janelas maximizadas nunca contam como tela cheia.
- Aberta junto com o Windows, a Mira espera a área de trabalho ficar pronta antes de aparecer e, alguns segundos depois, redesenha a ilha e o dock por garantia.
- Mais leve: o bonequinho do Claude agora anima em quadros, como sprite de pixel art. A ilha gasta cerca de um quarto a menos de CPU e metade de placa de vídeo enquanto o Claude trabalha.
- Quando a Mira se esconde por tela cheia, o log anota qual janela causou isso.
## Novidades da 1.0.26

- O WinIsland agora se chama **Mira**. Site novo: mira.hugomarquezine.com.
- Quem atualiza não perde nada: ajustes, avisos do Claude e o início com o Windows continuam funcionando e passam a apontar para o app novo sozinhos.
- O instalador agora se chama `Mira-Setup-…exe`.
## Novidades da 1.0.25

- Corrigido: ao clicar num app aberto no dock, alguns apps (o Claude, por exemplo) escondiam a própria janela e sumiam do dock, mesmo continuando abertos. O dock agora nunca manda o toque duplo de Alt que causava isso.
- Se algum app ainda esconder a janela logo depois do clique, o dock mostra a janela de novo e anota no log qual app fez isso.
## Novidades da 1.0.24

- A ilha se divide como no iPhone: com o Claude trabalhando e música tocando, o Claude fica na ilha (com há quanto tempo ele está trabalhando) e a capa da música vai para uma bolinha ao lado. Clicar na ilha abre o Claude; na bolinha, a mídia.
- Ao pausar a música, a capa apaga e, depois de 5 segundos, a bolinha volta para dentro da ilha.
- O atalho para fechar o WinIsland mudou para Ctrl+Alt+Shift+Q. O antigo (Ctrl+Shift+Q) é usado por outros apps, como o Firefox, e fechava o WinIsland junto sem querer.
- Toda vez que o app abre ou fecha, o motivo fica anotado no log.
## Novidades da 1.0.23

- Apps instalados pelo Chrome ou pelo Edge (PWA) agora aparecem no dock como apps próprios, com o nome e o ícone deles, em vez de ficarem misturados com o navegador. Também dá para fixá-los.
- Janelas que ficam sem título por um instante (o WhatsApp, por exemplo) não somem mais do dock.
- Quando um app aberto some do dock, o motivo fica anotado no log, para facilitar achar a causa.
## Novidades da 1.0.22

- A bolinha do Claude ficou com cara de Dynamic Island: agora é uma mini ilha do mesmo preto e da mesma altura da ilha principal, presa no topo da tela, que sai de dentro dela ao aparecer e volta para dentro ao sumir.
- O bonequinho ficou maior e centralizado, e a bolinha reage ao passar o mouse e ao clicar.
- Corrigido: depois de abrir a ilha pela bolinha, entrar pela ilha principal abria de novo no Claude. Agora volta para a aba de antes (música etc.).
## Novidades da 1.0.21

- Com música tocando e o Claude Code trabalhando, o bonequinho agora fica numa bolinha redonda colada à esquerda da ilha. Ela entra deslizando de trás da ilha e volta para ela ao sumir.
- A ilha encolhe um pouco para abrir espaço e continua simétrica, com as duas orelhas.
- Passar o mouse pela bolinha espera um pouco mais antes de abrir, para não abrir sem querer. Clicar nela abre direto a aba Claude.
- Novo atalho `Ctrl+Alt+Shift+C`: abre e fecha o painel do Claude.
- Os atalhos de demonstração saíram de `Ctrl+Shift+I` e `Ctrl+Shift+C` (que são do DevTools e do terminal) e foram para `Ctrl+Alt+Shift+I` e `Ctrl+Alt+Shift+D`.
- Com "reduzir movimento" ligado no Windows, o brilho de alerta fica parado em vez de pulsar.
## Novidades da 1.0.20

- Com música e o Claude trabalhando, o bonequinho fica no canto esquerdo (o mesmo lugar de sempre) e a capa vem logo depois; o equalizador fica sozinho à direita.
- Equalizador um pouco maior e, com "reduzir movimento" ligado no Windows, a ilha não anima.

## Novidades da 1.0.19

- A ilha reduzida não mostra mais a hora (ela já fica no canto do dock).
- Tocando música, o bonequinho do Claude trabalhando aparece à direita, ao lado do equalizador, em vez de sumir atrás da capa.

## Novidades da 1.0.18

- Arrastar arquivos do Explorer pra lixeira do dock agora funciona (eles vão pra Lixeira do Windows e dá pra restaurar).

## Novidades da 1.0.17

- Lixeira no dock, no estilo do Mac: cesto de malha prateado que mostra papéis quando tem algo dentro. Clique abre a Lixeira; botão direito → "Esvaziar lixeira…" (pede confirmação). Dá pra arrastar arquivos do Explorer pra cima dela.
- Faixinha à direita da hora que mostra a área de trabalho, como no Windows.

## Novidades da 1.0.16

- Fixar e remover apps direto pelo dock: botão direito no ícone → "Fixar no dock" ou "Remover do dock". Funciona com apps normais, apps da Microsoft Store e perfis do Chrome. A barra do Windows não muda: a lista do dock fica separada.

## Novidades da 1.0.15

- A bandeja do dock agora mostra um ícone de rede com fio quando o PC está no cabo, em vez do Wi-Fi.
- PC de mesa (sem bateria) não mostra mais o ícone de bateria. Agora isso vem direto do Windows, não de um palpite.
- A dica da bandeja mostra o que está ali de verdade, por exemplo "Rede com fio e som".

## Novidades da 1.0.14

- Abre bem mais rápido com o Windows. Antes a ilha ficava num atalho da pasta Inicializar, que o Windows abre por último (às vezes mais de 1 minuto depois do login). Agora ela vira uma tarefa "ao fazer logon", que roda logo no login. Quem já tinha o início com o Windows ligado é trocado automaticamente.
- Tirada a espera fixa de 4 segundos ao abrir com o Windows: a ilha e o dock aparecem na hora, e só a parte de esconder a barra do Windows espera ela estar pronta.
- O ajudante do Windows fica guardado já compilado, então não precisa compilar de novo a cada início.

## Novidades da 1.0.13

- O botão de pesquisa (lupa) saiu do dock. Ficou só o botão Iniciar antes dos apps.

## Novidades da 1.0.12

- Corrigido: "Fechar janela" no menu do botão direito do dock parecia não fazer nada em apps minimizados com trabalho não salvo (ex.: Bambu Studio). O app perguntava "Salvar?" numa janela escondida. Agora o dock restaura a janela antes de fechar e traz a pergunta pra frente.
- O menu do botão direito não some mais sozinho logo depois de abrir.

## Novidades da 1.0.11

- Corrigido: às vezes o clique no dock chegava, mas o Windows recusava trazer o app pra frente (a trava de foco do Windows). Agora, se a primeira tentativa falhar, o dock tenta mais dois caminhos, o último igual ao Alt+Tab do próprio Windows.

## Novidades da 1.0.10

- Corrigido de vez: depois de sair da tela cheia (YouTube, jogo) o dock parava de abrir apps. Na tela cheia, a ilha e o dock agora só ficam invisíveis em vez de serem fechados e reabertos, que era o que fazia o Windows perder o clique.
- A ilha e o dock não dependem mais do "gancho de mouse" do Windows para saber quando o cursor está em cima deles. O próprio app vigia o cursor, então eles continuam clicáveis mesmo quando o Windows derruba esse gancho.

## Novidades da 1.0.9

- Corrigido: às vezes clicar num app do dock não abria nada. Depois de minimizar, o Windows ainda dizia que a janela estava na frente, e o clique só minimizava de novo. Agora o clique sempre traz a janela de volta.
- Erros internos da ilha e do dock agora ficam no log, para achar problemas mais rápido.

## Novidades da 1.0.8

- Cada perfil do Chrome (e do Edge) agora tem o próprio ícone no dock, com o avatar do perfil, igual à barra do Windows. Clicar leva direto às janelas daquele perfil, e o clique do meio abre uma janela nova nele.
- Corrigido: depois de sair da tela cheia (vídeo do YouTube, jogo), o dock e a ilha às vezes paravam de responder.

## Novidades da 1.0.7

- Corrigido: em PCs com "modern standby", desligar a tela ou deixar o PC parado travava a ilha e o dock, porque o Windows não avisava que tinha voltado. Agora o app percebe sozinho quando ficou congelado ou quando você volta depois de um tempo parado, e se recupera.
- Se a ilha ou o dock param de responder, recarregam sozinhos.
- Novo atalho Ctrl+Shift+R: recarrega a ilha e o dock na hora, se algo ainda ficar estranho.

## Novidades da 1.0.6

- Corrigido: depois de suspender, bloquear ou desligar a tela, a ilha e o dock paravam de responder ao mouse. Agora eles se recuperam sozinhos ao voltar.
- Se um processo interno travar, o app reinicia ele por conta própria.

## Novidades da 1.0.5
- Corrigido: às vezes a ilha abria mas os cliques atravessavam ela (não dava para trocar de aba).

## Novidades da 1.0.4
- Corrigido: com a memória acima de 90%, um retângulo laranja cobria a aba PC.

## Novidades da 1.0.3
- Corrigido: às vezes o dock ficava mais alto que o normal e cobria o rodapé das janelas.

## Novidades da 1.0.2
- Quando não há nada acontecendo (sem música, foco ou Claude), a ilha **some para dentro da borda da tela**. Encoste o mouse no topo, no meio da tela, e ela volta. Dá para desligar em *PC → engrenagem → Sumir quando ociosa*.

## Novidades da 1.0.1
- A ilha agora fica **colada no topo da tela**, com cantos curvos que se fundem à borda (estilo notch).

## Instalar
1. Baixe o **`Mira-Setup-…exe`** aqui embaixo, em *Assets*.
2. Abra o arquivo. A instalação é só pro seu usuário (não pede administrador) e a ilha abre sozinha no final.
3. O Windows pode mostrar **"O Windows protegeu o computador"**, porque o instalador ainda não tem assinatura digital paga. Clique em **Mais informações → Executar assim mesmo**.

## O que vem
- **Ilha** no topo da tela: música tocando com capa e controles, Pomodoro, CPU/RAM e notificações.
- **Dock** no lugar da barra de tarefas, com seus apps fixados e as janelas abertas.
- **Monitor do Claude Code**: um bonequinho avisa quando um agente pede permissão, faz uma pergunta ou termina. Ligue em *PC → engrenagem → Avisos do Claude Code*.
- **Iniciar com o Windows**: também em *PC → engrenagem*.

Fechar: `Ctrl+Alt+Shift+Q`. A barra do Windows volta sozinha (inclusive ao desinstalar).
Desinstalar: Configurações → Aplicativos → Mira.
