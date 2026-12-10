import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  applyCompanyFilter,
  companyIdForScope,
  getCurrentProfile,
  requireRoles,
  throwServiceError,
  type QueryScope,
} from './types';

type NoteRow = Database['public']['Tables']['Note']['Row'];
type NoteType = NoteRow['type'];

export type NoteDraft = {
  title: string;
  content?: string | null;
  type: NoteType;
  related_id?: string | null;
  file_urls?: string[] | null;
};

export type NoteFile = {
  id: string;
  name: string;
  url: string;
  view_url: string;
  size: number;
  mime: string;
};

export type Note = NoteRow & { files: NoteFile[] };

const NOTE_COLUMNS =
  'id,company_id,title,content,type,related_id,file_urls,createdAt,updatedAt';
const ADMIN_ROLES = ['platform_admin', 'company_admin'] as const;

function decodeFiles(fileUrls: string | null): NoteFile[] {
  if (!fileUrls) return [];
  let urls: unknown;
  try {
    urls = JSON.parse(fileUrls);
  } catch {
    throw new Error('Os anexos desta nota estão em formato inválido.');
  }
  if (!Array.isArray(urls) || !urls.every((url) => typeof url === 'string')) {
    throw new Error('Os anexos desta nota estão em formato inválido.');
  }
  return urls.map((url, index) => {
    const name = url.split('/').filter(Boolean).at(-1) || `Anexo ${index + 1}`;
    return {
      id: url,
      name,
      url,
      view_url: url,
      size: 0,
      mime: 'application/octet-stream',
    };
  });
}

function mapNote(row: NoteRow): Note {
  return { ...row, files: decodeFiles(row.file_urls) };
}

async function getCompanyId(scope?: QueryScope) {
  const profile = await getCurrentProfile();
  requireRoles(profile, [...ADMIN_ROLES], 'Acesso restrito à administração da empresa.');
  return companyIdForScope(profile, scope);
}

async function validateRelation(
  companyId: string,
  type: NoteType,
  relatedId: string | null,
) {
  if (type === 'general' || !relatedId) return null;
  const table = type === 'client' ? 'Client' : type === 'vehicle' ? 'Vehicle' : 'ServiceOrder';
  const query = applyCompanyFilter(
    supabase.from(table).select('id,company_id').eq('id', relatedId),
    companyId,
  );
  const { data, error } = await query.maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível validar o vínculo da nota.');
  if (!data || data.company_id !== companyId) {
    throw new Error('O registro vinculado não pertence à empresa selecionada.');
  }
  return relatedId;
}

export async function listNotes(scope?: QueryScope): Promise<Note[]> {
  const companyId = await getCompanyId(scope);
  const query = applyCompanyFilter(
    supabase.from('Note').select(NOTE_COLUMNS).order('createdAt', { ascending: false }),
    companyId,
  );
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar as notas.');
  return (data ?? []).map(mapNote);
}

export async function saveNote(
  id: string | null,
  input: NoteDraft,
  scope?: QueryScope,
): Promise<Note> {
  const companyId = await getCompanyId(scope);
  const title = input.title.trim();
  if (!title) throw new Error('O título da nota é obrigatório.');
  const relatedId = await validateRelation(
    companyId,
    input.type,
    input.type === 'general' ? null : input.related_id ?? null,
  );
  const files = input.file_urls ?? [];
  if (!files.every((url) => typeof url === 'string' && url.length > 0)) {
    throw new Error('A referência de um anexo é inválida.');
  }
  const draft = {
    title,
    content: input.content?.trim() || null,
    type: input.type,
    related_id: relatedId,
    file_urls: files.length ? JSON.stringify(files) : null,
  };
  const query = id
    ? supabase.from('Note').update(draft).eq('id', id).eq('company_id', companyId)
    : supabase.from('Note').insert({ ...draft, company_id: companyId });
  const { data, error } = await query.select(NOTE_COLUMNS).maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível salvar a nota.');
  if (!data) throw new Error('Nota não encontrada ou sem permissão para alterá-la.');
  return mapNote(data);
}

export async function deleteNote(id: string, scope?: QueryScope): Promise<void> {
  const companyId = await getCompanyId(scope);
  const { error } = await supabase
    .from('Note')
    .delete()
    .eq('id', id)
    .eq('company_id', companyId);
  if (error) throwServiceError(error, 'Não foi possível excluir a nota.');
}
