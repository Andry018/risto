import { useState, useEffect, useCallback } from 'react';
import { ArrowUp, FileText, FolderOpen, RefreshCw } from 'lucide-react';
import { useConfirm } from './ConfirmModal';
import { usePrompt } from './PromptModal';
import { useToast } from './Toast';
import Foglio from './cameriere/Foglio';
import { Vuoto } from './gestione/Pezzi';
import { btnTesta, campo, scelta } from './gestione/stile';
import { btn, btnOro } from './sala/ui';
import { staffAuthHeaders } from '../lib/supabase';

// Servito da admin-server (gira sul CT, vede /opt/risto), stessa auth del Pannello Sistema
const FILE_MANAGER_URL = '/admin/api/files';

interface FileEntry {
  name: string;
  isDirectory: boolean;
  size: number;
  modified: string;
}

export default function FileManagerView() {
  const [currentPath, setCurrentPath] = useState<string>('.');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<FileEntry | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [editing, setEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  // Solo addToast (stabile): l'oggetto di useToast() cambia a ogni toast e
  // metterlo nelle dipendenze di loadFiles causava un loop di richieste sugli errori
  const { addToast } = useToast();
  const { confirm } = useConfirm();
  const { prompt } = usePrompt();

  const api = async (action: string, path: string, data?: Record<string, unknown>) => {
    const res = await fetch(FILE_MANAGER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...staffAuthHeaders(),
      },
      body: JSON.stringify({ action, path, ...data })
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) {
      if (res.status === 401) throw new Error('Accesso negato: serve il PIN di un amministratore');
      throw new Error(body?.error || `HTTP ${res.status}`);
    }
    return body;
  };

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('list', currentPath);
      let list = res.files;
      if (!showHidden) {
        list = list.filter((f: FileEntry) => !f.name.startsWith('.'));
      }
      list.sort((a: FileEntry, b: FileEntry) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      setFiles(list);
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Caricamento fallito' });
    } finally {
      setLoading(false);
    }
  }, [currentPath, showHidden, addToast]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const navigate = (name: string) => {
    if (name === '..') {
      const parts = currentPath.split('/').filter(Boolean);
      parts.pop();
      setCurrentPath(parts.length ? parts.join('/') : '.');
    } else {
      const next = currentPath === '.' ? name : `${currentPath}/${name}`;
      setCurrentPath(next);
    }
    setSelectedFile(null);
    setEditing(false);
  };

  const openFile = async (file: FileEntry) => {
    try {
      const res = await api('read', `${currentPath}/${file.name}`);
      setFileContent(res.content);
      setEditing(false);
      setSelectedFile(file);
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Lettura fallita' });
    }
  };

  const saveFile = async () => {
    if (!selectedFile) return;
    try {
      await api('write', `${currentPath}/${selectedFile.name}`, { content: fileContent });
      addToast({ type: 'success', title: 'Salvato', message: `${selectedFile.name} aggiornato` });
      setEditing(false);
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Salvataggio fallito' });
    }
  };

  const createFile = async (isDir: boolean) => {
    const name = (await prompt({ title: isDir ? 'Nuova cartella' : 'Nuovo file', message: 'Come si chiama?' }))?.trim();
    if (!name) return;
    try {
      if (isDir) {
        await api('mkdir', `${currentPath}/${name}`);
      } else {
        await api('write', `${currentPath}/${name}`, { content: '' });
      }
      addToast({ type: 'success', title: 'Creato', message: `${name} creato` });
      loadFiles();
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Creazione fallita' });
    }
  };

  const deleteItem = async (file: FileEntry) => {
    if (!(await confirm({ title: `Eliminare ${file.name}?`, message: 'È un file del server: non si può recuperare.', confirmLabel: 'Elimina', destructive: true }))) return;
    try {
      await api('delete', `${currentPath}/${file.name}`);
      addToast({ type: 'success', title: 'Eliminato', message: `${file.name} rimosso` });
      loadFiles();
      if (selectedFile?.name === file.name) setSelectedFile(null);
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Eliminazione fallita' });
    }
  };

  const downloadFile = async (file: FileEntry) => {
    try {
      const res = await api('read', `${currentPath}/${file.name}`);
      const blob = new Blob([res.content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Download fallito' });
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 22 * 1024 * 1024) {
      e.target.value = '';
      addToast({ type: 'error', title: 'File troppo grande', message: 'Si possono caricare file fino a 22 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        await api('upload', `${currentPath}/${file.name}`, { 
          content: base64, 
          encoding: 'base64' 
        });
        addToast({ type: 'success', title: 'Caricato', message: file.name });
        loadFiles();
      } catch (e) {
        addToast({ type: 'error', title: 'Non riuscito', message: e instanceof Error ? e.message : 'Upload fallito' });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const cerca = searchQuery.trim().toLowerCase();
  const visibili = files.filter(f => f.name.toLowerCase().includes(cerca));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button onClick={() => navigate('..')} disabled={currentPath === '.'} aria-label="Cartella superiore" className={btnTesta}><ArrowUp size={21} /></button>
        <p className="flex-1 min-w-0 text-base font-semibold break-all">/{currentPath === '.' ? '' : currentPath}</p>
        <button onClick={() => void loadFiles()} disabled={loading} aria-label="Aggiorna" className={btnTesta}><RefreshCw size={19} className={loading ? 'animate-spin' : ''} /></button>
      </div>
      <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Cerca in questa cartella" aria-label="Cerca in questa cartella" className={campo} />
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void createFile(false)} className={scelta(false)}>Nuovo file</button>
        <button onClick={() => void createFile(true)} className={scelta(false)}>Nuova cartella</button>
        <label className={`${scelta(false)} inline-flex items-center cursor-pointer`}>Carica un file<input type="file" onChange={handleUpload} className="hidden" /></label>
        <button onClick={() => setShowHidden(v => !v)} aria-pressed={showHidden} className={scelta(showHidden)}>File nascosti</button>
      </div>

      {visibili.length === 0 && <Vuoto icona={<FolderOpen size={36} />} titolo={loading ? 'Carico…' : 'Niente qui'} />}
      <ul className="rounded-[20px] bg-surface divide-y divide-surface-light overflow-hidden">
        {visibili.map(f => (
          <li key={f.name}>
            <button onClick={() => f.isDirectory ? navigate(f.name) : void openFile(f)} className="w-full min-h-[60px] px-4 py-2 flex items-center gap-3 text-left active:bg-surface-light">
              {f.isDirectory ? <FolderOpen size={22} className="shrink-0 text-[#FCD34D]" /> : <FileText size={22} className="shrink-0 text-gray-400" />}
              <span className="flex-1 min-w-0">
                <span className="block text-base font-semibold break-all">{f.name}</span>
                {!f.isDirectory && <span className="block text-[15px] text-gray-400">{formatSize(f.size)}, {new Date(f.modified).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {selectedFile && (
        <Foglio
          titolo={selectedFile.name} sotto={editing ? 'Stai modificando il file' : undefined} onChiudi={() => setSelectedFile(null)} centrato largo="molto" fermo
          piede={editing ? <>
            <button onClick={() => setEditing(false)} className={`${btn} h-14 px-5`}>Annulla</button>
            <button onClick={() => void saveFile()} className={`${btnOro} flex-1 h-14 text-lg`}>Salva</button>
          </> : <>
            <button onClick={() => void deleteItem(selectedFile)} className="h-14 px-4 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97]">Elimina</button>
            <button onClick={() => void downloadFile(selectedFile)} className={`${btn} flex-1 h-14`}>Scarica</button>
            <button onClick={() => setEditing(true)} className={`${btnOro} flex-1 h-14`}>Modifica</button>
          </>}
        >
          <textarea value={fileContent} onChange={e => setFileContent(e.target.value)} readOnly={!editing} rows={18} spellCheck={false} aria-label={`Contenuto di ${selectedFile.name}`} className={`${campo} font-mono !text-[15px] whitespace-pre`} />
        </Foglio>
      )}
    </div>
  );
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} byte`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
