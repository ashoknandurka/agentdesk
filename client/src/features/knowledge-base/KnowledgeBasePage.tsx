import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteDocument, listDocuments, uploadDocument } from '../../api/documents';
import { getErrorMessage } from '../../api/errors';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type KnowledgeDocument,
} from '../../types/documents';
import { formatShortDate } from '../../utils/formatTime';

const STATUS_STYLES: Record<KnowledgeDocument['status'], string> = {
  ready: 'bg-emerald-50 text-emerald-700',
  processing: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-50 text-red-700',
};

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Upload policy documents the assistant answers from, and see what is indexed. */
export function KnowledgeBasePage() {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<DocumentCategory>('other');
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    listDocuments()
      .then((docs) => !cancelled && setDocuments(docs))
      .catch((error: unknown) => !cancelled && setListError(getErrorMessage(error)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleUpload(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const document = await uploadDocument({ file, category, title: title.trim() || undefined });
      setDocuments((docs) => [document, ...docs]);
      setFile(null);
      setTitle('');
      if (fileInput.current) fileInput.current.value = '';
    } catch (error) {
      setUploadError(getErrorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(doc: KnowledgeDocument) {
    if (!window.confirm(`Delete "${doc.title}"? The assistant will no longer use it.`)) return;
    try {
      await deleteDocument(doc.id);
      setDocuments((docs) => docs.filter((d) => d.id !== doc.id));
    } catch (error) {
      window.alert(getErrorMessage(error));
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <header>
          <h1 className="text-2xl font-semibold text-slate-900">Knowledge base</h1>
          <p className="mt-1 text-sm text-slate-500">
            The assistant answers policy questions only from these documents.
          </p>
        </header>

        <form
          onSubmit={handleUpload}
          className="space-y-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
        >
          <h2 className="font-medium text-slate-900">Upload a document</h2>
          <label className="block text-sm text-slate-700">
            File (PDF, TXT or Markdown, up to 10 MB)
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.txt,.md"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-indigo-700"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm text-slate-700">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm capitalize"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-slate-700">
              Title (optional)
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Taken from the file name"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          {uploadError && <p className="text-sm text-red-600">{uploadError}</p>}
          <button
            type="submit"
            disabled={!file || uploading}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? 'Processing… (this can take a minute)' : 'Upload'}
          </button>
        </form>

        <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <h2 className="border-b border-slate-200 px-5 py-3 font-medium text-slate-900">
            Documents ({documents.length})
          </h2>
          {loading && <p className="px-5 py-4 text-sm text-slate-400">Loading…</p>}
          {listError && <p className="px-5 py-4 text-sm text-red-600">{listError}</p>}
          {!loading && !listError && documents.length === 0 && (
            <p className="px-5 py-4 text-sm text-slate-400">No documents yet</p>
          )}
          <ul className="divide-y divide-slate-100">
            {documents.map((doc) => (
              <li key={doc.id} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{doc.title}</p>
                  <p className="text-xs text-slate-500">
                    {doc.fileName} · {formatSize(doc.sizeBytes)} ·{' '}
                    <span className="capitalize">{doc.category}</span>
                    {doc.pageCount ? ` · ${doc.pageCount} pages` : ''} · {doc.chunkCount} chunks ·{' '}
                    {formatShortDate(doc.createdAt)}
                  </p>
                  {doc.error && <p className="text-xs text-red-600">{doc.error}</p>}
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[doc.status]}`}>
                  {doc.status}
                </span>
                <button
                  onClick={() => void handleDelete(doc)}
                  aria-label={`Delete ${doc.title}`}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
