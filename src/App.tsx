import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Copy,
  Folder,
  FolderPlus,
  FileText,
  GraduationCap,
  Upload,
  Download,
  Users,
  Link2,
  Maximize2,
  Minimize2,
  LoaderCircle,
  LogOut,
  Moon,
  Plus,
  Sun,
  ZoomIn,
  ZoomOut,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { getLocalFile } from './lib/localFiles'
import './App.css'

type Materie = {
  id: string
  nume: string
  culoare: string
}

type Material = {
  id: string
  materie_id: string
  titlu: string
  tip: 'notita' | 'link' | 'fisier'
  continut: string
  este_public: boolean
  cod_share: string | null
  created_at?: string
}

type FileMaterialInfo = {
  path?: string
  url?: string
  name: string
  type: string
  size: number
  localFileId?: string
}

type Sesiune = {
  id: string
  materie_id: string
  subiect: string
  data_programata: string
  durata_min: number
  material_id: string | null
  finalizata: boolean
}

type ToastState = { message: string; kind: 'success' | 'error' } | null
type Tab = 'program' | 'materiale' | 'partajate'
type Subfolder = { id: string; materie_id: string; nume: string }

const palette = ['#7c6cf2', '#f0a15b', '#56a98b', '#e57689', '#65a2d8', '#b48ad8']

function App() {
  return (
    <Routes>
      <Route path="/share/:cod" element={<PublicSharePage />} />
      <Route path="*" element={<StudyApp />} />
    </Routes>
  )
}

function StudyApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('pascupas:theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [tab, setTab] = useState<Tab>('program')
  const [materii, setMaterii] = useState<Materie[]>([])
  const [materiale, setMateriale] = useState<Material[]>([])
  const [sesiuni, setSesiuni] = useState<Sesiune[]>([])
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<ToastState>(null)
  const [modal, setModal] = useState<'materie' | 'material' | 'sesiune' | 'salveaza' | 'folder' | 'utilizatori' | null>(null)
  const [activeMaterial, setActiveMaterial] = useState<Material | null>(null)
  const [subfolders, setSubfolders] = useState<Subfolder[]>([])

  const notify = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind })
    window.setTimeout(() => setToast(null), 3200)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('pascupas:theme', theme)
    } catch {
      notify('Preferința temei nu a putut fi salvată pe acest dispozitiv.', 'error')
    }
  }, [notify, theme])

  useEffect(() => {
    if (!supabase) {
      return
    }
    let active = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) notify(error.message, 'error')
      setUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null)
      setAuthReady(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? { id: session.user.id, email: session.user.email } : null)
      if (!session) {
        setMaterii([])
        setMateriale([])
        setSesiuni([])
      }
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [notify])

  const loadData = useCallback(async () => {
    const client = supabase
    if (!client || !user) return
    setLoading(true)
    try {
      const [subjects, resources, sessions] = await Promise.all([
        client.from('materii').select('*').eq('user_id', user.id).order('nume'),
        client.from('materiale').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        client.from('sesiuni_studiu').select('*').eq('user_id', user.id).order('data_programata'),
      ])
      const firstError = subjects.error ?? resources.error ?? sessions.error
      if (firstError) notify(`Nu am putut încărca datele: ${firstError.message}`, 'error')
      else {
        setMaterii((subjects.data ?? []) as Materie[])
        setMateriale((resources.data ?? []) as Material[])
        const remoteSessions = (sessions.data ?? []) as Sesiune[]
        const localSessions = readLocalSessions(user.id)
        setSesiuni([...remoteSessions, ...localSessions.filter((local) =>
          !remoteSessions.some((remote) => remote.id === local.id)
        )].sort((a, b) => new Date(a.data_programata).getTime() - new Date(b.data_programata).getTime()))
      }
    } catch (error) {
      notify(`Nu am putut încărca datele: ${error instanceof Error ? error.message : 'eroare de rețea'}`, 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, user])

  useEffect(() => {
    if (user) void loadData()
  }, [loadData, user])

  useEffect(() => {
    if (user) setSubfolders(readSubfolders(user.id))
  }, [user])

  if (!authReady) return <LoadingPage />
  if (!supabase) return <ConfigurationNotice />
  if (!user) return <AuthPage onNotify={notify} />

  const doSignOut = async () => {
    const client = supabase
    if (!client) return
    const { error } = await client.auth.signOut()
    if (error) notify(`Deconectarea a eșuat: ${error.message}`, 'error')
    else notify('Te-ai deconectat.')
  }

  const addSubject = async (name: string, color: string) => {
    const client = supabase
    if (!client) throw new Error('Conexiunea cu serviciul nu este disponibilă.')
    const { error } = await client.from('materii').insert({ user_id: user.id, nume: name, culoare: color })
    if (error) throw error
    await loadData()
    notify('Materia a fost adăugată.')
    setModal(null)
  }

  const addFolder = async (materieId: string, name: string) => {
    const folder: Subfolder = { id: crypto.randomUUID(), materie_id: materieId, nume: name.trim() }
    const next = [...subfolders, folder]
    writeSubfolders(user.id, next)
    setSubfolders(next)
    notify('Subfolderul a fost creat.')
    setModal(null)
  }

  const addMaterial = async (values: {
    materie_id: string
    titlu: string
    tip: 'notita' | 'link' | 'fisier'
    continut: string
    file?: File
    folder_id?: string
  }) => {
    const client = supabase
    if (!client) throw new Error('Conexiunea cu serviciul nu este disponibilă.')
    let continut = values.continut
    if (values.tip === 'fisier') {
      if (!values.file) throw new Error('Alege un fișier de încărcat.')
      if (values.file.size > 10 * 1024 * 1024) throw new Error('Fișierul depășește limita de 10 MB.')
      const path = `${user.id}/${Date.now()}_${values.file.name}`
      const { error: uploadError } = await client.storage.from('materiale').upload(path, values.file, {
        cacheControl: '3600',
        upsert: false,
      })
      if (uploadError) throw new Error(explainStorageError(uploadError.message))
      const { data } = client.storage.from('materiale').getPublicUrl(path)
      continut = JSON.stringify({
        path,
        url: data.publicUrl,
        name: values.file.name,
        type: values.file.type,
        size: values.file.size,
      })
    }
    const { data: inserted, error } = await client.from('materiale').insert({
      user_id: user.id,
      materie_id: values.materie_id,
      titlu: values.titlu,
      tip: values.tip,
      continut,
      este_public: false,
      cod_share: null,
    }).select('id').maybeSingle()
    if (error) {
      if (values.tip === 'fisier') {
        const info = getFileMaterialInfo(continut)
        if (info?.path) {
          const { error: cleanupError } = await client.storage.from('materiale').remove([info.path])
          if (cleanupError) {
            throw new Error(`Materialul nu a putut fi salvat în listă (${error.message}), iar fișierul încărcat nu a putut fi șters din stocare (${cleanupError.message}).`)
          }
        }
      }
      throw error
    }
    if (inserted && values.folder_id) writeMaterialFolder(user.id, inserted.id, values.folder_id)
    await loadData()
    notify('Materialul a fost salvat.')
    setModal(null)
  }

  const shareMaterial = async (material: Material) => {
    if (material.tip === 'fisier') {
      const info = getFileMaterialInfo(material.continut)
      if (!info) {
        notify('Fișierul nu poate fi partajat.', 'error')
        return
      }
      if (info.localFileId) {
        notify('Fișierele păstrate local nu pot fi incluse într-un link public.', 'error')
        return
      }
    }
    const client = supabase
    if (!client) return
    const code = material.cod_share || crypto.randomUUID()
    const { error } = await client
      .from('materiale')
      .update({ este_public: true, cod_share: code })
      .eq('id', material.id)
      .eq('user_id', user.id)
    if (error) {
      notify(`Partajarea a eșuat: ${error.message}`, 'error')
      return
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/share/${code}`)
      notify('Linkul a fost copiat în clipboard.')
    } catch (error) {
      notify(`Materialul este public, dar copierea linkului a eșuat: ${error instanceof Error ? error.message : 'clipboard indisponibil'}`, 'error')
    }
    await loadData()
  }

  const stopSharing = async (material: Material) => {
    const client = supabase
    if (!client) return
    const { error } = await client
      .from('materiale')
      .update({ este_public: false })
      .eq('id', material.id)
      .eq('user_id', user.id)
    if (error) notify(`Oprirea partajării a eșuat: ${error.message}`, 'error')
    else {
      await loadData()
      notify('Partajarea a fost oprită.')
    }
  }

  const deleteMaterial = async (material: Material) => {
    if (!window.confirm(`Ștergi „${material.titlu}”? Această acțiune nu poate fi anulată.`)) return
    const client = supabase
    if (!client) return
    const fileInfo = material.tip === 'fisier' ? getFileMaterialInfo(material.continut) : null
    if (fileInfo?.path && fileInfo.path.split('/')[0] === user.id && !fileInfo.localFileId) {
      const { error: storageError } = await client.storage.from('materiale').remove([fileInfo.path])
      if (storageError) {
        notify(`Fișierul nu a putut fi șters din stocare: ${storageError.message}`, 'error')
        return
      }
    }
    const { error } = await client.from('materiale').delete().eq('id', material.id).eq('user_id', user.id)
    if (error) {
      notify(`Materialul nu a putut fi șters: ${error.message}`, 'error')
      return
    }
    setMateriale((current) => current.filter((item) => item.id !== material.id))
    notify('Materialul a fost șters.')
  }

  const addSession = async (values: {
    materie_id: string
    subiect: string
    data_programata: string
    durata_min: number
    material_id: string | null
  }) => {
    if (!values.materie_id || !values.subiect.trim()) {
      throw new Error('Completează materia și subiectul sesiunii.')
    }
    const scheduledDate = new Date(values.data_programata)
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new Error('Alege o dată și o oră valide.')
    }
    const duration = Number(values.durata_min)
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Alege o durată validă.')
    }
    const client = supabase
    if (!client) throw new Error('Conexiunea cu serviciul nu este disponibilă.')
    const payload = {
      user_id: user.id,
      materie_id: values.materie_id,
      subiect: values.subiect.trim(),
      data_programata: scheduledDate.toISOString(),
      durata_min: duration,
      material_id: values.material_id,
      finalizata: false,
    }
    const { error } = await client.from('sesiuni_studiu').insert(payload)
    if (error) {
      const localSession: Sesiune = {
        id: crypto.randomUUID(),
        materie_id: payload.materie_id,
        subiect: payload.subiect,
        data_programata: payload.data_programata,
        durata_min: payload.durata_min,
        material_id: payload.material_id,
        finalizata: false,
      }
      writeLocalSession(user.id, localSession)
      setSesiuni((current) => [...current, localSession].sort((a, b) =>
        new Date(a.data_programata).getTime() - new Date(b.data_programata).getTime()
      ))
      notify('Sesiunea a fost salvată local pe acest dispozitiv.')
    } else {
      await loadData()
      notify('Sesiunea a fost adăugată în program.')
    }
    setModal(null)
  }

  const markSession = async (session: Sesiune) => {
    const client = supabase
    if (!client) return
    const localSession = readLocalSessions(user.id).find((item) => item.id === session.id)
    if (localSession) {
      const updated = { ...localSession, finalizata: !localSession.finalizata }
      writeLocalSession(user.id, updated)
      setSesiuni((current) => current.map((item) => item.id === updated.id ? updated : item))
      return
    }
    const { error } = await client
      .from('sesiuni_studiu')
      .update({ finalizata: !session.finalizata })
      .eq('id', session.id)
      .eq('user_id', user.id)
    if (error) notify(`Actualizarea sesiunii a eșuat: ${error.message}`, 'error')
    else await loadData()
  }

  const createSampleData = async () => {
    const client = supabase
    if (!client) throw new Error('Conexiunea cu serviciul nu este disponibilă.')
    const subjectsToCreate = [
      { nume: 'Matematică', culoare: '#7c6cf2' },
      { nume: 'Română', culoare: '#e57689' },
      { nume: 'Fizică', culoare: '#65a2d8' },
    ]
    const { data: createdSubjects, error: subjectsError } = await client
      .from('materii')
      .insert(subjectsToCreate.map((subject) => ({ ...subject, user_id: user.id })))
      .select()
    if (subjectsError) throw subjectsError
    const ids = (createdSubjects ?? []) as Materie[]
    const math = ids.find((subject) => subject.nume === 'Matematică')
    const romanian = ids.find((subject) => subject.nume === 'Română')
    if (!math || !romanian) throw new Error('Materiile de exemplu nu au putut fi identificate.')

    const { error: resourcesError } = await client.from('materiale').insert([
      { user_id: user.id, materie_id: math.id, titlu: 'Ecuații de gradul al doilea', tip: 'notita', continut: 'Forma generală: ax² + bx + c = 0. Discriminantul Δ = b² − 4ac ne ajută să aflăm numărul soluțiilor.', este_public: false },
      { user_id: user.id, materie_id: romanian.id, titlu: 'Figuri de stil', tip: 'notita', continut: 'Metafora, comparația și personificarea dau expresivitate textului literar.', este_public: false },
    ])
    if (resourcesError) throw resourcesError

    const today = new Date()
    today.setHours(9, 0, 0, 0)
    const laterToday = new Date(today)
    laterToday.setHours(11, 0, 0, 0)
    const { error: sessionsError } = await client.from('sesiuni_studiu').insert([
      { user_id: user.id, materie_id: math.id, subiect: 'Exerciții cu ecuații', data_programata: today.toISOString(), durata_min: 30, finalizata: false },
      { user_id: user.id, materie_id: romanian.id, subiect: 'Recapitulare figuri de stil', data_programata: laterToday.toISOString(), durata_min: 25, finalizata: false },
    ])
    if (sessionsError) throw sessionsError
    await loadData()
    notify('Datele de exemplu au fost adăugate. Spor la învățat!')
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <Link className="brand" to="/" aria-label="Acasă">
          <span className="brand-icon"><GraduationCap size={21} strokeWidth={2.2} /></span>
          <span>pas<span className="brand-accent">cu</span>pas</span>
        </Link>
        <div className="header-right">
          <span className="welcome-label">Bună, {user.email?.split('@')[0] ?? 'elev'}!</span>
          <button className="icon-button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} title={theme === 'light' ? 'Activează tema întunecată' : 'Activează tema luminoasă'} aria-label={theme === 'light' ? 'Activează tema întunecată' : 'Activează tema luminoasă'}>
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button className="icon-button" onClick={() => setModal('utilizatori')} title="Caută utilizatori" aria-label="Caută utilizatori"><Users size={18} /></button>
          <button className="icon-button logout-button" onClick={doSignOut} title="Deconectare" aria-label="Deconectare">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className="main-content">
        {tab === 'program' && (
          <ProgramPage
            materii={materii}
            materiale={materiale}
            sesiuni={sesiuni}
            onAdd={() => setModal('sesiune')}
            onMark={markSession}
            onOpenMaterial={setActiveMaterial}
            onCreateSamples={async () => {
              try { await createSampleData() }
              catch (error) { notify(`Încărcarea datelor a eșuat: ${error instanceof Error ? error.message : 'eroare necunoscută'}`, 'error') }
            }}
            loading={loading}
          />
        )}
        {tab === 'materiale' && (
          <MaterialsPage
            materii={materii}
            materiale={materiale}
            subfolders={subfolders}
            userId={user.id}
            onAddSubject={() => setModal('materie')}
            onAddFolder={() => setModal('folder')}
            onAddMaterial={() => setModal('material')}
            onShare={shareMaterial}
            onDelete={deleteMaterial}
            onOpen={setActiveMaterial}
            loading={loading}
          />
        )}
        {tab === 'partajate' && (
          <SharedPage
            materii={materii}
            materiale={materiale.filter((material) => material.este_public)}
            onShare={shareMaterial}
            onStop={stopSharing}
            loading={loading}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navigare principală">
        <NavItem active={tab === 'program'} onClick={() => setTab('program')} icon={<CalendarDays size={20} />} label="Program" />
        <NavItem active={tab === 'materiale'} onClick={() => setTab('materiale')} icon={<BookOpen size={20} />} label="Materiale" />
        <NavItem active={tab === 'partajate'} onClick={() => setTab('partajate')} icon={<Share2 size={20} />} label="Partajate" />
      </nav>

      {modal === 'materie' && <SubjectModal onClose={() => setModal(null)} onSubmit={addSubject} />}
      {modal === 'folder' && <FolderModal materii={materii} onClose={() => setModal(null)} onSubmit={addFolder} />}
      {modal === 'material' && <MaterialModal materii={materii} subfolders={subfolders} onClose={() => setModal(null)} onSubmit={addMaterial} />}
      {modal === 'sesiune' && <SessionModal materii={materii} materiale={materiale} onClose={() => setModal(null)} onSubmit={addSession} />}
      {modal === 'utilizatori' && <UserSearchModal onClose={() => setModal(null)} />}
      {activeMaterial && <MaterialDetail material={activeMaterial} subject={materii.find((item) => item.id === activeMaterial.materie_id)} materiale={materiale} userId={user.id} onClose={() => setActiveMaterial(null)} />}
      {toast && <Toast toast={toast} />}
    </div>
  )
}

function NavItem({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button className={`nav-item${active ? ' active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <span className="nav-icon">{icon}</span><span>{label}</span>
    </button>
  )
}

function ProgramPage({
  materii, materiale, sesiuni, onAdd, onMark, onOpenMaterial, onCreateSamples, loading,
}: {
  materii: Materie[]; materiale: Material[]; sesiuni: Sesiune[]; onAdd: () => void
  onMark: (session: Sesiune) => void; onOpenMaterial: (material: Material) => void
  onCreateSamples: () => void; loading: boolean
}) {
  const [referenceDate] = useState(() => new Date())
  const todayKey = referenceDate.toDateString()
  const today = sesiuni.filter((session) => new Date(session.data_programata).toDateString() === todayKey)
  const upcoming = sesiuni.filter((session) => new Date(session.data_programata).toDateString() !== todayKey && new Date(session.data_programata) >= referenceDate)
  const subjectFor = (id: string) => materii.find((subject) => subject.id === id)
  const todayLabel = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' }).format(referenceDate)

  return (
    <>
      <section className="welcome-card">
        <div className="welcome-copy">
          <span className="eyebrow"><Sparkles size={14} /> UN PAS MIC, O REUȘITĂ MARE</span>
          <h1>Înveți în ritmul tău.</h1>
          <p>Un loc al tău pentru idei, planuri și progres.</p>
        </div>
        <div className="welcome-illustration" aria-hidden="true">
          <span className="illustration-sun" /><span className="illustration-book"><BookOpen size={40} /></span>
          <span className="illustration-spark">✳</span>
        </div>
      </section>

      <div className="page-heading">
        <div><p className="eyebrow muted">{todayLabel}</p><h2>Programul tău</h2></div>
        <button className="button button-primary" onClick={onAdd}><Plus size={18} /> Adaugă sesiune</button>
      </div>

      {materii.length === 0 && !loading && (
        <section className="empty-start">
          <div className="empty-icon"><Sparkles size={22} /></div>
          <div className="empty-copy"><h3>Hai să pregătim spațiul tău de învățat</h3><p>Încarcă un set de exemple și explorează toate funcțiile aplicației.</p></div>
          <button className="button button-primary" onClick={onCreateSamples}><ArrowDownToLine size={17} /> Încarcă date de exemplu</button>
        </section>
      )}

      <div className="schedule-grid">
        <section className="schedule-section">
          <div className="section-title"><h3><span className="title-dot today-dot" /> Azi</h3><span className="count-pill">{today.length}</span></div>
          {loading ? <LoadingInline /> : today.length ? (
            <div className="session-list">{today.map((session) => (
              <SessionCard key={session.id} session={session} subject={subjectFor(session.materie_id)} material={materiale.find((item) => item.id === session.material_id)} onMark={onMark} onOpenMaterial={onOpenMaterial} />
            ))}</div>
          ) : <EmptyState title="Nicio sesiune pentru azi" text="Adaugă o sesiune scurtă și începe de aici." />}
        </section>
        <section className="schedule-section">
          <div className="section-title"><h3><span className="title-dot upcoming-dot" /> Urmează</h3><span className="count-pill">{upcoming.length}</span></div>
          {loading ? <LoadingInline /> : upcoming.length ? (
            <div className="session-list">{upcoming.map((session) => (
              <SessionCard key={session.id} session={session} subject={subjectFor(session.materie_id)} material={materiale.find((item) => item.id === session.material_id)} onMark={onMark} onOpenMaterial={onOpenMaterial} showDate />
            ))}</div>
          ) : <EmptyState title="Ești la zi" text="Sesiunile viitoare vor apărea aici." />}
        </section>
      </div>
    </>
  )
}

function SessionCard({ session, subject, material, onMark, onOpenMaterial, showDate = false }: {
  session: Sesiune; subject?: Materie; material?: Material; onMark: (session: Sesiune) => void
  onOpenMaterial: (material: Material) => void; showDate?: boolean
}) {
  const date = useMemo(() => new Date(session.data_programata), [session.data_programata])
  return (
    <article className={`session-card${session.finalizata ? ' completed' : ''}`}>
      <button className={`session-check${session.finalizata ? ' checked' : ''}`} onClick={() => onMark(session)} aria-label={session.finalizata ? 'Marchează ca nefinalizată' : 'Marchează ca finalizată'}>
        {session.finalizata && <Check size={14} />}
      </button>
      <div className="session-main">
        <div className="session-meta">
          <span className="subject-tag" style={{ '--subject-color': subject?.culoare ?? '#7c6cf2' } as React.CSSProperties}>{subject?.nume ?? 'Materie'}</span>
          {showDate && <span className="session-time">{date.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })}</span>}
        </div>
        <h4>{session.subiect}</h4>
        <div className="session-footer"><span><Clock3 size={14} /> {date.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })} · {session.durata_min} min</span>
          {material && <button className="attached-link" onClick={() => onOpenMaterial(material)}><FileText size={14} /> Material atașat</button>}
        </div>
      </div>
    </article>
  )
}

