import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { Menu, Play } from 'lucide-react';
import DashboardView from './components/DashboardView.tsx';
import LoginView from './components/LoginView.tsx';
import ReportsAndExportView from './components/ReportsAndExportView.tsx';
import SchoolAndClassesView from './components/SchoolAndClassesView.tsx';
import Sidebar from './components/Sidebar.tsx';
import SubjectsAndLoadsView from './components/SubjectsAndLoadsView.tsx';
import TeachersView from './components/TeachersView.tsx';
import TimetableView from './components/TimetableView.tsx';
import UsersView from './components/UsersView.tsx';
import { auth, logOut } from './lib/firebase.ts';
import type { NavTab, SchoolInfo, WorkspaceData } from './types.ts';

const LOCAL_TOKEN_KEY = 'sst.localToken';

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(LOCAL_TOKEN_KEY, token);
    else window.localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // Storage can be unavailable (private mode); the session then lasts until reload.
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [localToken, setLocalToken] = useState<string | null>(readStoredToken);
  const localTokenRef = useRef<string | null>(localToken);

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    localTokenRef.current = localToken;
    storeToken(localToken);
  }, [localToken]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      if (localTokenRef.current) {
        headers.set('Authorization', `Bearer ${localTokenRef.current}`);
        return fetch(input, { ...init, headers });
      }

      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user) {
        throw new Error('Foydalanuvchi tizimga kirmagan.');
      }
      const token = await user.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
      return fetch(input, { ...init, headers });
    },
    [],
  );

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((d: { needsAdminSetup?: boolean }) => {
        if (active) setNeedsAdminSetup(Boolean(d.needsAdminSetup));
      })
      .catch(() => {});

    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);
      setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setBannerError(null);
    try {
      const res = await authFetch('/api/workspace');
      if (res.status === 401 && localTokenRef.current) {
        localTokenRef.current = null;
        setLocalToken(null);
        setWorkspace(null);
        return;
      }
      const data = (await res.json()) as WorkspaceData & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'Maktab ma’lumotlarini yuklab bo‘lmadi.');
      }
      setWorkspace(data);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Server xatoligi.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser || localToken) {
      loadWorkspace();
    } else {
      setWorkspace(null);
    }
  }, [authReady, firebaseUser, localToken, loadWorkspace]);

  const handleLogout = async () => {
    setLocalToken(null);
    localTokenRef.current = null;
    setWorkspace(null);
    if (firebaseUser) {
      await logOut();
    }
  };

  const apiMutate = async (
    url: string,
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body?: unknown,
    successMessage?: string,
  ) => {
    setBannerError(null);
    try {
      const res = await authFetch(url, {
        method,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'Amalni bajarib bo‘lmadi.');
      }
      await loadWorkspace();
      if (successMessage) showToast(successMessage);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
      throw err;
    }
  };

  const handleGenerateTimetable = async (preserveLocked = true) => {
    setGenerating(true);
    setBannerError(null);
    try {
      const res = await authFetch('/api/timetable/generate', {
        method: 'POST',
        body: JSON.stringify({ preserveLocked }),
      });
      const data = (await res.json()) as {
        entries?: WorkspaceData['entries'];
        meta?: WorkspaceData['meta'];
        conflicts?: WorkspaceData['conflicts'];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'Jadval tuzishda xatolik.');
      }
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              entries: data.entries ?? prev.entries,
              meta: data.meta ?? prev.meta,
              conflicts: data.conflicts ?? prev.conflicts,
            }
          : prev,
      );
      showToast('Avtomatik dars jadvali muvaffaqiyatli yaratildi.');
      setActiveTab('timetable');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Jadval tuzishda xatolik.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    setBannerError(null);
    try {
      const res = await authFetch('/api/school/seed-demo', { method: 'POST' });
      const data = (await res.json()) as Partial<WorkspaceData> & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'Namuna ma’lumotlarni yuklab bo‘lmadi.');
      }
      await loadWorkspace();
      showToast('Namuna maktab ma’lumotlari va dars jadvali yuklandi.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Namuna yuklashda xatolik.');
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Tizim yuklanmoqda...</div>
      </div>
    );
  }

  if (!firebaseUser && !localToken) {
    return (
      <LoginView
        needsAdminSetup={needsAdminSetup}
        onLocalAuthSuccess={(token) => {
          localTokenRef.current = token;
          setLocalToken(token);
          setNeedsAdminSetup(false);
        }}
      />
    );
  }

  if (loadingWorkspace && !workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="space-y-3 text-center">
          <div className="w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Maktab ma’lumotlari yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md w-full space-y-4">
          <p className="text-sm text-red-700">{bannerError ?? 'Ma’lumotlarni yuklab bo‘lmadi.'}</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={loadWorkspace}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg"
            >
              Qayta urinish
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Chiqish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tabTitles: Record<NavTab, string> = {
    dashboard: 'Boshqaruv paneli',
    school: 'Maktab, sinflar va xonalar',
    teachers: 'O‘qituvchilar bazasi',
    subjects: 'Fanlar va o‘quv yuklamasi',
    timetable: 'Dars jadvali',
    reports: 'Hisobotlar va eksport',
    users: 'Foydalanuvchilar va rollar',
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={workspace.user}
        school={workspace.school}
        conflictCount={workspace.conflicts.filter((c) => c.severity === 'error').length}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-4 sm:px-8 h-16 flex items-center justify-between gap-4 no-print sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Menyuni ochish"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 truncate">
                {workspace.school.name}
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-display font-bold text-slate-900 truncate">
                {tabTitles[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleGenerateTimetable(true)}
              disabled={generating || workspace.classes.length === 0 || workspace.teachers.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 shadow-xs"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{generating ? 'Tuzilmoqda...' : 'Jadval tuzish'}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {bannerError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4 no-print">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Yopish
              </button>
            </div>
          )}

          {toast && (
            <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg no-print">
              {toast}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              workspace={workspace}
              generating={generating}
              seeding={seeding}
              onGenerate={() => handleGenerateTimetable(true)}
              onSeedDemo={handleSeedDemo}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'school' && (
            <SchoolAndClassesView
              school={workspace.school}
              classes={workspace.classes}
              rooms={workspace.rooms}
              onSaveSchool={async (data: Omit<SchoolInfo, 'id'>) => {
                await apiMutate('/api/school', 'PUT', data, 'Maktab sozlamalari saqlandi.');
              }}
              onCreateClass={async (data) => {
                await apiMutate('/api/classes', 'POST', data, 'Sinf qo‘shildi.');
              }}
              onUpdateClass={async (id, data) => {
                await apiMutate(`/api/classes/${id}`, 'PUT', data, 'Sinf yangilandi.');
              }}
              onDeleteClass={async (id) => {
                await apiMutate(`/api/classes/${id}`, 'DELETE', undefined, 'Sinf o‘chirildi.');
              }}
              onCreateRoom={async (data) => {
                await apiMutate('/api/rooms', 'POST', data, 'Xona qo‘shildi.');
              }}
              onUpdateRoom={async (id, data) => {
                await apiMutate(`/api/rooms/${id}`, 'PUT', data, 'Xona yangilandi.');
              }}
              onDeleteRoom={async (id) => {
                await apiMutate(`/api/rooms/${id}`, 'DELETE', undefined, 'Xona o‘chirildi.');
              }}
            />
          )}

          {activeTab === 'teachers' && (
            <TeachersView
              school={workspace.school}
              teachers={workspace.teachers}
              subjects={workspace.subjects}
              classes={workspace.classes}
              rooms={workspace.rooms}
              loads={workspace.loads}
              onCreateTeacher={async (data) => {
                await apiMutate('/api/teachers', 'POST', data, 'O‘qituvchi qo‘shildi.');
              }}
              onUpdateTeacher={async (id, data) => {
                await apiMutate(`/api/teachers/${id}`, 'PUT', data, 'O‘qituvchi ma’lumotlari saqlandi.');
              }}
              onDeleteTeacher={async (id) => {
                await apiMutate(`/api/teachers/${id}`, 'DELETE', undefined, 'O‘qituvchi o‘chirildi.');
              }}
            />
          )}

          {activeTab === 'subjects' && (
            <SubjectsAndLoadsView
              school={workspace.school}
              subjects={workspace.subjects}
              classes={workspace.classes}
              teachers={workspace.teachers}
              rooms={workspace.rooms}
              loads={workspace.loads}
              onCreateSubject={async (data) => {
                await apiMutate('/api/subjects', 'POST', data, 'Fan qo‘shildi.');
              }}
              onUpdateSubject={async (id, data) => {
                await apiMutate(`/api/subjects/${id}`, 'PUT', data, 'Fan yangilandi.');
              }}
              onDeleteSubject={async (id) => {
                await apiMutate(`/api/subjects/${id}`, 'DELETE', undefined, 'Fan o‘chirildi.');
              }}
              onCreateLoad={async (data) => {
                await apiMutate('/api/loads', 'POST', data, 'Yuklama qo‘shildi.');
              }}
              onUpdateLoad={async (id, data) => {
                await apiMutate(`/api/loads/${id}`, 'PUT', data, 'Yuklama yangilandi.');
              }}
              onDeleteLoad={async (id) => {
                await apiMutate(`/api/loads/${id}`, 'DELETE', undefined, 'Yuklama o‘chirildi.');
              }}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              school={workspace.school}
              classes={workspace.classes}
              subjects={workspace.subjects}
              rooms={workspace.rooms}
              teachers={workspace.teachers}
              entries={workspace.entries}
              meta={workspace.meta}
              conflicts={workspace.conflicts}
              generating={generating}
              onGenerate={handleGenerateTimetable}
              onMoveEntry={async (params) => {
                const res = await authFetch('/api/timetable/move', {
                  method: 'POST',
                  body: JSON.stringify(params),
                });
                const data = (await res.json()) as {
                  entries?: WorkspaceData['entries'];
                  conflicts?: WorkspaceData['conflicts'];
                  error?: string;
                };
                if (!res.ok) {
                  setBannerError(data.error ?? 'Darsni ko‘chirib bo‘lmadi.');
                  return;
                }
                setWorkspace((prev) =>
                  prev
                    ? {
                        ...prev,
                        entries: data.entries ?? prev.entries,
                        conflicts: data.conflicts ?? prev.conflicts,
                      }
                    : prev,
                );
                showToast('Dars vaqti yangilandi.');
              }}
              onCreateEntry={async (data) => {
                const res = await authFetch('/api/timetable/entries', {
                  method: 'POST',
                  body: JSON.stringify(data),
                });
                const json = (await res.json()) as {
                  entries?: WorkspaceData['entries'];
                  conflicts?: WorkspaceData['conflicts'];
                  error?: string;
                };
                if (!res.ok) {
                  setBannerError(json.error ?? 'Dars qo‘shib bo‘lmadi.');
                  return;
                }
                setWorkspace((prev) =>
                  prev
                    ? {
                        ...prev,
                        entries: json.entries ?? prev.entries,
                        conflicts: json.conflicts ?? prev.conflicts,
                      }
                    : prev,
                );
                showToast('Dars qo‘shildi.');
              }}
              onUpdateEntry={async (id, data) => {
                const res = await authFetch(`/api/timetable/entries/${id}`, {
                  method: 'PATCH',
                  body: JSON.stringify(data),
                });
                const json = (await res.json()) as {
                  entries?: WorkspaceData['entries'];
                  conflicts?: WorkspaceData['conflicts'];
                  error?: string;
                };
                if (!res.ok) {
                  setBannerError(json.error ?? 'Darsni yangilab bo‘lmadi.');
                  return;
                }
                setWorkspace((prev) =>
                  prev
                    ? {
                        ...prev,
                        entries: json.entries ?? prev.entries,
                        conflicts: json.conflicts ?? prev.conflicts,
                      }
                    : prev,
                );
                showToast('Dars o‘zgarishlari saqlandi.');
              }}
              onDeleteEntry={async (id) => {
                const res = await authFetch(`/api/timetable/entries/${id}`, {
                  method: 'DELETE',
                });
                const json = (await res.json()) as {
                  entries?: WorkspaceData['entries'];
                  conflicts?: WorkspaceData['conflicts'];
                  error?: string;
                };
                if (!res.ok) {
                  setBannerError(json.error ?? 'Darsni o‘chirib bo‘lmadi.');
                  return;
                }
                setWorkspace((prev) =>
                  prev
                    ? {
                        ...prev,
                        entries: json.entries ?? prev.entries,
                        conflicts: json.conflicts ?? prev.conflicts,
                      }
                    : prev,
                );
                showToast('Dars o‘chirildi.');
              }}
            />
          )}

          {activeTab === 'reports' && <ReportsAndExportView workspace={workspace} />}

          {activeTab === 'users' && workspace.user.role === 'admin' && (
            <UsersView currentUser={workspace.user} authFetch={authFetch} />
          )}
        </main>
      </div>
    </div>
  );
}
