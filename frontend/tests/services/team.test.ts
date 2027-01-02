import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteTeamMember, inviteStaff, listTeamMembers, saveTeamMember } from '../../src/lib/services/team';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), functions: { invoke: vi.fn() }, auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de equipe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.getUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });
  });

  it('denies_team_management_to_staff_before_querying_team_records', async () => {
    mocks.from.mockReturnValueOnce(
      createQuery({
        data: { id: 'user-1', role: 'staff', company_id: 'company-1' },
        error: null,
      }),
    );

    await expect(listTeamMembers()).rejects.toThrow('Acesso restrito à administração da empresa.');
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it('creates_members_only_in_the_authenticated_company', async () => {
    const profile = createQuery({
      data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' },
      error: null,
    });
    const insert = createQuery({
      data: {
        id: 'member-1',
        company_id: 'company-1',
        name: 'Ana',
        role: 'Lavador',
        email: 'ana@example.com',
        phone: null,
        commission_percent: 5,
        active: true,
        createdAt: '2026-12-10T12:00:00.000Z',
        updatedAt: '2026-12-10T12:00:00.000Z',
      },
      error: null,
    });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(insert);

    await saveTeamMember(null, {
      name: 'Ana',
      role: 'Lavador',
      email: ' Ana@Example.com ',
      commission_percent: 5,
      active: true,
    });

    expect(insert.insert).toHaveBeenCalledWith(
      expect.objectContaining({ company_id: 'company-1', name: 'Ana', email: 'ana@example.com' }),
    );
  });

  it('denies staff invitations from the platform administrator even when a company is selected', async () => {
    mocks.from.mockReturnValueOnce(createQuery({ data: { id: 'platform-1', role: 'platform_admin', company_id: null }, error: null }));
    await expect(inviteStaff('ana@example.com', 'Ana', 'member-1')).rejects.toThrow('Somente administradores da empresa podem convidar acessos de equipe.');
    expect(mocks.functions.invoke).not.toHaveBeenCalled();
  });

  it('derives the invitation tenant from the authenticated company administrator', async () => {
    mocks.from.mockReturnValueOnce(createQuery({ data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' }, error: null }));
    mocks.functions.invoke.mockResolvedValueOnce({ error: null });
    await inviteStaff('ana@example.com', 'Ana', 'member-1');
    expect(mocks.functions.invoke).toHaveBeenCalledWith('invite-staff', {
      body: { email: 'ana@example.com', name: 'Ana', team_member_id: 'member-1' },
    });
  });

  it('rejects an empty persisted team member id before invoking the Edge Function', async () => {
    mocks.from.mockReturnValueOnce(createQuery({ data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' }, error: null }));

    await expect(inviteStaff('ana@example.com', 'Ana', ' ')).rejects.toThrow('Salve o responsável antes de enviar o convite.');
    expect(mocks.functions.invoke).not.toHaveBeenCalled();
  });

  it('does not report deletion success when no team member row was deleted', async () => {
    const profile = createQuery({ data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' }, error: null });
    const deletion = createQuery({ data: null, error: null });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(deletion);

    await expect(deleteTeamMember('missing-member')).rejects.toThrow('Responsável não encontrado ou sem permissão para removê-lo.');

    expect(deletion.delete).toHaveBeenCalledOnce();
    expect(deletion.eq).toHaveBeenNthCalledWith(1, 'id', 'missing-member');
    expect(deletion.eq).toHaveBeenNthCalledWith(2, 'company_id', 'company-1');
    expect(deletion.select).toHaveBeenCalledWith('id');
  });

  it('surfaces Supabase deletion errors through the service error mapping', async () => {
    const profile = createQuery({ data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' }, error: null });
    const deletion = createQuery({ data: null, error: { code: '42501', message: 'row-level security denied' } });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(deletion);

    await expect(deleteTeamMember('member-1')).rejects.toThrow('Você não tem permissão para realizar esta operação.');
  });
});