function MaterialsPage({ materii, materiale, subfolders, userId, onAddSubject, onAddFolder, onAddMaterial, onShare, onDelete, onOpen, loading }: {
  materii: Materie[]; materiale: Material[]; subfolders: Subfolder[]; userId: string
  onAddSubject: () => void; onAddFolder: () => void; onAddMaterial: () => void
  onShare: (material: Material) => void; onDelete: (material: Material) => void
  onOpen: (material: Material) => void; loading: boolean
}) {
  const [selected, setSelected] = useState('toate')
  const [selectedFolder, setSelectedFolder] = useState('toate')
  const [search, setSearch] = useState('')
  const visible = useMemo(() => materiale.filter((item) => {
    const matchesSubject = selected === 'toate' || item.materie_id === selected
    const folderId = readMaterialFolder(userId, item.id)
    const matchesFolder = selectedFolder === 'toate' || (selectedFolder === 'farafolder' ? !folderId : folderId === selectedFolder)
    const matchesSearch = `${item.titlu} ${item.continut}`.toLowerCase().includes(search.toLowerCase())
    return matchesSubject && matchesFolder && matchesSearch
  }), [materiale, search, selected, selectedFolder, userId])
  const subjectFor = (id: string) => materii.find((subject) => subject.id === id)

  return (
    <>
      <div className="page-heading material-heading">
        <div><p className="eyebrow muted">COLECȚIA TA</p><h2>Materiale de învățat</h2><p className="heading-subtitle">Păstrează aproape tot ce te ajută să înțelegi.</p></div>
        <div className="heading-actions"><button className="button button-secondary" onClick={onAddSubject}><Plus size={17} /> Materie</button><button className="button button-secondary" onClick={onAddFolder} disabled={!materii.length}><FolderPlus size={17} /> Subfolder</button><button className="button button-primary" onClick={onAddMaterial} disabled={!materii.length}><Plus size={18} /> Material</button></div>
      </div>

      {!materii.length && !loading && <EmptyState title="Începe cu o materie" text="Adaugă o materie pentru a-ți organiza materialele." action={<button className="button button-primary" onClick={onAddSubject}><Plus size={17} /> Adaugă materie</button>} />}
      {materii.length > 0 && (
        <>
          <div className="materials-toolbar">
            <div className="subject-filters">
              <button className={`filter-chip${selected === 'toate' ? ' selected' : ''}`} onClick={() => setSelected('toate')}>Toate <span>{materiale.length}</span></button>
              {materii.map((subject) => <button key={subject.id} className={`filter-chip${selected === subject.id ? ' selected' : ''}`} onClick={() => { setSelected(subject.id); setSelectedFolder('toate') }}><i style={{ backgroundColor: subject.culoare }} />{subject.nume}</button>)}
            </div>
            <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Caută în materiale..." /><kbd>⌘ K</kbd></label>
          </div>
          {selected !== 'toate' && (
            <div className="folder-toolbar" aria-label="Subfoldere">
              <button className={`folder-chip${selectedFolder === 'toate' ? ' selected' : ''}`} onClick={() => setSelectedFolder('toate')}><Folder size={15} /> Toate</button>
              {subfolders.filter((folder) => folder.materie_id === selected).map((folder) => (
                <button key={folder.id} className={`folder-chip${selectedFolder === folder.id ? ' selected' : ''}`} onClick={() => setSelectedFolder(folder.id)}><Folder size={15} /> {folder.nume}</button>
              ))}
              <button className={`folder-chip${selectedFolder === 'farafolder' ? ' selected' : ''}`} onClick={() => setSelectedFolder('farafolder')}><FileText size={15} /> Fără subfolder</button>
            </div>
          )}
          {loading ? <LoadingInline /> : visible.length ? (
            <div className="material-grid">{visible.map((material) => {
              return <MaterialCard
                key={material.id}
                material={material}
                subject={subjectFor(material.materie_id)}
                onShare={onShare}
                onDelete={onDelete}
                onOpen={onOpen}
              />
            })}</div>
          ) : <EmptyState title="Nu am găsit materiale" text={search ? 'Încearcă alt cuvânt sau schimbă filtrul.' : 'Adaugă primul material pentru această materie.'} />}
        </>
      )}
    </>
  )
}

