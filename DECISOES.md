# Decisões do Hub Wide

- Painel em hub.wideic.com; portal do cliente em clientes.wideic.com/portal, sem quebrar as páginas de aprovação que já existem lá (03/12/2026).
- Base no Wide Cobranças (mesma pilha, fontes e jeito de subir na VPS); repositório willopes2025/wide.
- Por enquanto só o Wil usa o painel (um usuário). Clientes entram no portal por e-mail + código.
- Todos os módulos na primeira versão.
- Implantações mostram o status real: o Hub confere o endereço de cada sistema a cada 15 min, mostra o último commit (token do GitHub) e uma lista "para finalizar" com pendente/fazendo/pronto.
- Planejamento de conteúdo: enviado 10 dias antes do mês; planejamento e artes do mês no mesmo link de aprovação.
- Mensalidades geram a cobrança 10 dias antes do vencimento (ajustável) e mandam o link do Asaas ao contato financeiro.
- Assinatura eletrônica própria (sem API externa), com código por e-mail e WhatsApp.
- Valores em centavos. Segredos (Asaas, SMTP, WhatsApp, GitHub, IA, senhas do cofre) selados com AES-GCM.
- Preços dos serviços são do Wil: o catálogo nasce sem preço.
