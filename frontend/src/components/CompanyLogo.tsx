import { useState } from 'react';

const DEFAULT_LOGO = '/images/favicon.png';

type CompanyLogoProps = {
  companyName: string;
  src?: string | null;
  className?: string;
};

export default function CompanyLogo({ companyName, src, className = '' }: CompanyLogoProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = src && failedSource !== src ? src : DEFAULT_LOGO;
  const alt = source === DEFAULT_LOGO ? `Logo não cadastrada para ${companyName}` : `Logo de ${companyName}`;

  return (
    <img
      src={source}
      alt={alt}
      className={`object-contain shrink-0 ${className}`}
      onError={() => setFailedSource(source)}
    />
  );
}
