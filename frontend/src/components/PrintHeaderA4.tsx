import { useCompany } from '../context/CompanyContext';

type PrintHeaderA4Props = {
  tituloDocumento: string;
  numeroDocumento?: string;
  subtitulo?: string;
};

const PrintHeaderA4 = ({ tituloDocumento, numeroDocumento, subtitulo }: PrintHeaderA4Props) => {
  const { user } = useCompany();
  const empresa = user?.company;

  return (
    <div className="border-b-2 border-emerald-600 pb-3 mb-4">
      <div className="bg-neutral-950 text-white rounded-md p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/images/logo-bruno-lavacar.png"
            alt="Bruno Lava Car"
            className="w-16 h-16 object-contain rounded bg-black"
          />
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-white m-0">
              {empresa?.name || 'Bruno Lava Car — Estética Automotiva'}
            </h1>
            <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider m-0">
              {empresa?.slogan || 'Estética Automotiva'} — {empresa?.city_state || 'Florianópolis / SC'}
            </p>
            <div className="text-[11px] text-slate-300 mt-1 space-y-0.5">
              {empresa?.address && <p className="m-0">{empresa.address}</p>}
              <p className="m-0">
                {empresa?.phone ? `WhatsApp: ${empresa.phone} • ` : ''}
                Site: {empresa?.website || 'www.brunolavacar.com.br'}
              </p>
              <p className="m-0">
                Instagram: {empresa?.instagram || '@bruno_lavacar'} • Facebook:{' '}
                {empresa?.facebook || '/brunolavacarfloripa'}
              </p>
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <span className="inline-block bg-emerald-500 text-black font-bold text-xs px-2.5 py-1 rounded uppercase">
            {tituloDocumento}
          </span>
          {numeroDocumento && (
            <p className="text-base font-extrabold text-amber-400 mt-1 mb-0 font-mono">
              {numeroDocumento}
            </p>
          )}
          {subtitulo && <p className="text-[11px] text-slate-300 mt-0.5 mb-0">{subtitulo}</p>}
        </div>
      </div>
    </div>
  );
};

export default PrintHeaderA4;
