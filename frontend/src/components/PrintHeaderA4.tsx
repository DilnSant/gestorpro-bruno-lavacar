import type { CompanySettings } from '../lib/services/company';

type PrintHeaderA4Props = {
  tituloDocumento: string;
  numeroDocumento?: string;
  subtitulo?: string;
  empresa?: CompanySettings | null;
};

const PrintHeaderA4 = ({ tituloDocumento, numeroDocumento, subtitulo, empresa }: PrintHeaderA4Props) => {
  const identityName = empresa?.name?.trim() || 'GestorPro';
  const descriptors = [empresa?.slogan, empresa?.city_state].filter(Boolean);
  const contacts = [
    empresa?.phone ? `WhatsApp: ${empresa.phone}` : null,
    empresa?.website ? `Site: ${empresa.website}` : null,
  ].filter(Boolean);
  const social = [
    empresa?.instagram ? `Instagram: ${empresa.instagram}` : null,
    empresa?.facebook ? `Facebook: ${empresa.facebook}` : null,
  ].filter(Boolean);

  return (
    <div className="border-b-2 border-emerald-600 pb-3 mb-4">
      <div className="bg-neutral-950 text-white rounded-md p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {empresa?.logo_view_url && (
            <img
              src={empresa.logo_view_url}
              alt={`Logo ${identityName}`}
              className="w-16 h-16 object-contain rounded bg-black"
            />
          )}
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-white m-0">
              {identityName}
            </h1>
            {descriptors.length > 0 && (
              <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider m-0">
                {descriptors.join(' — ')}
              </p>
            )}
            <div className="text-[11px] text-slate-300 mt-1 space-y-0.5">
              {empresa?.address && <p className="m-0">{empresa.address}</p>}
              {contacts.length > 0 && <p className="m-0">{contacts.join(' • ')}</p>}
              {social.length > 0 && <p className="m-0">{social.join(' • ')}</p>}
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
