import { prisma } from '../src/prisma';
import { gerarHash } from '../src/lib/auth';
import { garantirCatalogoInicial } from '../src/lib/seedBrunoLavaCar';

async function main() {
  let company = await prisma.company.findFirst({
    where: { name: { contains: 'Bruno Lava Car' } },
  });

  if (!company) {
    company = await prisma.company.create({
      data: {
        name: 'Bruno Lava Car — Estética Automotiva',
        slogan: 'Estética Automotiva',
        primary_color: '#22C55E',
        city_state: 'Florianópolis / SC',
        website: 'https://www.brunolavacar.com.br/',
        instagram: '@bruno_lavacar',
        facebook: '/brunolavacarfloripa',
        logo_url: '/images/logo-bruno-lavacar.png',
      },
    });
  }

  const adminEmail = 'admin@brunolavacar.com.br';
  const adminExiste = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!adminExiste) {
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: 'Bruno (Gestor)',
        password: await gerarHash('Bruno@2026'),
        role: 'admin',
        company_id: company.id,
        password_changed_at: new Date(),
      },
    });
  }

  const funcEmail = 'equipe@brunolavacar.com.br';
  const funcExiste = await prisma.user.findUnique({ where: { email: funcEmail } });
  if (!funcExiste) {
    await prisma.user.create({
      data: {
        email: funcEmail,
        name: 'Equipe Operacional',
        password: await gerarHash('Equipe@2026'),
        role: 'funcionario',
        company_id: company.id,
        password_changed_at: new Date(),
      },
    });
  }

  await garantirCatalogoInicial(company.id);

  console.log('Seed Bruno Lava Car concluído com sucesso!');
}

main()
  .catch((err) => {
    console.error('Erro no seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
