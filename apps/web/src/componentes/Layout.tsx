import { useQuery } from '@tanstack/react-query';
import { AudioLines, ListOrdered, BarChart3, Briefcase, MessageCircle, CalendarDays, CheckSquare, FileSignature, Gauge, KeyRound, LifeBuoy, LogOut, Megaphone, Menu, Package, Rocket, Search, Settings, Users, Wallet, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, token } from '../api';

const MENU = [
  { para: '/', rotulo: 'Painel', icone: Gauge, fim: true },
  { para: '/whatsapp', rotulo: 'Chat', icone: MessageCircle, contador: 'whatsapp' as const },
  { para: '/comercial', rotulo: 'Comercial', icone: Briefcase },
  { para: '/clientes', rotulo: 'Clientes', icone: Users },
  { para: '/contratos', rotulo: 'Contratos', icone: FileSignature },
  { para: '/implantacoes', rotulo: 'Implantações', icone: Rocket },
  { para: '/fila', rotulo: 'Fila de pendências', icone: ListOrdered },
  { para: '/conteudo', rotulo: 'Conteúdo', icone: CalendarDays, contador: 'aprovacoes' as const },
  { para: '/redes', rotulo: 'Redes sociais', icone: BarChart3 },
  { para: '/trafego', rotulo: 'Tráfego', icone: Megaphone },
  { para: '/suporte', rotulo: 'Suporte', icone: LifeBuoy, contador: 'chamados' as const },
  { para: '/financeiro', rotulo: 'Financeiro', icone: Wallet, contador: 'atrasadas' as const },
  { para: '/produtos', rotulo: 'Produtos SaaS', icone: Package },
  { para: '/tarefas', rotulo: 'Tarefas', icone: CheckSquare, contador: 'tarefas' as const },
  { para: '/transcricoes', rotulo: 'Transcrever áudio/vídeo', icone: AudioLines },
  { para: '/cofre', rotulo: 'Cofre de acessos', icone: KeyRound },
  { para: '/configuracoes', rotulo: 'Configurações', icone: Settings },
];

export function Layout() {
  const [aberto, setAberto] = useState(false);
  const loc = useLocation();
  useEffect(() => setAberto(false), [loc.pathname]);
  const painel = useQuery({ queryKey: ['painel'], queryFn: () => api('/painel'), refetchInterval: 60_000 });
  const wa = useQuery({ queryKey: ['conversas', 'filtro=nao_lidas'], queryFn: () => api<{ naoLidas: number }[]>('/conversas?filtro=nao_lidas'), refetchInterval: 10_000 });
  const cont = {
    whatsapp: (wa.data ?? []).reduce((a, c) => a + c.naoLidas, 0),
    aprovacoes: painel.data?.aprovacoes?.length ?? 0,
    chamados: painel.data?.chamados?.filter((c: { status: string }) => c.status === 'aberto').length ?? 0,
    atrasadas: Number(painel.data?.financeiro?.atrasadas ?? 0),
    tarefas: painel.data?.tarefas?.filter((t: { prazo: string | null }) => t.prazo && new Date(t.prazo) < new Date()).length ?? 0,
  };

  const lateral = (
    <aside className="flex h-full w-[236px] shrink-0 flex-col bg-tinta px-3 py-5">
      <Link to="/" className="mb-7 flex items-center gap-2.5 px-2">
        <img src="/hub-assets/gota.svg" alt="" className="h-8 w-8" />
        <div className="leading-tight">
          <div className="font-display text-[17px] font-semibold text-white">Wide</div>
          <div className="text-[12.5px] text-white/55">Inteligência Comercial</div>
        </div>
      </Link>
      <nav className="flex flex-col gap-0.5 overflow-y-auto rolagem">
        {MENU.map((m) => (
          <NavLink key={m.para} to={m.para} end={m.fim} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] transition ${isActive ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'}`}>
            <m.icone size={18} strokeWidth={1.8} />
            <span className="flex-1">{m.rotulo}</span>
            {m.contador && cont[m.contador] > 0 && <span className="rounded-full bg-wide px-1.5 text-[11.5px] font-semibold text-white">{cont[m.contador]}</span>}
          </NavLink>
        ))}
      </nav>
      <button className="mt-auto flex items-center gap-2 rounded-xl px-3 py-2 text-[13.5px] text-white/60 hover:bg-white/10 hover:text-white" onClick={() => { token.set(null); location.assign('/entrar'); }}>
        <LogOut size={16} /> Sair
      </button>
    </aside>
  );

  return (
    <div className="flex h-full">
      <div className="max-lg:hidden">{lateral}</div>
      {aberto && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          {lateral}
          <button className="flex-1 bg-tinta/40" onClick={() => setAberto(false)} aria-label="Fechar menu" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-linha bg-white px-4 py-2.5 lg:px-6">
          <button className="btn-fantasma px-2 lg:hidden" onClick={() => setAberto((a) => !a)} aria-label="Menu">{aberto ? <X size={20} /> : <Menu size={20} />}</button>
          <Busca />
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function Busca() {
  const [t, setT] = useState('');
  const [foco, setFoco] = useState(false);
  const nav = useNavigate();
  const r = useQuery({ queryKey: ['busca', t], queryFn: () => api<{ tipo: string; id: string; titulo: string; sub: string | null }[]>(`/busca?q=${encodeURIComponent(t)}`), enabled: t.trim().length >= 2 });
  const ir = (x: { tipo: string; id: string }) => {
    const rota: Record<string, string> = { cliente: `/clientes/${x.id}`, lead: '/comercial', projeto: `/implantacoes/${x.id}`, chamado: `/suporte/${x.id}`, contrato: `/contratos/${x.id}` };
    nav(rota[x.tipo] ?? '/');
    setT('');
  };
  return (
    <div className="relative w-full max-w-md">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
      <input className="campo border-transparent bg-papel py-2 pl-9" placeholder="Buscar cliente, lead, projeto, chamado…" value={t} onChange={(e) => setT(e.target.value)} onFocus={() => setFoco(true)} onBlur={() => setTimeout(() => setFoco(false), 150)} />
      {foco && t.trim().length >= 2 && (
        <div className="bloco absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto p-1">
          {!r.data?.length ? <div className="p-3 text-apoio">Nada encontrado.</div> : r.data.map((x) => (
            <button key={x.tipo + x.id} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-papel" onMouseDown={() => ir(x)}>
              <span className="w-16 text-[11.5px] uppercase tracking-wide text-suave">{x.tipo}</span>
              <span className="flex-1 truncate">{x.titulo}</span>
              {x.sub && <span className="text-[12px] text-suave">{x.sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
