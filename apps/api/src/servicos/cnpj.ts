import { BadRequestException } from '@nestjs/common';
export interface EnderecoEmpresa { cep?: string; logradouro?: string; numero?: string; complemento?: string; bairro?: string; cidade?: string; uf?: string }

/**
 * Dados públicos do CNPJ (Receita Federal) para preencher o cadastro da empresa.
 * Fonte principal: BrasilAPI. Se falhar, tenta a CNPJ.ws pública. Nenhuma das duas pede chave.
 */
export interface DadosCnpj {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  situacao: string | null;
  cnae: string | null;
  abertura: string | null;
  endereco: EnderecoEmpresa;
  telefone: string | null;
  email: string | null;
  socios: { nome: string; qualificacao: string | null }[];
  fonte: string;
}

const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const titulo = (v: string | null) => (v ? v.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : null);
const fone = (v: string | null) => {
  const d = (v ?? '').replace(/\D/g, '');
  return d.length >= 10 ? d : null;
};

async function buscar(url: string) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'WideHub/1.0' }, signal: AbortSignal.timeout(12_000) });
  if (r.status === 404) return { naoExiste: true as const };
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { dados: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function consultarCnpj(cnpj: string): Promise<DadosCnpj> {
  const base1 = (process.env.BRASILAPI_URL || 'https://brasilapi.com.br/api').replace(/\/$/, '');
  const base2 = (process.env.CNPJWS_URL || 'https://publica.cnpj.ws').replace(/\/$/, '');
  const falhas: string[] = [];

  try {
    const r = await buscar(`${base1}/cnpj/v1/${cnpj}`);
    if ('naoExiste' in r) throw new BadRequestException('A Receita não tem esse CNPJ.');
    const j = r.dados;
    const tel = fone(t(j.ddd_telefone_1)) ?? fone(t(j.ddd_telefone_2));
    return {
      cnpj,
      razaoSocial: t(j.razao_social) ?? '',
      nomeFantasia: t(j.nome_fantasia),
      situacao: titulo(t(j.descricao_situacao_cadastral)),
      cnae: [j.cnae_fiscal, t(j.cnae_fiscal_descricao)].filter(Boolean).join(' - ') || null,
      abertura: t(j.data_inicio_atividade),
      endereco: {
        cep: t(j.cep)?.replace(/\D/g, '') ?? undefined,
        logradouro: titulo([t(j.descricao_tipo_de_logradouro), t(j.logradouro)].filter(Boolean).join(' ')) ?? undefined,
        numero: t(j.numero) ?? undefined,
        complemento: titulo(t(j.complemento)) ?? undefined,
        bairro: titulo(t(j.bairro)) ?? undefined,
        cidade: titulo(t(j.municipio)) ?? undefined,
        uf: t(j.uf) ?? undefined,
      },
      telefone: tel ? '55' + tel : null,
      email: t(j.email)?.toLowerCase() ?? null,
      socios: (Array.isArray(j.qsa) ? j.qsa : []).map((s: Record<string, unknown>) => ({ nome: titulo(t(s.nome_socio)) ?? '', qualificacao: t(s.qualificacao_socio) })).filter((s: { nome: string }) => s.nome),
      fonte: 'BrasilAPI',
    };
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    falhas.push(`BrasilAPI: ${(e as Error).message}`);
  }

  try {
    const r = await buscar(`${base2}/cnpj/${cnpj}`);
    if ('naoExiste' in r) throw new BadRequestException('A Receita não tem esse CNPJ.');
    const j = r.dados;
    const est = j.estabelecimento ?? {};
    const tel = fone([t(est.ddd1), t(est.telefone1)].filter(Boolean).join(''));
    return {
      cnpj,
      razaoSocial: t(j.razao_social) ?? '',
      nomeFantasia: t(est.nome_fantasia),
      situacao: titulo(t(est.situacao_cadastral)),
      cnae: est.atividade_principal ? `${est.atividade_principal.id ?? ''} - ${est.atividade_principal.descricao ?? ''}`.trim() : null,
      abertura: t(est.data_inicio_atividade),
      endereco: {
        cep: t(est.cep) ?? undefined,
        logradouro: titulo([t(est.tipo_logradouro), t(est.logradouro)].filter(Boolean).join(' ')) ?? undefined,
        numero: t(est.numero) ?? undefined,
        complemento: titulo(t(est.complemento)) ?? undefined,
        bairro: titulo(t(est.bairro)) ?? undefined,
        cidade: titulo(t(est.cidade?.nome)) ?? undefined,
        uf: t(est.estado?.sigla) ?? undefined,
      },
      telefone: tel ? '55' + tel : null,
      email: t(est.email)?.toLowerCase() ?? null,
      socios: (Array.isArray(j.socios) ? j.socios : []).map((s: Record<string, any>) => ({ nome: titulo(t(s.nome)) ?? '', qualificacao: t(s.qualificacao_socio?.descricao) })).filter((s: { nome: string }) => s.nome), // eslint-disable-line @typescript-eslint/no-explicit-any
      fonte: 'CNPJ.ws',
    };
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    falhas.push(`CNPJ.ws: ${(e as Error).message}`);
  }
  throw new BadRequestException(`Não consegui consultar a Receita agora (${falhas.join('; ')}). Preencha à mão ou tente de novo em instantes.`);
}

/** Endereço pelo CEP (BrasilAPI, com ViaCEP de reserva). */
export async function consultarCep(cep: string): Promise<{ cep: string; logradouro: string | null; bairro: string | null; cidade: string | null; uf: string | null }> {
  const c = cep.replace(/\D/g, '');
  if (c.length !== 8) throw new BadRequestException('CEP deve ter 8 dígitos.');
  const base1 = (process.env.BRASILAPI_URL || 'https://brasilapi.com.br/api').replace(/\/$/, '');
  try {
    const r = await buscar(`${base1}/cep/v1/${c}`);
    if ('dados' in r && r.dados) return { cep: c, logradouro: t(r.dados.street), bairro: t(r.dados.neighborhood), cidade: t(r.dados.city), uf: t(r.dados.state) };
  } catch { /* tenta a reserva */ }
  const base2 = (process.env.VIACEP_URL || 'https://viacep.com.br/ws').replace(/\/$/, '');
  const r = await buscar(`${base2}/${c}/json/`).catch(() => null);
  if (!r || !('dados' in r) || !r.dados || r.dados.erro) throw new BadRequestException('CEP não encontrado.');
  return { cep: c, logradouro: t(r.dados.logradouro), bairro: t(r.dados.bairro), cidade: t(r.dados.localidade), uf: t(r.dados.uf) };
}
