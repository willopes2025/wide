import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { Cabecalho, Carregando, EtiquetaCliente, Formulario } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { quando } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export function Cofre() {
  return (
    <div>
      <Cabecalho titulo="Cofre de acessos" sub="Logins dos clientes (Meta, Asaas, hPanel, provedores). Senhas guardadas criptografadas; para ver, confirme a senha do painel." />
      <CofreLista />
    </div>
  );
}

export function CofreLista({ clienteId }: { clienteId?: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [edit, setEdit] = useState<L | null>(null);
  const [revelado, setRevelado] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ['cofre', clienteId], queryFn: () => api<L[]>(`/cofre${clienteId ? `?cliente_id=${clienteId}` : ''}`) });
  const revelar = async (id: string) => {
    const senha = prompt('Confirme a senha do painel para ver:');
    if (!senha) return;
    try {
      const r = await api<{ senha: string }>(`/cofre/${id}/revelar`, { body: { senha } });
      setRevelado((x) => ({ ...x, [id]: r.senha }));
      setTimeout(() => setRevelado((x) => { const y = { ...x }; delete y[id]; return y; }), 30_000);
    } catch (e) {
      avisar((e as Error).message, 'erro');
    }
  };
  return (
    <div>
      <div className="mb-3 flex justify-end"><button className="btn-principal" onClick={() => setEdit({ cliente_id: clienteId ?? null })}><Plus size={16} /> Novo acesso</button></div>
      <div className="bloco divide-y divide-linha">
        {!q.data ? <Carregando /> : !q.data.length ? <div className="p-8 text-center text-apoio">Nenhum acesso guardado.</div> : q.data.map((k) => (
          <div key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[14px]">
            <KeyRound size={16} className="text-suave" />
            <div className="min-w-[180px] flex-1">
              <div className="font-medium">{k.servico}</div>
              {!clienteId && <EtiquetaCliente nome={k.cliente_nome ?? 'Wide'} cor={k.cliente_cor} />}
            </div>
            <div className="min-w-[160px] text-apoio">{k.usuario}</div>
            <div className="valor min-w-[140px]">{revelado[k.id] ?? (k.tem_senha ? '••••••••' : '—')}</div>
            <div className="flex gap-1">
              {k.url && <a className="btn-fantasma px-2" href={k.url} target="_blank" rel="noreferrer">Abrir</a>}
              {k.tem_senha && !revelado[k.id] && <button className="btn-fantasma px-2" onClick={() => revelar(k.id)} title="Ver senha"><Eye size={15} /></button>}
              {revelado[k.id] && <button className="btn-fantasma px-2" onClick={() => navigator.clipboard.writeText(revelado[k.id]).then(() => avisar('Copiado.'))}><Copy size={15} /></button>}
              <button className="btn-fantasma px-2" onClick={() => setEdit(k)}>Editar</button>
              <button className="btn-fantasma px-2" onClick={async () => { if (confirm('Excluir este acesso?')) { await api(`/cofre/${k.id}/excluir`, { body: {} }); qc.invalidateQueries({ queryKey: ['cofre'] }); } }}><Trash2 size={15} /></button>
            </div>
            {k.ultimo_acesso_em && <div className="w-full pl-7 text-[11.5px] text-suave">senha vista {quando(k.ultimo_acesso_em)}</div>}
          </div>
        ))}
      </div>
      <Modal titulo={edit?.id ? 'Editar acesso' : 'Novo acesso'} aberto={!!edit} fechar={() => setEdit(null)}>
        {edit && (
          <Formulario
            campos={[
              { k: 'cliente_id', r: 'Cliente', tipo: 'cliente' },
              { k: 'servico', r: 'Serviço', obrigatorio: true, ajuda: 'Ex.: Meta Business, Asaas, hPanel' },
              { k: 'url', r: 'Link de acesso', largo: true },
              { k: 'usuario', r: 'Usuário / e-mail' },
              { k: 'senha', r: edit.id ? 'Nova senha (vazio = manter)' : 'Senha' },
              { k: 'observacoes', r: 'Observações (2FA, quem tem acesso…)', tipo: 'area' },
            ]}
            inicial={edit}
            salvar={async (d) => { await api('/cofre', { body: { ...edit, ...d, id: edit.id } }); qc.invalidateQueries({ queryKey: ['cofre'] }); setEdit(null); avisar('Guardado.'); }}
          />
        )}
      </Modal>
    </div>
  );
}
