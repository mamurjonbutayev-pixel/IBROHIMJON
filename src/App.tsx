import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { Menu, Play } from 'lucide-react';
import DashboardView from './components/DashboardView.tsx';
import LoginView from './components/LoginView.tsx';
import PWAInstallButton from './components/PWAInstallButton.tsx';
import ReportsAndExportView from './components/ReportsAndExportView.tsx';
import SchoolAndClassesView from './components/SchoolAndClassesView.tsx';
import Sidebar from './components/Sidebar.tsx';
import SubjectsAndLoadsView from './components/SubjectsAndLoadsView.tsx';
import TeachersView from './components/TeachersView.tsx';
import TimetableView from './components/TimetableView.tsx';
import UsersView from './components/UsersView.tsx';
import { auth, logOut } from './lib/firebase.ts';
import {
  createClassInFirestore,
  createLoadInFirestore,
  createRoomInFirestore,
  createSubjectInFirestore,
  createTeacherInFirestore,
  createTimetableEntryInFirestore,
  deleteClassInFirestore,
  deleteLoadInFirestore,
  deleteRoomInFirestore,
  deleteSubjectInFirestore,
  deleteTeacherInFirestore,
  deleteTimetableEntryInFirestore,
  formatClientError,
  generateTimetableInFirestore,
  loadWorkspaceFromFirestore,
  moveTimetableEntryInFirestore,
  saveSchoolInFirestore,
  seedDemoSchoolInFirestore,
  updateClassInFirestore,
  updateLoadInFirestore,
  updateRoomInFirestore,
  updateSubjectInFirestore,
  updateTeacherInFirestore,
  updateTimetableEntryInFirestore,
} from './lib/firestore-client.ts';
import type { NavTab, SchoolInfo, WorkspaceData } from './types.ts';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    let active = true;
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
    if (!firebaseUser) return;
    setLoadingWorkspace(true);
    setBannerError(null);
    try {
      const data = await loadWorkspaceFromFirestore(firebaseUser);
      setWorkspace(data);
    } catch (err) {
      setBannerError(formatClientError(err, 'Maktab ma’lumotlarini yuklab bo‘lmadi.'));
    } finally {
      setLoadingWorkspace(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      void loadWorkspace();
    } else {
      setWorkspace(null);
    }
  }, [authReady, firebaseUser, loadWorkspace]);

  const handleLogout = async () => {
    setWorkspace(null);
    if (firebaseUser) {
      await logOut();
    }
  };

  const runMutation = async (action: () => Promise<void>, successMessage?: string) => {
    setBannerError(null);
    try {
      await action();
      await loadWorkspace();
      if (successMessage) showToast(successMessage);
    } catch (err) {
      setBannerError(formatClientError(err, 'Amalni bajarib bo‘lmadi.'));
      throw err;
    }
  };

  const handleGenerateTimetable = async (preserveLocked = true) => {
    if (!workspace) return;
    setGenerating(true);
    setBannerError(null);
    try {
      const data = await generateTimetableInFirestore(workspace.user, preserveLocked);
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              entries: data.entries,
              meta: data.meta,
              conflicts: data.conflicts,
            }
          : prev,
      );
      showToast('Avtomatik dars jadvali muvaffaqiyatli yaratildi.');
      setActiveTab('timetable');
    } catch (err) {
      setBannerError(formatClientError(err, 'Jadval tuzishda xatolik.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!workspace) return;
    setSeeding(true);
    setBannerError(null);
    try {
      await seedDemoSchoolInFirestore(workspace.user);
      await loadWorkspace();
      showToast('Namuna maktab ma’lumotlari va dars jadvali yuklandi.');
    } catch (err) {
      setBannerError(formatClientError(err, 'Namuna yuklashda xatolik.'));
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

  if (!firebaseUser) {
    return <LoginView />;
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
            <img
              src="/pwa-192x192.png"
              alt="SMART SCHOOL TIMETABLE logotipi"
              className="w-8 h-8 rounded-lg border border-blue-200/80 shadow-xs shrink-0 object-cover"
            />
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

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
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
                await runMutation(
                  () => saveSchoolInFirestore(workspace.user, data),
                  'Maktab sozlamalari saqlandi.',
                );
              }}
              onCreateClass={async (data) => {
                await runMutation(
                  () => createClassInFirestore(workspace.user, data),
                  'Sinf qo‘shildi.',
                );
              }}
              onUpdateClass={async (id, data) => {
                await runMutation(
                  () => updateClassInFirestore(workspace.user, id, data),
                  'Sinf yangilandi.',
                );
              }}
              onDeleteClass={async (id) => {
                await runMutation(
                  () => deleteClassInFirestore(workspace.user, id),
                  'Sinf o‘chirildi.',
                );
              }}
              onCreateRoom={async (data) => {
                await runMutation(
                  () => createRoomInFirestore(workspace.user, data),
                  'Xona qo‘shildi.',
                );
              }}
              onUpdateRoom={async (id, data) => {
                await runMutation(
                  () => updateRoomInFirestore(workspace.user, id, data),
                  'Xona yangilandi.',
                );
              }}
              onDeleteRoom={async (id) => {
                await runMutation(
                  () => deleteRoomInFirestore(workspace.user, id),
                  'Xona o‘chirildi.',
                );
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
                await runMutation(
                  () => createTeacherInFirestore(workspace.user, data),
                  'O‘qituvchi qo‘shildi.',
                );
              }}
              onUpdateTeacher={async (id, data) => {
                await runMutation(
                  () => updateTeacherInFirestore(workspace.user, id, data),
                  'O‘qituvchi ma’lumotlari saqlandi.',
                );
              }}
              onDeleteTeacher={async (id) => {
                await runMutation(
                  () => deleteTeacherInFirestore(workspace.user, id),
                  'O‘qituvchi o‘chirildi.',
                );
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
                await runMutation(
                  () => createSubjectInFirestore(workspace.user, data),
                  'Fan qo‘shildi.',
                );
              }}
              onUpdateSubject={async (id, data) => {
                await runMutation(
                  () => updateSubjectInFirestore(workspace.user, id, data),
                  'Fan yangilandi.',
                );
              }}
              onDeleteSubject={async (id) => {
                await runMutation(
                  () => deleteSubjectInFirestore(workspace.user, id),
                  'Fan o‘chirildi.',
                );
              }}
              onCreateLoad={async (data) => {
                await runMutation(
                  () => createLoadInFirestore(workspace.user, data),
                  'Yuklama qo‘shildi.',
                );
              }}
              onUpdateLoad={async (id, data) => {
                await runMutation(
                  () => updateLoadInFirestore(workspace.user, id, data),
                  'Yuklama yangilandi.',
                );
              }}
              onDeleteLoad={async (id) => {
                await runMutation(
                  () => deleteLoadInFirestore(workspace.user, id),
                  'Yuklama o‘chirildi.',
                );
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
                try {
                  const data = await moveTimetableEntryInFirestore(workspace.user, params);
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          entries: data.entries,
                          conflicts: data.conflicts,
                        }
                      : prev,
                  );
                  showToast('Dars vaqti yangilandi.');
                } catch (err) {
                  setBannerError(formatClientError(err, 'Darsni ko‘chirib bo‘lmadi.'));
                }
              }}
              onCreateEntry={async (data) => {
                try {
                  const res = await createTimetableEntryInFirestore(workspace.user, data);
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          entries: res.entries,
                          conflicts: res.conflicts,
                        }
                      : prev,
                  );
                  showToast('Dars qo‘shildi.');
                } catch (err) {
                  setBannerError(formatClientError(err, 'Dars qo‘shib bo‘lmadi.'));
                }
              }}
              onUpdateEntry={async (id, data) => {
                try {
                  const res = await updateTimetableEntryInFirestore(workspace.user, id, data);
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          entries: res.entries,
                          conflicts: res.conflicts,
                        }
                      : prev,
                  );
                  showToast('Dars o‘zgarishlari saqlandi.');
                } catch (err) {
                  setBannerError(formatClientError(err, 'Darsni yangilab bo‘lmadi.'));
                }
              }}
              onDeleteEntry={async (id) => {
                try {
                  const res = await deleteTimetableEntryInFirestore(workspace.user, id);
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          entries: res.entries,
                          conflicts: res.conflicts,
                        }
                      : prev,
                  );
                  showToast('Dars o‘chirildi.');
                } catch (err) {
                  setBannerError(formatClientError(err, 'Darsni o‘chirib bo‘lmadi.'));
                }
              }}
            />
          )}

          {activeTab === 'reports' && <ReportsAndExportView workspace={workspace} />}

          {activeTab === 'users' && workspace.user.role === 'admin' && (
            <UsersView currentUser={workspace.user} />
          )}
        </main>
      </div>
    </div>
  );
}
