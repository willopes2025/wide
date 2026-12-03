import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { Cabecalho, col, Crud } from '../componentes/base';
import { CAMPOS } from '../campos';
import { dataHora } from '../formato';

export function Tarefas() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('aberta');
  return (
    <div>
      <Cabecalho titulo="Tarefas" sub="Suas e as criadas sozinhas pelo Hub (planejamento a enviar, contrato vencendo, implantação atrasada, chamado sem resposta)." />
      <div className="mb-3 flex gap-2">
        {[['aberta', 'Abertas'], ['feita', 'Feitas'], ['', 'Todas']].map(([v, t]) => <button key={t} className={`rounded-full border px-3.5 py-1.5 text-[13.5px] ${status === v ? 'border-tinta bg-tinta text-white' : 'border-linha bg-white'}`} onClick={() => setStatus(v)}>{t}</button>)}
      </div>
      <Crud recurso="tarefas" titulo="Nova tarefa" filtros={status ? { status } : {}} campos={CAMPOS.tarefas} novoPadrao={{ prioridade: 'media', status: 'aberta' }}
        colunas={[
          { r: '', v: (l) => <input type="checkbox" className="h-4 w-4 accent-wide" checked={l.status === 'feita'} onClick={(e) => e.stopPropagation()} onChange={async (e) => { await api(`/r/tarefas/${l.id}`, { method: 'PATCH', body: { status: e.target.checked ? 'feita' : 'aberta' } }); qc.invalidateQueries(); }} /> },
          { r: 'Tarefa', v: (l) => <span className={l.status === 'feita' ? 'text-apoio line-through' : ''}>{l.titulo}</span> },
          col.cliente(),
          { r: 'Prazo', v: (l) => (l.prazo ? <span className={new Date(l.prazo) < new Date() && l.status === 'aberta' ? 'font-medium text-wide' : ''}>{dataHora(l.prazo)}</span> : '—') },
          col.selo('Prioridade', 'prioridade', 'prioridade'),
          { r: 'Origem', v: (l) => <span className="text-[12.5px] text-apoio">{l.origem}</span> },
        ]} />
    </div>
  );
}
