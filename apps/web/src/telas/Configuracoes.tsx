import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { Abas, BotaoAcao, Cabecalho, CampoDef, Carregando, Copiar, Formulario } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { dataHora, quando } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
type Aba = 'empresa' | 'asaas' | 'smtp' | 'whatsapp' | 'postagens' | 'meta_ads' | 'github' | 'anthropic' | 'transcricao' | 'api' | 'envios' | 'senha';

const FORMS: Record<string, { campos: CampoDef[]; texto: string; teste?: 'destino' | 'simples' }> = {
  empresa: {
    texto: 'Dados da Wide que entram nos contratos e prazos de resposta do suporte.',
    campos: [
      { k: 'nome', r: 'Razão social / nome', largo: true },
      { k: 'cnpj', r: 'CNPJ' },
      { k: 'representante', r: 'Quem assina pela Wide' },
      { k: 'cpfRepresentante', r: 'CPF de quem assina' },
      { k: 'endereco', r: 'Endereço', largo: true },
      { k: 'email', r: 'E-mail', tipo: 'email' },
      { k: 'telefone', r: 'Telefone' },
      { k: 'cidadeForo', r: 'Cidade do foro', ajuda: 'Ex.: Vila Velha/ES' },
    ],
  },
  asaas: {
    texto: 'Conta Asaas da Wide: cobranças (Pix, boleto, cartão) e NFS-e. Depois de salvar, gere o token e cole o endereço do webhook no Asaas (Integrações › Webhooks, eventos de cobrança e de nota fiscal).',
    teste: 'simples',
    campos: [
      { k: 'chave', r: 'Chave de API ($aact_…)', largo: true },
      { k: 'ambiente', r: 'Ambiente', tipo: 'opcoes', opcoes: [{ v: 'producao', t: 'Produção' }, { v: 'sandbox', t: 'Sandbox (testes)' }] },
      { k: 'nfseAutomatica', r: 'Emitir NFS-e sozinho quando pagar', tipo: 'bool' },
      { k: 'servicoMunicipalId', r: 'ID do serviço municipal (Asaas)', ajuda: 'Asaas › Notas fiscais › Configurações. Use o ID ou o código abaixo.' },
      { k: 'servicoMunicipalCodigo', r: 'Código do serviço municipal' },
      { k: 'servicoDescricao', r: 'Descrição do serviço na nota', largo: true },
      { k: 'issAliquota', r: 'Alíquota de ISS (%)', tipo: 'num' },
    ],
  },
  smtp: {
    texto: 'Conta de e-mail que manda códigos, faturas, links de aprovação e avisos (ex.: contato@wideic.com no Hostinger: smtp.hostinger.com, porta 465).',
    teste: 'destino',
    campos: [
      { k: 'host', r: 'Servidor SMTP' },
      { k: 'porta', r: 'Porta', tipo: 'num' },
      { k: 'usuario', r: 'Usuário (e-mail)' },
      { k: 'senha', r: 'Senha' },
      { k: 'remetente', r: 'Remetente', ajuda: 'Ex.: Wide Inteligência Comercial <contato@wideic.com>', largo: true },
      { k: 'avisarEmail', r: 'E-mail que recebe os avisos do Hub', tipo: 'email' },
    ],
  },
  whatsapp: {
    texto: 'Se o número da Wide estiver conectado no menu WhatsApp (QR code), os avisos saem por ele e nada aqui é necessário. Use estes campos só para um número externo (Evolution ou Z-API).',
    teste: 'destino',
    campos: [
      { k: 'provedor', r: 'Provedor', tipo: 'opcoes', opcoes: [{ v: 'evolution', t: 'Evolution API' }, { v: 'zapi', t: 'Z-API' }] },
      { k: 'url', r: 'URL da API', ajuda: 'Evolution: https://... · Z-API: https://api.z-api.io' },
      { k: 'instancia', r: 'Instância' },
      { k: 'token', r: 'Token / API key' },
      { k: 'clientToken', r: 'Client-Token (só Z-API)' },
      { k: 'avisarNumero', r: 'Seu WhatsApp para avisos', ajuda: 'Recebe: aprovação, chamado, pagamento, sistema fora do ar.' },
    ],
  },
  postagens: {
    texto: 'Servidor MCP "Postagens e Anúncios" da Wide. Arte aprovada → botão Agendar publica no Instagram/Facebook do cliente.',
    teste: 'simples',
    campos: [
      { k: 'url', r: 'Endereço do MCP', largo: true, ajuda: 'Ex.: https://social.wideic.com/mcp' },
      { k: 'token', r: 'Token (se o servidor pedir)', largo: true },
    ],
  },
  meta_ads: {
    texto: 'Token da Meta com permissão ads_read (usuário do sistema do Gerenciador de Negócios) para ler os anúncios de todos os clientes. A conta de anúncios (act_…) de cada cliente vai no cadastro dele. Instagram e Páginas usam as conexões do servidor de Postagens e não precisam disto.',
    campos: [{ k: 'token', r: 'Token de acesso', largo: true }],
  },
  github: {
    texto: 'Token do GitHub (somente leitura) para mostrar o último commit de cada implantação. Crie em github.com › Settings › Developer settings › Fine-grained tokens, com acesso de leitura ao conteúdo dos repositórios.',
    teste: 'simples',
    campos: [{ k: 'token', r: 'Token', largo: true }],
  },
  transcricao: {
    texto: 'Chave para transcrever áudios e vídeos (menu Transcrever áudio/vídeo). OpenAI: rápida e barata (gpt-4o-mini-transcribe). ElevenLabs (Scribe): separa quem está falando, bom para ligações e reuniões.',
    campos: [
      { k: 'provedor', r: 'Serviço', tipo: 'opcoes', opcoes: [{ v: 'openai', t: 'OpenAI' }, { v: 'elevenlabs', t: 'ElevenLabs' }] },
      { k: 'chave', r: 'Chave de API', largo: true },
      { k: 'modelo', r: 'Modelo', ajuda: 'Vazio = padrão (gpt-4o-mini-transcribe ou scribe_v1)' },
      { k: 'separarFalantes', r: 'Separar quem fala (só ElevenLabs)', tipo: 'bool' },
      { k: 'proxy', r: 'Proxy para links do YouTube', largo: true, ajuda: 'Opcional. Cole os proxies separados por espaço, no formato do Webshare (ip:porta:usuario:senha) ou http://usuario:senha@ip:porta.' },
    ],
  },
  anthropic: {
    texto: 'Chave da Anthropic (Claude) para a triagem automática dos chamados.',
    teste: 'simples',
    campos: [{ k: 'chave', r: 'Chave de API', largo: true }, { k: 'modelo', r: 'Modelo', ajuda: 'Padrão: claude-haiku-5-5' }],
  },
};

