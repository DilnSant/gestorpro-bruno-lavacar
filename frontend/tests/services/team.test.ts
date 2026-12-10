import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listTeamMembers, saveTeamMember } from '../../src/lib/services/team';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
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
      commission_percent: 5,
      active: true,
    });

    expect(insert.insert).toHaveBeenCalledWith(
      expect.objectContaining({ company_id: 'company-1', name: 'Ana' }),
    );
  });
});