function MaterialCard({ material, subject, onShare, onDelete, onOpen }: {
  material: Material
  subject?: Materie
  onShare: (material: Material) => void
  onDelete: (material: Material) => void
  onOpen: (material: Material) => void
}) {
  const [previewUrl, setPreviewUrl] = useState('')
  const fileInfo = material.tip === 'fisier' ? getFileMaterialInfo(material.continut) : null
  const fileUrl = fileInfo ? getFileMaterialUrl(fileInfo) : ''

  useEffect(() => {
    if (material.tip !== 'fisier') return
    let active = true
    let objectUrl = ''
    setPreviewUrl('')
    if (fileUrl && fileInfo?.type.startsWith('image/')) {
      setPreviewUrl(fileUrl)
    } else if (fileInfo?.localFileId && fileInfo.type.startsWith('image/')) {
      void getLocalFile(fileInfo.localFileId).then((record) => {
        if (!active || !record) return
        objectUrl = URL.createObjectURL(record.blob)
        setPreviewUrl(objectUrl)
      })
    }
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [fileInfo?.localFileId, fileInfo?.type, fileUrl, material.tip])

  const typeLabel = material.tip === 'link' ? 'Link' : material.tip === 'fisier' ? 'Fișier' : 'Notiță'
  return (
    <article className="material-card">
      <div className="material-card-top">
        {previewUrl ? (
          <img className="material-image-preview" src={previewUrl} alt={fileInfo?.name ?? material.titlu} />
        ) : fileUrl && (fileInfo?.type === 'application/pdf' || fileInfo?.name.toLowerCase().endsWith('.pdf')) ? (
          <iframe className="material-pdf-preview" src={fileUrl} title={`Previzualizare ${fileInfo.name}`} />
        ) : (
          <span className="material-type-icon" style={{ '--subject-color': subject?.culoare ?? '#7c6cf2' } as React.CSSProperties}>
            {material.tip === 'link' ? <Link2 size={19} /> : <FileText size={19} />}
          </span>
        )}
        {material.este_public && <span className="public-label"><span /> Public</span>}
      </div>
      <button className="material-card-copy" onClick={() => onOpen(material)}>
        <span className="subject-name" style={{ color: subject?.culoare ?? '#7c6cf2' }}>{subject?.nume ?? 'Materie'} · {typeLabel}</span>
        <h3>{material.titlu}</h3>
        {material.tip === 'fisier' ? (
          <p className="material-file-name">{fileInfo?.name || 'Fișier'}</p>
        ) : (
          <p>{material.continut}</p>
        )}
      </button>
      <div className="material-card-actions">
        {material.tip === 'fisier' && fileUrl ? (
          <a className="text-button material-file-action" href={fileUrl} target="_blank" rel="noreferrer" aria-label={`Deschide sau descarcă ${fileInfo?.name ?? material.titlu}`}><Download size={14} /> Deschide / Descarcă fișierul</a>
        ) : (
          <button className="text-button" onClick={() => onOpen(material)}>Deschide <ArrowLeft className="arrow-rotated" size={14} /></button>
        )}
        {material.tip !== 'fisier' || !isLocalFileMaterial(material) ? (
          <button className="share-button" onClick={() => onShare(material)} title="Generează link și copiază"><Share2 size={15} /> Trimite</button>
        ) : null}
        <button className="text-button material-delete-button" onClick={() => onDelete(material)} aria-label={`Șterge ${material.titlu}`} title="Șterge materialul"><Trash2 size={15} /></button>
      </div>
    </article>
  )
}

function SharedPage({ materii, materiale, onShare, onStop, loading }: {
  materii: Materie[]; materiale: Material[]; onShare: (material: Material) => void
  onStop: (material: Material) => void; loading: boolean
}) {
  const subjectFor = (id: string) => materii.find((subject) => subject.id === id)
  return (
    <>
      <div className="page-heading"><div><p className="eyebrow muted">LINKURI PUBLICE</p><h2>Partajate cu alții</h2><p className="heading-subtitle">Materialele tale, gata de trimis mai departe.</p></div></div>
      {loading ? <LoadingInline /> : materiale.length ? (
        <div className="shared-list">{materiale.map((material) => {
          const subject = subjectFor(material.materie_id)
          return <article className="shared-card" key={material.id}>
            <span className="material-type-icon small" style={{ '--subject-color': subject?.culoare ?? '#7c6cf2' } as React.CSSProperties}>{material.tip === 'link' ? <Link2 size={18} /> : <FileText size={18} />}</span>
            <div className="shared-info"><h3>{material.titlu}</h3><p><span style={{ color: subject?.culoare ?? '#7c6cf2' }}>{subject?.nume ?? 'Materie'}</span> · {material.tip === 'link' ? 'Link' : material.tip === 'fisier' ? 'Fișier' : 'Notiță'}</p><span className="share-url">{window.location.origin}/share/{material.cod_share}</span></div>
            <div className="shared-actions"><button className="button button-secondary compact" onClick={() => onShare(material)}><Copy size={15} /> Copiază linkul</button><button className="stop-share" onClick={() => onStop(material)}>Oprește</button></div>
          </article>
        })}</div>
      ) : <EmptyState title="Niciun material partajat" text="Când apeși „Trimite” pe un material, linkul său va apărea aici." />}
    </>
  )
}

function AuthPage({ onNotify }: { onNotify: (message: string, kind?: 'success' | 'error') => void }) {
  const navigate = useNavigate()
  const location = useLocation()
  const destination = (location.state as { from?: string } | null)?.from ?? '/'
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastState>(null)
  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind })
    onNotify(message, kind)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const client = supabase
    if (!client) return
    setBusy(true)
    try {
      const result = register
        ? await client.auth.signUp({ email, password })
        : await client.auth.signInWithPassword({ email, password })
      if (result.error) notify(result.error.message, 'error')
      else if (register && !result.data.session) notify('Cont creat. Verifică emailul pentru confirmare.')
      else {
        const currentUser = result.data.user
        if (currentUser) {
          try {
            await client.from('profiles').upsert({
              id: currentUser.id,
              email: currentUser.email ?? '',
              nume: currentUser.email?.split('@')[0] ?? 'Utilizator',
            }, { onConflict: 'id' })
          } catch {
            // Profilul poate lipsi până este configurat directorul utilizatorilor.
          }
        }
        notify(register ? 'Contul tău este pregătit!' : 'Bine ai revenit!')
        navigate(destination)
      }
    } catch (error) {
      notify(`Autentificarea a eșuat: ${error instanceof Error ? error.message : 'eroare de rețea'}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand"><Link className="brand" to="/"><span className="brand-icon"><GraduationCap size={21} /></span><span>pas<span className="brand-accent">cu</span>pas</span></Link></div>
      <div className="auth-layout">
        <section className="auth-intro"><span className="eyebrow"><Sparkles size={14} /> LOCUL TĂU PENTRU IDEI MARI</span><h1>Fiecare pas<br />te duce mai<br /><span>departe.</span></h1><p>Organizează-ți învățarea, păstrează-ți ideile și bucură-te de progresul tău.</p>
          <div className="auth-doodle"><span className="doodle-circle" /><BookOpen size={88} strokeWidth={1.2} /><span className="doodle-star">✳</span></div>
        </section>
        <section className="auth-card">
          <div className="auth-toggle"><button className={!register ? 'selected' : ''} onClick={() => setRegister(false)}>Autentificare</button><button className={register ? 'selected' : ''} onClick={() => setRegister(true)}>Cont nou</button></div>
          <h2>{register ? 'Începe călătoria ta' : 'Bine ai revenit!'}</h2><p className="auth-subtitle">{register ? 'Creează-ți un cont și fă loc ideilor.' : 'Continuă exact de unde ai rămas.'}</p>
          <form onSubmit={submit} className="form-stack">
            <label className="field-label">Adresa de email<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@exemplu.ro" /></label>
            <label className="field-label">Parolă<input type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Cel puțin 6 caractere" /></label>
            <button type="submit" className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : null}{register ? 'Creează contul' : 'Autentifică-te'} <ArrowLeft className="arrow-rotated" size={16} /></button>
          </form>
          <p className="auth-switch">{register ? 'Ai deja un cont?' : 'Ești nou aici?'} <button onClick={() => setRegister(!register)}>{register ? 'Autentifică-te' : 'Creează un cont'}</button></p>
          <div className="auth-note"><CircleHelp size={15} /> Datele tale rămân private și sigure.</div>
        </section>
      </div>
      {toast && <Toast toast={toast} />}
    </div>
  )
}

function PublicSharePage() {
  const { cod } = useParams()
  const navigate = useNavigate()
  const [material, setMaterial] = useState<Material | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase && cod))
  const [error, setError] = useState(!supabase || !cod ? 'Linkul nu este disponibil.' : '')
  const [userId, setUserId] = useState<string | null>(null)
  const [materii, setMaterii] = useState<Materie[]>([])
  const [modal, setModal] = useState(false)
  const [toast, setToast] = useState<ToastState>(null)
  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind })
    window.setTimeout(() => setToast(null), 3200)
  }

  useEffect(() => {
    let active = true
    const client = supabase
    if (!client || !cod) return
    Promise.all([
      client.from('materiale').select('*').eq('cod_share', cod).eq('este_public', true).maybeSingle(),
      client.auth.getUser(),
    ]).then(async ([materialResult, authResult]) => {
      if (!active) return
      if (materialResult.error) setError(`Nu am putut încărca materialul: ${materialResult.error.message}`)
      else if (!materialResult.data) setError('Acest link nu mai este disponibil.')
      else setMaterial(materialResult.data as Material)
      if (authResult.error) setError((current) => current || `Autentificarea a eșuat: ${authResult.error.message}`)
      const currentUser = authResult.data.user
      if (currentUser) {
        setUserId(currentUser.id)
        const { data, error: subjectsError } = await client.from('materii').select('*').eq('user_id', currentUser.id).order('nume')
        if (!active) return
        if (subjectsError) setError((current) => current || `Nu am putut încărca materiile: ${subjectsError.message}`)
        else setMaterii((data ?? []) as Materie[])
      }
      setLoading(false)
    }).catch((requestError: unknown) => {
      if (!active) return
      setError(`Nu am putut încărca materialul: ${requestError instanceof Error ? requestError.message : 'eroare de rețea'}`)
      setLoading(false)
    })
    return () => { active = false }
  }, [cod])

  if (loading) return <LoadingPage />
  return (
    <div className="public-page">
      <header className="public-topbar"><Link className="brand" to="/"><span className="brand-icon"><GraduationCap size={21} /></span><span>pas<span className="brand-accent">cu</span>pas</span></Link><Link to="/" className="back-home"><ArrowLeft size={16} /> Spre aplicație</Link></header>
      <main className="public-content">
        <div className="public-kicker"><span className="public-kicker-dot" /> MATERIAL PARTAJAT</div>
        {error ? <div className="public-error"><CircleHelp size={28} /><h1>Material indisponibil</h1><p>{error}</p><Link className="button button-primary" to="/">Mergi la pas cu pas</Link></div> : material ? (
          <article className="public-material">
            <span className="public-material-type">{material.tip === 'link' ? <Link2 size={16} /> : <FileText size={16} />}{material.tip === 'link' ? 'Link util' : material.tip === 'fisier' ? 'Fișier' : 'Notiță'}</span>
            <h1>{material.titlu}</h1>
            {material.tip === 'link' ? (
              <a className="public-link-content" href={material.continut} target="_blank" rel="noreferrer"><Link2 size={18} />{material.continut}</a>
            ) : material.tip === 'fisier' ? (
              <SharedFileContent material={material} />
            ) : <p className="public-body">{material.continut}</p>}
            <div className="public-save">
              <div><h3>Vrei să-l păstrezi?</h3><p>Adaugă materialul în colecția ta de învățat.</p></div>
              <button className="button button-primary" onClick={() => userId ? setModal(true) : navigate('/', { state: { from: `/share/${cod}` } })}><Plus size={17} /> Salvează în contul meu</button>
            </div>
          </article>
        ) : null}
      </main>
      {modal && material && <SaveMaterialModal materii={materii} material={material} userId={userId!} onClose={() => setModal(false)} onNotify={notify} />}
      {toast && <Toast toast={toast} />}
    </div>
  )
}

function SharedFileContent({ material }: { material: Material }) {
  const info = getFileMaterialInfo(material.continut)
  const fileUrl = info ? getFileMaterialUrl(info) : ''
  if (!info || info.localFileId || !fileUrl) return <p className="public-body">Fișierul nu este disponibil.</p>
  const isImage = info.type.startsWith('image/')
  const isPdf = info.type === 'application/pdf' || info.name.toLowerCase().endsWith('.pdf')
  return (
    <div className="public-file-content">
      {isImage ? <img className="public-file-image" src={fileUrl} alt={info.name} /> : null}
      {isPdf ? <iframe className="public-file-pdf" src={fileUrl} title={`Previzualizare ${info.name}`} /> : null}
      <a className="button button-primary" href={fileUrl} target="_blank" rel="noreferrer"><Download size={17} /> Deschide / Descarcă fișierul</a>
    </div>
  )
}

function SaveMaterialModal({ materii, material, userId, onClose, onNotify }: {
  materii: Materie[]; material: Material; userId: string; onClose: () => void; onNotify: (message: string, kind?: 'success' | 'error') => void
}) {
  const [subjectId, setSubjectId] = useState(materii[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const client = supabase
    if (!client) return
    setBusy(true)
    const { error } = await client.from('materiale').insert({
      user_id: userId, materie_id: subjectId, titlu: material.titlu, tip: material.tip, continut: material.continut,
      este_public: false, cod_share: null,
    })
    setBusy(false)
    if (error) onNotify(`Nu am putut salva materialul: ${error.message}`, 'error')
    else { onNotify('Materialul a fost adăugat în colecția ta.'); onClose() }
  }
  return <Modal title="Salvează materialul" onClose={onClose}>
    {materii.length ? <form onSubmit={save} className="form-stack"><p className="modal-intro">Alege materia în care vrei să păstrezi „{material.titlu}”.</p><label className="field-label">Materia<select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} required>{materii.map((subject) => <option key={subject.id} value={subject.id}>{subject.nume}</option>)}</select></label><button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Plus size={17} />} Salvează în materiale</button></form> : <div className="modal-empty"><p>Mai întâi creează un cont și adaugă o materie.</p><Link to="/" className="button button-primary" onClick={onClose}>Mergi la aplicație</Link></div>}
  </Modal>
}

function FolderModal({ materii, onClose, onSubmit }: { materii: Materie[]; onClose: () => void; onSubmit: (materieId: string, name: string) => Promise<void> }) {
  const [materieId, setMaterieId] = useState(materii[0]?.id ?? '')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { await onSubmit(materieId, name.trim()) }
    catch (err) { setError(err instanceof Error ? err.message : 'Nu am putut crea subfolderul.') }
    finally { setBusy(false) }
  }
  return <Modal title="Subfolder nou" onClose={onClose}>
    {materii.length ? <form onSubmit={submit} className="form-stack">
      <p className="modal-intro">Creează o categorie pentru materialele unei materii.</p>
      <label className="field-label">Materia<select value={materieId} onChange={(event) => setMaterieId(event.target.value)} required>{materii.map((subject) => <option key={subject.id} value={subject.id}>{subject.nume}</option>)}</select></label>
      <label className="field-label">Numele subfolderului<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="ex. Recapitulare" maxLength={60} /></label>
      {error && <p className="form-error">{error}</p>}
      <button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <FolderPlus size={18} />} Creează subfolderul</button>
    </form> : <div className="modal-empty"><p>Adaugă mai întâi o materie.</p><button className="button button-primary" onClick={onClose}>Am înțeles</button></div>}
  </Modal>
}

function UserSearchModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<Array<{ id: string; email: string; nume?: string }>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const search = async (event: FormEvent) => {
    event.preventDefault()
    const client = supabase
    if (!client) return
    const term = query.trim()
    if (term.length < 2) {
      setError('Introdu cel puțin două caractere.')
      return
    }
    setBusy(true)
    setError('')
    const { data, error: searchError } = await client
      .from('profiles')
      .select('id,email,nume')
      .or(`email.ilike.%${term}%,nume.ilike.%${term}%`)
      .limit(20)
    setBusy(false)
    if (searchError) setError('Directorul utilizatorilor nu este disponibil momentan.')
    else setUsers((data ?? []) as Array<{ id: string; email: string; nume?: string }>)
  }

  return <Modal title="Caută utilizatori" onClose={onClose}>
    <form onSubmit={search} className="form-stack">
      <p className="modal-intro">Caută după nume sau adresă de email.</p>
      <label className="search-field user-search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nume sau email..." /></label>
      <button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Search size={17} />} Caută</button>
      {error && <p className="form-error">{error}</p>}
      {users.length > 0 && <div className="user-results">{users.map((profile) => <div className="user-result" key={profile.id}><span className="user-avatar"><Users size={17} /></span><div><strong>{profile.nume || profile.email.split('@')[0]}</strong><small>{profile.email}</small></div></div>)}</div>}
    </form>
  </Modal>
}

function SubjectModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (name: string, color: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(palette[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try { await onSubmit(name.trim(), color) } catch (err) { setError(err instanceof Error ? err.message : 'Nu am putut salva materia.') }
    finally { setBusy(false) }
  }
  return <Modal title="Adaugă o materie" onClose={onClose}><form onSubmit={submit} className="form-stack">
    <p className="modal-intro">Organizează-ți materialele după materia la care lucrezi.</p>
    <label className="field-label">Numele materiei<input required autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="ex. Biologie" maxLength={60} /></label>
    <fieldset className="color-field"><legend>Culoare</legend><div className="color-options">{palette.map((value) => <button type="button" key={value} className={`color-option${color === value ? ' chosen' : ''}`} style={{ backgroundColor: value }} onClick={() => setColor(value)} aria-label={`Alege culoarea ${value}`}>{color === value && <Check size={16} />}</button>)}</div></fieldset>
    {error && <p className="form-error">{error}</p>}
    <button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />} Adaugă materia</button>
  </form></Modal>
}

function MaterialModal({ materii, subfolders, onClose, onSubmit }: { materii: Materie[]; subfolders: Subfolder[]; onClose: () => void; onSubmit: (values: { materie_id: string; titlu: string; tip: 'notita' | 'link' | 'fisier'; continut: string; file?: File; folder_id?: string }) => Promise<void> }) {
  const [subjectId, setSubjectId] = useState(materii[0]?.id ?? '')
  const [folderId, setFolderId] = useState('')
  const [title, setTitle] = useState('')
  const [type, setType] = useState<'notita' | 'link' | 'fisier'>('notita')
  const [content, setContent] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      if (type === 'fisier') {
        if (!file) throw new Error('Alege un fișier de încărcat.')
        if (file.size > 10 * 1024 * 1024) throw new Error('Fișierul depășește limita de 10 MB.')
        if (!isSupportedMaterialFile(file)) throw new Error('Tipul fișierului nu este acceptat. Încarcă o imagine, un PDF sau un document.')
        await onSubmit({
          materie_id: subjectId,
          titlu: title.trim() || file.name,
          tip: 'fisier',
          continut: '',
          file,
          folder_id: folderId || undefined,
        })
      } else {
        await onSubmit({ materie_id: subjectId, titlu: title.trim(), tip: type, continut: content.trim(), folder_id: folderId || undefined })
      }
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Nu am putut salva materialul.') }
    finally { setBusy(false) }
  }
  return <Modal title="Material nou" onClose={onClose}>{materii.length ? <form onSubmit={submit} className="form-stack">
    <label className="field-label">Materia<select value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setFolderId('') }} required>{materii.map((subject) => <option key={subject.id} value={subject.id}>{subject.nume}</option>)}</select></label>
    <label className="field-label">Subfolder <span className="optional-label">opțional</span><select value={folderId} onChange={(event) => setFolderId(event.target.value)}><option value="">Fără subfolder</option>{subfolders.filter((folder) => folder.materie_id === subjectId).map((folder) => <option key={folder.id} value={folder.id}>{folder.nume}</option>)}</select></label>
    <label className="field-label">Titlul materialului{type !== 'fisier' && <span className="optional-label">obligatoriu</span>}<input required={type !== 'fisier'} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={type === 'fisier' ? 'Implicit: numele fișierului' : 'ex. Teorema lui Pitagora'} maxLength={120} /></label>
    <fieldset className="type-picker"><legend>Tipul materialului</legend><div className="type-options"><button type="button" className={type === 'notita' ? 'chosen' : ''} onClick={() => setType('notita')}><FileText size={17} /> Notiță</button><button type="button" className={type === 'link' ? 'chosen' : ''} onClick={() => setType('link')}><Link2 size={17} /> Link</button><button type="button" className={type === 'fisier' ? 'chosen' : ''} onClick={() => setType('fisier')}><Upload size={17} /> Fișier</button></div></fieldset>
    {type === 'fisier' ? (
      <label className="field-label">Fișier de pe dispozitiv<input type="file" accept="image/*,.pdf,.doc,.docx,.odt,.rtf,.txt,.xls,.xlsx,.ppt,.pptx,.csv" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /><span className="optional-label">Imagini, PDF sau documente · maximum 10 MB.</span></label>
    ) : (
      <label className="field-label">{type === 'link' ? 'Adresa linkului' : 'Conținut'}{type === 'link' ? <input type="url" required value={content} onChange={(event) => setContent(event.target.value)} placeholder="https://..." /> : <textarea required rows={5} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Scrie ideile importante aici..." />}</label>
    )}
    {error && <p className="form-error">{error}</p>}<button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />} Salvează materialul</button>
  </form> : <div className="modal-empty"><p>Adaugă mai întâi o materie pentru a-ți organiza materialul.</p><button className="button button-primary" onClick={onClose}>Am înțeles</button></div>}</Modal>
}

function SessionModal({ materii, materiale, onClose, onSubmit }: { materii: Materie[]; materiale: Material[]; onClose: () => void; onSubmit: (values: { materie_id: string; subiect: string; data_programata: string; durata_min: number; material_id: string | null }) => Promise<void> }) {
  const [subjectId, setSubjectId] = useState(materii[0]?.id ?? '')
  const [topic, setTopic] = useState('')
  const [date, setDate] = useState(() => {
    const defaultDate = new Date(Date.now() + 60 * 60 * 1000)
    defaultDate.setMinutes(0, 0, 0)
    return toLocalDateTime(defaultDate)
  })
  const [duration, setDuration] = useState('30')
  const [materialId, setMaterialId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try { await onSubmit({ materie_id: subjectId, subiect: topic.trim(), data_programata: new Date(date).toISOString(), durata_min: Number(duration), material_id: materialId || null }) }
    catch (err) { setError(err instanceof Error ? err.message : 'Nu am putut salva sesiunea.') }
    finally { setBusy(false) }
  }
  return <Modal title="Planifică o sesiune" onClose={onClose}>{materii.length ? <form onSubmit={submit} className="form-stack">
    <label className="field-label">Materia<select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} required>{materii.map((subject) => <option key={subject.id} value={subject.id}>{subject.nume}</option>)}</select></label>
    <label className="field-label">La ce vei lucra?<input required value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="ex. Exerciții la algebră" maxLength={120} /></label>
    <div className="form-row"><label className="field-label">Data și ora<input type="datetime-local" required value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="field-label">Durată<select value={duration} onChange={(event) => setDuration(event.target.value)}><option value="15">15 min</option><option value="25">25 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="90">90 min</option></select></label></div>
    <label className="field-label">Atașează un material <span className="optional-label">opțional</span><select value={materialId} onChange={(event) => setMaterialId(event.target.value)}><option value="">Fără material</option>{materiale.map((material) => { const subject = materii.find((item) => item.id === material.materie_id); return <option key={material.id} value={material.id}>{subject?.nume ?? 'Materie'} — {material.titlu}</option> })}</select></label>
    {error && <p className="form-error">{error}</p>}<button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <CalendarDays size={17} />} Adaugă în program</button>
  </form> : <div className="modal-empty"><p>Adaugă mai întâi o materie ca să-ți poți planifica sesiunile.</p><button className="button button-primary" onClick={onClose}>Am înțeles</button></div>}</Modal>
}

function MaterialDetail({ material, subject, materiale, userId, onClose }: {
  material: Material
  subject?: Materie
  materiale: Material[]
  userId: string
  onClose: () => void
}) {
  const browserRef = useRef<HTMLDivElement>(null)
  const [fileUrl, setFileUrl] = useState('')
  const [fileInfo, setFileInfo] = useState<{ name: string; type: string; size: number } | null>(null)
  const [fileError, setFileError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const folderId = readMaterialFolder(userId, material.id)
  const filesInScope = materiale.filter((item) => (
    item.tip === 'fisier'
    && item.materie_id === material.materie_id
    && readMaterialFolder(userId, item.id) === folderId
  ))
  const initialIndex = Math.max(0, filesInScope.findIndex((item) => item.id === material.id))
  const [fileIndex, setFileIndex] = useState(initialIndex)
  const selectedFile = filesInScope[fileIndex] ?? (material.tip === 'fisier' ? material : null)

  useEffect(() => {
    setFileIndex(initialIndex)
  }, [material.id, initialIndex])

  useEffect(() => {
    if (!selectedFile) return
    let active = true
    let objectUrl = ''
    setFileUrl('')
    setFileInfo(null)
    setFileError('')
    try {
      const info = getFileMaterialInfo(selectedFile.continut)
      if (!info) {
        setFileError('Informațiile fișierului sunt invalide.')
        return
      }
      setFileInfo(info)
      const remoteUrl = getFileMaterialUrl(info)
      if (remoteUrl) {
        setFileUrl(remoteUrl)
        return
      }
      if (!info.localFileId) {
        setFileError('Fișierul nu este disponibil.')
        return
      }
      void getLocalFile(info.localFileId).then((record) => {
        if (!active) return
        if (!record) {
          setFileError('Fișierul nu mai este disponibil pe acest dispozitiv.')
          return
        }
        objectUrl = URL.createObjectURL(record.blob)
        setFileUrl(objectUrl)
      }).catch((error) => {
        if (active) setFileError(error instanceof Error ? error.message : 'Fișierul local nu a putut fi deschis.')
      })
    } catch {
      setFileError('Informațiile fișierului sunt invalide.')
    }
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selectedFile])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') setFileIndex((index) => Math.max(0, index - 1))
      if (event.key === 'ArrowRight') setFileIndex((index) => Math.min(filesInScope.length - 1, index + 1))
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [filesInScope.length])

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement === browserRef.current)
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = async () => {
    const browser = browserRef.current
    if (!browser) return
    try {
      if (document.fullscreenElement === browser) await document.exitFullscreen()
      else await browser.requestFullscreen()
    } catch (error) {
      setFileError(`Fullscreen nu este disponibil: ${error instanceof Error ? error.message : 'eroare necunoscută'}`)
    }
  }

  return <Modal title={material.tip === 'link' ? 'Link util' : material.tip === 'fisier' ? 'Fișier' : 'Notiță'} onClose={onClose}>
    <div className="detail-subject" style={{ color: subject?.culoare ?? '#7c6cf2' }}>{subject?.nume ?? 'Materie'}</div><h2 className="detail-title">{material.titlu}</h2>
    {material.tip === 'link' ? (
      <a href={material.continut} target="_blank" rel="noreferrer" className="detail-link"><Link2 size={17} /> Deschide linkul</a>
    ) : material.tip === 'fisier' ? (
      <div className="file-browser" ref={browserRef}>
        {filesInScope.length > 1 && (
          <div className="file-browser-nav">
            <button className="icon-button" type="button" aria-label="Fișierul anterior" disabled={fileIndex <= 0} onClick={() => setFileIndex((index) => Math.max(0, index - 1))}><ArrowLeft size={19} /></button>
            <span>{fileIndex + 1} / {filesInScope.length}</span>
            <button className="icon-button" type="button" aria-label="Fișierul următor" disabled={fileIndex >= filesInScope.length - 1} onClick={() => setFileIndex((index) => Math.min(filesInScope.length - 1, index + 1))}><ArrowLeft className="arrow-rotated" size={19} /></button>
          </div>
        )}
        {fileInfo?.type.startsWith('image/') || fileInfo?.type === 'application/pdf' || fileInfo?.name.toLowerCase().endsWith('.pdf') ? (
          <div className="preview-controls">
            <button type="button" className="icon-button" onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.25).toFixed(2))))} aria-label="Micșorează"><ZoomOut size={18} /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" className="icon-button" onClick={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))} aria-label="Mărește"><ZoomIn size={18} /></button>
            <button type="button" className="icon-button" onClick={() => setZoom(1)} aria-label="Resetează zoom">100%</button>
            <button type="button" className="icon-button" onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? 'Ieși din fullscreen' : 'Deschide fullscreen'}>
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          </div>
        ) : null}
        {fileError ? <p className="form-error">{fileError}</p> : fileUrl ? (
          <>
            {fileInfo?.type === 'application/pdf' || fileInfo?.name.toLowerCase().endsWith('.pdf') ? (
              <div className="preview-area">
                <iframe className="pdf-preview" style={{ transform: `scale(${zoom})` }} src={fileUrl} title={fileInfo.name} />
              </div>
            ) : fileInfo?.type.startsWith('image/') ? (
              <div className="preview-area image-preview-area"><img className="local-file-preview" style={{ transform: `scale(${zoom})` }} src={fileUrl} alt={fileInfo.name} /></div>
            ) : (
              <div className="file-preview-empty"><FileText size={38} /><p>Previzualizare disponibilă pentru imagini și PDF-uri.</p></div>
            )}
            <a className="button button-primary" href={fileUrl} target="_blank" rel="noreferrer" download={fileInfo?.name}><Download size={17} /> Deschide / Descarcă fișierul</a>
          </>
        ) : <p className="detail-content">Se deschide fișierul...</p>}
        {fileInfo && <p className="local-file-meta">{fileInfo.name} · {formatFileSize(fileInfo.size)}</p>}
      </div>
    ) : <p className="detail-content">{material.continut}</p>}
  </Modal>
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="modal-panel" role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Închide"><X size={19} /></button></div>{children}</section>
  </div>
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><BookOpen size={20} /></div><h3>{title}</h3><p>{text}</p>{action}</div>
}

function LoadingInline() {
  return <div className="loading-inline"><LoaderCircle className="spin" size={19} /> Se încarcă...</div>
}

function LoadingPage() {
  return <div className="loading-page"><span className="brand-icon"><GraduationCap size={22} /></span><LoaderCircle className="spin" size={20} /></div>
}

function ConfigurationNotice() {
  return <div className="configuration-page"><span className="brand-icon"><GraduationCap size={22} /></span><h1>Mai e un pas până la start.</h1><p>Configurează <code>VITE_SUPABASE_URL</code> și <code>VITE_SUPABASE_ANON_KEY</code> în fișierul <code>.env</code>, apoi repornește aplicația.</p></div>
}

function Toast({ toast }: { toast: NonNullable<ToastState> }) {
  return <div className={`toast ${toast.kind}`} role="status">{toast.kind === 'success' ? <CheckCircle2 size={18} /> : <CircleHelp size={18} />}{toast.message}</div>
}

function toLocalDateTime(date: Date) {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16)
}

function localSessionsKey(userId: string) {
  return `pascupas:sesiuni:${userId}`
}

function readLocalSessions(userId: string): Sesiune[] {
  try {
    const value = localStorage.getItem(localSessionsKey(userId))
    return value ? JSON.parse(value) as Sesiune[] : []
  } catch {
    return []
  }
}

function writeLocalSession(userId: string, session: Sesiune) {
  const sessions = readLocalSessions(userId)
  const next = sessions.some((item) => item.id === session.id)
    ? sessions.map((item) => item.id === session.id ? session : item)
    : [...sessions, session]
  localStorage.setItem(localSessionsKey(userId), JSON.stringify(next))
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function getFileMaterialInfo(content: string): FileMaterialInfo | null {
  try {
    const value: unknown = JSON.parse(content)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const info = value as Partial<FileMaterialInfo>
      const url = typeof info.url === 'string' ? info.url : undefined
      return {
        path: typeof info.path === 'string' ? info.path : url ? storagePathFromPublicUrl(url) : undefined,
        url,
        name: typeof info.name === 'string' ? info.name : 'Fișier',
        type: typeof info.type === 'string' ? info.type : '',
        size: typeof info.size === 'number' ? info.size : 0,
        localFileId: typeof info.localFileId === 'string' ? info.localFileId : undefined,
      }
    }
  } catch {
    // Older records may store a URL or storage path directly.
  }
  if (!content.trim()) return null
  const isUrl = /^https?:\/\//i.test(content)
  const nameFromPath = content.split('/').pop() || 'Fișier'
  let name = nameFromPath
  try { name = decodeURIComponent(nameFromPath) } catch { /* Keep the original file name. */ }
  return {
    path: isUrl ? storagePathFromPublicUrl(content) : content,
    url: isUrl ? content : undefined,
    name,
    type: name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '',
    size: 0,
  }
}

function storagePathFromPublicUrl(url: string) {
  try {
    const pathname = new URL(url).pathname
    const prefix = '/storage/v1/object/public/materiale/'
    const prefixIndex = pathname.indexOf(prefix)
    if (prefixIndex === -1) return undefined
    return decodeURIComponent(pathname.slice(prefixIndex + prefix.length))
  } catch {
    return undefined
  }
}

function getFileMaterialUrl(info: FileMaterialInfo) {
  if (info.url) return info.url
  if (!info.path || !supabase || info.localFileId) return ''
  return supabase.storage.from('materiale').getPublicUrl(info.path).data.publicUrl
}

function isSupportedMaterialFile(file: File) {
  if (file.type.startsWith('image/')) return true
  return /\.(pdf|doc|docx|odt|rtf|txt|xls|xlsx|ppt|pptx|csv)$/i.test(file.name)
}

function explainStorageError(message: string) {
  const normalized = message.toLowerCase()
  if (normalized.includes('bucket') && (normalized.includes('not found') || normalized.includes('does not exist'))) {
    return 'Bucketul „materiale” nu a fost găsit. Verifică configurarea Supabase Storage.'
  }
  if (normalized.includes('maximum allowed size') || normalized.includes('entity too large') || normalized.includes('file size')) {
    return 'Fișierul depășește limita de 10 MB permisă de stocare.'
  }
  if (normalized.includes('row-level security') || normalized.includes('permission') || normalized.includes('unauthorized')) {
    return 'Nu ai permisiunea să încarci fișiere. Verifică politicile Storage din Supabase.'
  }
  return `Încărcarea fișierului a eșuat. Verifică dimensiunea și setările Supabase Storage. Detalii: ${message}`
}

function isLocalFileMaterial(material: Material) {
  if (material.tip !== 'fisier') return false
  return Boolean(getFileMaterialInfo(material.continut)?.localFileId)
}

function subfoldersKey(userId: string) {
  return `pascupas:subfoldere:${userId}`
}

function readSubfolders(userId: string): Subfolder[] {
  try {
    const value = localStorage.getItem(subfoldersKey(userId))
    return value ? JSON.parse(value) as Subfolder[] : []
  } catch {
    return []
  }
}

function writeSubfolders(userId: string, folders: Subfolder[]) {
  localStorage.setItem(subfoldersKey(userId), JSON.stringify(folders))
}

function materialFoldersKey(userId: string) {
  return `pascupas:material-folders:${userId}`
}

function readMaterialFolder(userId: string, materialId: string): string | undefined {
  try {
    const value = localStorage.getItem(materialFoldersKey(userId))
    const mapping = value ? JSON.parse(value) as Record<string, string> : {}
    return mapping[materialId]
  } catch {
    return undefined
  }
}

function writeMaterialFolder(userId: string, materialId: string, folderId: string) {
  const value = localStorage.getItem(materialFoldersKey(userId))
  const mapping = value ? JSON.parse(value) as Record<string, string> : {}
  mapping[materialId] = folderId
  localStorage.setItem(materialFoldersKey(userId), JSON.stringify(mapping))
}

export default App