export function Configuracoes() {
  const [aba, setAba] = useState<Aba>('empresa');
  const q = useQuery({ queryKey: ['config'], queryFn: () => api<L>('/config') });
  return (
    <div>
      <Cabecalho titulo="Configurações" />
      <Abas ativa={aba} mudar={setAba} abas={[
        { v: 'empresa', t: 'Wide' }, { v: 'asaas', t: 'Asaas e NFS-e' }, { v: 'smtp', t: 'E-mail' }, { v: 'whatsapp', t: 'WhatsApp' }, { v: 'postagens', t: 'Postagens' }, { v: 'meta_ads', t: 'Meta Ads' },
        { v: 'github', t: 'GitHub' }, { v: 'anthropic', t: 'IA' }, { v: 'transcricao', t: 'Transcrição' }, { v: 'api', t: 'MCP e API' }, { v: 'envios', t: 'Envios' }, { v: 'senha', t: 'Senha' },
      ]} />
      {!q.data ? <Carregando /> : FORMS[aba] ? <Form chave={aba} dados={q.data} /> : aba === 'api' ? <Api dados={q.data} /> : aba === 'envios' ? <Envios /> : <Senha />}
    </div>
  );
}

function Form({ chave, dados }: { chave: string; dados: L }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const f = FORMS[chave];
  const [destino, setDestino] = useState('');
  const [teste, setTeste] = useState<L | null>(null);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="bloco p-5">
        <p className="mb-5 text-apoio">{f.texto}</p>
        <Formulario key={chave} campos={f.campos} inicial={dados[chave] ?? {}} salvar={async (d) => { await api(`/config/${chave}`, { body: d }); qc.invalidateQueries({ queryKey: ['config'] }); avisar('Salvo.'); }} />
      </div>
      <div className="space-y-4">
        {f.teste && (
          <div className="bloco p-4">
            <h3 className="mb-3 font-semibold">Testar</h3>
            {f.teste === 'destino' && <input className="campo mb-2" placeholder={chave === 'smtp' ? 'Seu e-mail' : 'Seu WhatsApp'} value={destino} onChange={(e) => setDestino(e.target.value)} />}
            <BotaoAcao rotulo="Testar agora" caminho={`/config/testar/${chave}`} corpo={{ destino }} aoTerminar={setTeste} ok="Teste feito." />
            {teste && <pre className={`mt-3 whitespace-pre-wrap rounded-xl p-3 text-[12px] ${teste.ok ? 'bg-ok-claro text-ok' : 'bg-wide-claro text-wide-escuro'}`}>{JSON.stringify(teste, null, 1)}</pre>}
          </div>
        )}
        {chave === 'asaas' && (
          <div className="bloco p-4 text-[13.5px]">
            <h3 className="mb-2 font-semibold">Webhook do Asaas</h3>
            <div className="break-all font-mono text-[12px]">{dados.webhookAsaas}</div>
            <div className="mt-3 flex gap-2"><Copiar texto={dados.webhookAsaas} rotulo="Copiar" /><BotaoAcao rotulo="Gerar novo token" caminho="/config/asaas" corpo={{ gerarToken: true }} confirmar="Gerar um token novo? O endereço antigo para de funcionar." /></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Api({ dados }: { dados: L }) {
  const qc = useQueryClient();
  const [nova, setNova] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['chaves'], queryFn: () => api<L[]>('/config/api/chaves') });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="bloco p-5 text-[14px]">
        <h3 className="mb-2 font-semibold">MCP do Hub (para o Claude)</h3>
        <p className="mb-3 text-apoio">Conecte como conector personalizado no Claude. O Claude passa a ver o resumo, clientes, aprovações, e consegue criar leads, abrir chamados, lançar horas, registrar posts e aprovações e atualizar implantações.</p>
        <div className="rounded-xl bg-papel p-3 font-mono text-[12px]">{dados.mcp}?chave=SUA_CHAVE</div>
        <h3 className="mb-2 mt-5 font-semibold">Entrada de chamados (Widezap, site, e-mail)</h3>
        <p className="mb-2 text-apoio">POST com cabeçalho <code>x-api-key</code> e corpo <code>{'{"texto","nome","contato","cliente","origem":"whatsapp"}'}</code>. O Hub acha o cliente pelo CNPJ, e-mail ou telefone e a IA classifica.</p>
        <div className="rounded-xl bg-papel p-3 font-mono text-[12px]">{dados.entradaChamados}</div>
      </div>
      <div className="bloco p-5">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Chaves</h3><BotaoAcao rotulo="Nova chave" caminho="/config/api/chaves" corpo={{ nome: 'Claude' }} aoTerminar={(r) => setNova(r.chave)} /></div>
        {nova && <div className="mb-3 rounded-xl bg-ok-claro p-3 text-[13px]"><b>Copie agora (não aparece de novo):</b><div className="mt-1 break-all font-mono">{nova}</div><div className="mt-2"><Copiar texto={nova} rotulo="Copiar chave" /></div></div>}
        {(q.data ?? []).map((k) => (
          <div key={k.id} className="flex items-center gap-3 border-b border-linha py-2 text-[14px] last:border-0">
            <span className="font-mono text-[12.5px]">{k.prefixo}…</span><span className="flex-1">{k.nome}</span>
            <span className="text-[12px] text-suave">{k.usada_em ? `usada ${quando(k.usada_em)}` : 'nunca usada'}</span>
            {k.ativa ? <button className="btn-fantasma px-2 text-wide" onClick={async () => { if (confirm('Desativar esta chave?')) { await api(`/config/api/chaves/${k.id}/desativar`, { body: {} }); qc.invalidateQueries({ queryKey: ['chaves'] }); } }}>Desativar</button> : <span className="text-[12px] text-suave">desativada</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Envios() {
  const q = useQuery({ queryKey: ['envios'], queryFn: () => api<L[]>('/config/envios') });
  return (
    <div className="bloco divide-y divide-linha">
      {(q.data ?? []).map((e) => (
        <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[13.5px]">
          <span className={`h-2 w-2 rounded-full ${e.ok ? 'bg-ok' : 'bg-wide'}`} /><span className="w-16 text-apoio">{e.canal}</span><span className="w-48 truncate">{e.destino}</span><span className="flex-1 truncate text-apoio">{e.assunto}</span>
          {e.erro && <span className="text-[12px] text-wide">{e.erro}</span>}<span className="text-[12px] text-suave">{dataHora(e.em)}</span>
        </div>
      ))}
      {q.data && !q.data.length && <div className="p-8 text-center text-apoio">Nenhum envio ainda.</div>}
    </div>
  );
}

function Senha() {
  const avisar = useAviso();
  return (
    <div className="bloco max-w-md p-5">
      <Formulario campos={[{ k: 'atual', r: 'Senha atual', obrigatorio: true }, { k: 'nova', r: 'Nova senha (mín. 8)', obrigatorio: true }]} inicial={{}} salvar={async (d) => { await api('/auth/senha', { body: d }); avisar('Senha trocada.'); }} rotuloSalvar="Trocar senha" />
    </div>
  );
}
