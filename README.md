# Hub Wide

Sistema interno da **Wide Inteligência Comercial**: do lead que chega até a fatura paga.

- **Painel** (Wil): https://hub.wideic.com
- **Portal do cliente**: https://clientes.wideic.com/portal (as páginas de aprovação antigas em `clientes.wideic.com/<cliente>/` continuam funcionando)

## Módulos

| Módulo | O que faz |
|---|---|
| Painel | Receita recorrente, a receber, atrasados, margem, implantações (no ar/fora do ar), aprovações, chamados, tarefas, posts da semana, funil, contratos terminando |
| Comercial | Funil de leads (arrastar), propostas com link público (com ou sem preço, vídeo, PDF), aceite online, lead → cliente com dados da Receita |
| Clientes | Ficha completa: cadastro (CNPJ na Receita), ficha da marca, contatos com papéis, contratos, implantações, conteúdo, tráfego, suporte, financeiro, acessos, histórico e margem |
| Contratos | Modelos com variáveis, geração com dados do cliente, assinatura eletrônica própria (código por e-mail + WhatsApp, IP, hash), aditivos, mensalidade criada ao assinar |
| Implantações | Status ao vivo (o Hub confere o endereço a cada 15 min e avisa se cair), último commit do GitHub, checklist "para finalizar", etapas, integrações, tarefas, horas |
| Conteúdo | Planejamento mensal (gerar posts revezando temas, tema fixo por dia), link único de aprovação do mês (planejamento + artes), upload de artes com link público, agendamento no servidor de Postagens, pedidos de material à equipe do cliente |
| Tráfego | Campanhas por cliente: verba, investido, resultados, CTR, custo por resultado |
| Suporte | Chamados por portal/WhatsApp/e-mail/API, triagem por IA, prazo de resposta por prioridade, conversa com o cliente, notas internas, horas (faturáveis) |
| Financeiro | Cobranças no Asaas (Pix/boleto/cartão), mensalidades automáticas (X dias antes), webhook, baixa manual, NFS-e, horas faturadas, custos e margem por cliente |
| Produtos SaaS | Assinantes e receita de Wide Leads, Widezap, Cérebro Wide, Wide Cobranças |
| Tarefas | Suas + automáticas (planejamento a enviar, contrato vencendo, implantação atrasada, chamado estourado, material atrasado) |
| Cofre | Acessos dos clientes com senha criptografada (só aparece confirmando a senha do painel) |
| Relatório | Relatório mensal por cliente para imprimir em PDF |
| MCP | `/v1/mcp?chave=...` para o Claude ler e operar o Hub |

## Rodar no computador

```bash
npm install
cp apps/api/.env.example apps/api/.env
npm run db:migrate && npm run db:seed
npm run dev:api     # :3000
npm run dev:web     # :5191
```

## VPS

```bash
cd /opt && git clone git@github.com:willopes2025/wide.git wide-hub && cd wide-hub
bash scripts/instalar-vps.sh      # cria .env, sobe, liga hub.wideic.com e /portal no Caddy
```
Antes: registro A `hub` → IP da VPS no DNS da Hostinger. Atualizar depois: `cd /opt/wide-hub && bash scripts/instalar-vps.sh`.

Pilha: NestJS + PostgreSQL (SQL direto), React + Vite + Tailwind, Docker + Caddy. Fontes da Soul ERP.
