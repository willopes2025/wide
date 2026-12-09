import { Transcricoes } from './telas/Transcricoes';
import { Fila } from './telas/Fila';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { token } from './api';
import { Layout } from './componentes/Layout';
import { ProvedorAvisos } from './componentes/ui';
import { Clientes } from './telas/Clientes';
import { ClienteFicha } from './telas/ClienteFicha';
import { Comercial } from './telas/Comercial';
import { Configuracoes } from './telas/Configuracoes';
import { Conteudo } from './telas/Conteudo';
import { Contratos } from './telas/Contratos';
import { Cofre } from './telas/Cofre';
import { Entrar } from './telas/Entrar';
import { Financeiro } from './telas/Financeiro';
import { Implantacoes } from './telas/Implantacoes';
import { Painel } from './telas/Painel';
import { Produtos } from './telas/Produtos';
import { Relatorio } from './telas/Relatorio';
import { Redes } from './telas/Redes';
import { Whatsapp } from './telas/Whatsapp';
import { Suporte } from './telas/Suporte';
import { Tarefas } from './telas/Tarefas';
import { Trafego } from './telas/Trafego';
import { PortalApp } from './portal/PortalApp';

function Protegido() {
  if (!token.get()) return <Navigate to="/entrar" replace />;
  return <Layout />;
}

export function App() {
  return (
    <ProvedorAvisos>
      <BrowserRouter>
        <Routes>
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/portal/*" element={<PortalApp />} />
          <Route path="/relatorio/:id" element={<Relatorio />} />
          <Route element={<Protegido />}>
            <Route index element={<Painel />} />
            <Route path="comercial" element={<Comercial />} />
            <Route path="whatsapp" element={<Whatsapp />} />
            <Route path="whatsapp/:id" element={<Whatsapp />} />
            <Route path="clientes" element={<Clientes />} />
            <Route path="clientes/:id" element={<ClienteFicha />} />
            <Route path="contratos" element={<Contratos />} />
            <Route path="contratos/:id" element={<Contratos />} />
            <Route path="implantacoes" element={<Implantacoes />} />
            <Route path="fila" element={<Fila />} />
            <Route path="transcricoes" element={<Transcricoes />} />
            <Route path="implantacoes/:id" element={<Implantacoes />} />
            <Route path="conteudo" element={<Conteudo />} />
            <Route path="trafego" element={<Trafego />} />
            <Route path="redes" element={<Redes />} />
            <Route path="suporte" element={<Suporte />} />
            <Route path="suporte/:id" element={<Suporte />} />
            <Route path="financeiro" element={<Financeiro />} />
            <Route path="produtos" element={<Produtos />} />
            <Route path="tarefas" element={<Tarefas />} />
            <Route path="cofre" element={<Cofre />} />
            <Route path="configuracoes" element={<Configuracoes />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ProvedorAvisos>
  );
}
