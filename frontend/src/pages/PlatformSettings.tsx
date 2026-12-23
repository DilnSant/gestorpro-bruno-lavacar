import { ShieldCheck } from 'lucide-react';
import PageHeader from '../components/PageHeader';

export default function PlatformSettings() {
  return <>
    <PageHeader title="Configurações da plataforma" subtitle="Informações gerais do ambiente global e das regras de acesso." />
    <section className="platform-section-card">
      <h2>Segurança e acesso</h2>
      <div className="platform-setting-row"><span className="platform-setting-icon"><ShieldCheck size={19} /></span><div><strong>Papéis de acesso</strong><p>Administrador Principal, Administrador da Empresa e Equipe. Os papéis são verificados pelo perfil protegido no Supabase.</p></div></div>
      <div className="platform-setting-row"><span className="platform-setting-icon"><ShieldCheck size={19} /></span><div><strong>Isolamento de empresas</strong><p>Os dados operacionais são separados por empresa e validados pelas políticas RLS do banco.</p></div></div>
      <div className="platform-setting-row"><span className="platform-setting-icon"><ShieldCheck size={19} /></span><div><strong>Convites</strong><p>Os administradores recebem um link individual do Supabase Auth para criar a própria senha.</p></div></div>
      <p className="platform-form-help">Não há estrutura de planos ou parâmetros globais editáveis configurada no banco atual.</p>
    </section>
  </>;
}
