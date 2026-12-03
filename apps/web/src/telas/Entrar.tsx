import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, token } from '../api';

export function Entrar() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<{ token: string }>('/auth/login', { body: { email, senha } });
      token.set(r.token);
      nav('/', { replace: true });
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-tinta p-12 text-white lg:flex lg:flex-col">
        <div
          aria-hidden
          className="absolute -bottom-40 -left-24 h-[520px] w-[520px] rounded-full opacity-60 blur-3xl"
          style={{ background: 'radial-gradient(circle, #D0121B 0%, rgba(208,18,27,0) 65%)' }}
        />
        <div className="relative flex items-center gap-3">
          <img src="/hub-assets/gota.svg" alt="" className="h-10 w-10" />
          <span className="font-display text-xl font-semibold">Hub Wide</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h1 className="font-display text-[44px] font-semibold leading-[1.05] text-white">Clientes, contratos, implantações e conteúdo num lugar só.</h1>
          <p className="mt-5 text-[16px] leading-relaxed text-white/65">
            Do lead que chegou até a fatura paga: o sistema interno da Wide Inteligência Comercial.
          </p>
        </div>
      </section>

      <section className="grid place-items-center p-6">
        <form onSubmit={entrar} className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <img src="/hub-assets/gota.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-lg font-semibold">Hub Wide</span>
          </div>
          <h2 className="text-[28px] font-semibold">Entrar</h2>
          <p className="mt-1 text-apoio">Painel interno da Wide.</p>
          <div className="mt-7 space-y-4">
            <label className="block">
              <span className="rotulo">E-mail</span>
              <input className="campo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </label>
            <label className="block">
              <span className="rotulo">Senha</span>
              <input className="campo" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            </label>
          </div>
          {erro && <p className="mt-4 rounded-xl bg-wide-claro px-3.5 py-2.5 text-sm text-wide-escuro">{erro}</p>}
          <button className="btn-principal mt-6 w-full py-3" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </section>
    </div>
  );
}
